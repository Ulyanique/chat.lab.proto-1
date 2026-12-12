import { NextResponse } from "next/server";
import { desc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { conversations, messages } from "@/db/schema";
import { ensureSeeded } from "@/lib/bootstrap";
import { emit } from "@/lib/events";

export const dynamic = "force-dynamic";

export async function GET() {
  await ensureSeeded();
  const rows = await db
    .select({
      id: conversations.id,
      title: conversations.title,
      pinned: conversations.pinned,
      messageCount: conversations.messageCount,
      updatedAt: conversations.updatedAt,
      lastRole: sql<string | null>`(
        select role from messages m
        where m.conversation_id = conversations.id
        order by m.created_at desc limit 1
      )`,
    })
    .from(conversations)
    .orderBy(desc(conversations.pinned), desc(conversations.updatedAt));

  return NextResponse.json({
    conversations: rows.map((r) => ({
      ...r,
      updatedAt: r.updatedAt.toISOString(),
    })),
  });
}

export async function POST(req: Request) {
  await ensureSeeded();
  const body = await req.json().catch(() => ({}));
  const title =
    typeof body.title === "string" && body.title.trim()
      ? body.title.trim().slice(0, 80)
      : "Новый диалог";

  const [row] = await db
    .insert(conversations)
    .values({ title, messageCount: 0 })
    .returning();

  await emit("chat.created", { id: row.id, title }, { source: "chat-service" });

  return NextResponse.json({ conversation: row }, { status: 201 });
}
