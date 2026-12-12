import { NextResponse } from "next/server";
import { desc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { memoryPolicy, memoryRecords, settings } from "@/db/schema";
import { ensureSeeded } from "@/lib/bootstrap";
import { emit } from "@/lib/events";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  await ensureSeeded();
  const url = new URL(req.url);
  const type = url.searchParams.get("type");

  const rows = await db
    .select()
    .from(memoryRecords)
    .orderBy(desc(memoryRecords.pinned), desc(memoryRecords.importance))
    .limit(300);

  const policy = await db.select().from(memoryPolicy);
  const blocked = await db
    .select()
    .from(settings)
    .where(eq(settings.key, "memory.blockedTypes"));

  const filtered = type ? rows.filter((r) => r.type === type) : rows;

  const byType = rows.reduce<Record<string, number>>((acc, r) => {
    acc[r.type] = (acc[r.type] ?? 0) + 1;
    return acc;
  }, {});

  return NextResponse.json({
    records: filtered.map((r) => ({
      id: r.id,
      type: r.type,
      content: r.content,
      confidence: r.confidence,
      importance: r.importance,
      tags: r.tags ?? [],
      pinned: r.pinned,
      accessCount: r.accessCount,
      sourceIds: r.sourceIds ?? [],
      createdAt: r.createdAt.toISOString(),
      updatedAt: r.updatedAt.toISOString(),
      lastAccessedAt: r.lastAccessedAt?.toISOString() ?? null,
    })),
    byType,
    total: rows.length,
    policy: policy.map((p) => ({ type: p.type, enabled: p.enabled, horizonDays: p.horizonDays })),
    blockedTypes: (blocked[0]?.value as string[]) ?? [],
  });
}

export async function POST(req: Request) {
  await ensureSeeded();
  const body = await req.json().catch(() => ({}));
  const content = String(body.content ?? "").trim();
  if (!content) return NextResponse.json({ error: "content required" }, { status: 400 });

  const [row] = await db
    .insert(memoryRecords)
    .values({
      type: String(body.type ?? "semantic"),
      content: content.slice(0, 600),
      confidence: Number(body.confidence ?? 0.7),
      importance: Number(body.importance ?? 0.7),
      tags: Array.isArray(body.tags) ? body.tags.map(String) : [],
      sourceIds: [],
    })
    .returning();

  await emit(
    "memory.record.created",
    { id: row.id, type: row.type },
    { source: "memory-worker" },
  );

  return NextResponse.json({ record: row }, { status: 201 });
}

export async function PATCH(req: Request) {
  await ensureSeeded();
  const body = await req.json().catch(() => ({}));
  const type = String(body.type ?? "");
  if (!type) return NextResponse.json({ error: "type required" }, { status: 400 });

  const [row] = await db
    .insert(memoryPolicy)
    .values({ type, enabled: Boolean(body.enabled), horizonDays: body.horizonDays ?? 90 })
    .onConflictDoUpdate({
      target: memoryPolicy.type,
      set: { enabled: Boolean(body.enabled), horizonDays: body.horizonDays ?? 90 },
    })
    .returning();

  return NextResponse.json({ policy: row });
}
