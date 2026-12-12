import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { docChunks, documents } from "@/db/schema";
import { ensureSeeded } from "@/lib/bootstrap";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export async function DELETE(_req: Request, ctx: Ctx) {
  await ensureSeeded();
  const { id } = await ctx.params;
  await db.delete(docChunks).where(eq(docChunks.documentId, id));
  await db.delete(documents).where(eq(documents.id, id));
  return NextResponse.json({ ok: true });
}
