import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { memoryRecords } from "@/db/schema";
import { ensureSeeded } from "@/lib/bootstrap";
import { emit } from "@/lib/events";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export async function PATCH(req: Request, ctx: Ctx) {
  await ensureSeeded();
  const { id } = await ctx.params;
  const body = await req.json().catch(() => ({}));

  const patch: Partial<typeof memoryRecords.$inferInsert> = { updatedAt: new Date() };
  if (typeof body.content === "string") patch.content = body.content.slice(0, 600);
  if (typeof body.type === "string") patch.type = body.type;
  if (typeof body.pinned === "boolean") patch.pinned = body.pinned;
  if (typeof body.importance === "number") patch.importance = body.importance;
  if (typeof body.confidence === "number") patch.confidence = body.confidence;
  if (Array.isArray(body.tags)) patch.tags = body.tags.map(String);

  const [row] = await db
    .update(memoryRecords)
    .set(patch)
    .where(eq(memoryRecords.id, id))
    .returning();
  if (!row) return NextResponse.json({ error: "not found" }, { status: 404 });

  await emit("memory.record.updated", { id }, { source: "memory-worker" });
  return NextResponse.json({ record: row });
}

export async function DELETE(_req: Request, ctx: Ctx) {
  await ensureSeeded();
  const { id } = await ctx.params;
  await db.delete(memoryRecords).where(eq(memoryRecords.id, id));
  return NextResponse.json({ ok: true });
}
