import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db } from "@/db";
import { knowledgeClaims } from "@/db/schema";
import { ensureSeeded } from "@/lib/bootstrap";
import { emit } from "@/lib/events";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

export async function PATCH(req: Request, ctx: Ctx) {
  await ensureSeeded();
  const { id } = await ctx.params;
  const body = await req.json().catch(() => ({}));
  const status = body.status;
  if (status !== "verified" && status !== "rejected" && status !== "candidate") {
    return NextResponse.json({ error: "status must be candidate, verified, or rejected" }, { status: 400 });
  }
  const [claim] = await db
    .update(knowledgeClaims)
    .set({ status })
    .where(eq(knowledgeClaims.id, id))
    .returning();
  if (!claim) return NextResponse.json({ error: "claim not found" }, { status: 404 });

  await emit(
    "knowledge.claim.reviewed",
    { claimId: id, status },
    { source: "knowledge-graph" },
  );
  return NextResponse.json({ claim });
}
