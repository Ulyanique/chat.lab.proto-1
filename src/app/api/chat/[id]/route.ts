import { NextResponse } from "next/server";
import { and, asc, eq, gt, inArray } from "drizzle-orm";
import { db } from "@/db";
import { conversations, memoryRecords, messages } from "@/db/schema";
import { ensureSeeded } from "@/lib/bootstrap";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_req: Request, ctx: Ctx) {
  await ensureSeeded();
  const { id } = await ctx.params;

  const [conv] = await db
    .select()
    .from(conversations)
    .where(eq(conversations.id, id))
    .limit(1);
  if (!conv) return NextResponse.json({ error: "not found" }, { status: 404 });

  const rows = await db
    .select()
    .from(messages)
    .where(eq(messages.conversationId, id))
    .orderBy(asc(messages.createdAt));

  // Resolve the memory records that were injected into each turn, so the UI
  // can show exactly what the model was given (§19.4).
  const memIds = [...new Set(rows.flatMap((m) => m.memoryIds ?? []))];
  const memRows = memIds.length
    ? await db.select().from(memoryRecords).where(inArray(memoryRecords.id, memIds))
    : [];
  const memoryById: Record<string, { type: string; content: string; confidence: number }> = {};
  for (const m of memRows) {
    memoryById[m.id] = { type: m.type, content: m.content, confidence: m.confidence };
  }

  return NextResponse.json({
    conversation: { ...conv, updatedAt: conv.updatedAt.toISOString() },
    memoryById,
    messages: rows.map((m) => ({
      ...m,
      sources: m.sources ?? [],
      memoryIds: m.memoryIds ?? [],
      createdAt: m.createdAt.toISOString(),
    })),
  });
}

export async function PATCH(req: Request, ctx: Ctx) {
  await ensureSeeded();
  const { id } = await ctx.params;
  const body = await req.json().catch(() => ({}));

  const patch: Partial<typeof conversations.$inferInsert> = { updatedAt: new Date() };
  if (typeof body.title === "string") patch.title = body.title.trim().slice(0, 80);
  if (typeof body.pinned === "boolean") patch.pinned = body.pinned;

  const [row] = await db
    .update(conversations)
    .set(patch)
    .where(eq(conversations.id, id))
    .returning();
  if (!row) return NextResponse.json({ error: "not found" }, { status: 404 });
  return NextResponse.json({ conversation: row });
}

export async function DELETE(_req: Request, ctx: Ctx) {
  await ensureSeeded();
  const { id } = await ctx.params;
  await db.delete(conversations).where(eq(conversations.id, id));
  return NextResponse.json({ ok: true });
}

/** Edit a user message and drop everything after it (branching history). */
export async function PUT(req: Request, ctx: Ctx) {
  await ensureSeeded();
  const { id } = await ctx.params;
  const body = await req.json().catch(() => ({}));
  const messageId = String(body.messageId ?? "");
  const content = String(body.content ?? "").trim();
  if (!messageId || !content) {
    return NextResponse.json({ error: "messageId and content required" }, { status: 400 });
  }

  const target = await db
    .select()
    .from(messages)
    .where(eq(messages.id, messageId))
    .limit(1);
  if (!target[0] || target[0].conversationId !== id) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }

  await db
    .update(messages)
    .set({ content, status: "complete" })
    .where(eq(messages.id, messageId));

  // remove later messages so the model regenerates from the edited branch
  await db
    .delete(messages)
    .where(
      and(
        eq(messages.conversationId, id),
        gt(messages.createdAt, target[0].createdAt),
      ),
    );

  return NextResponse.json({ ok: true });
}
