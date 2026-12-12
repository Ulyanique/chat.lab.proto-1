import { NextResponse } from "next/server";
import { desc } from "drizzle-orm";
import { db } from "@/db";
import { memoryRecords } from "@/db/schema";
import { ensureSeeded } from "@/lib/bootstrap";
import { cosine, embed, keywordScore } from "@/lib/embed";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  await ensureSeeded();
  const body = await req.json().catch(() => ({}));
  const query = String(body.query ?? "").trim();
  const limit = Math.min(50, Number(body.limit ?? 12));

  const rows = await db
    .select()
    .from(memoryRecords)
    .orderBy(desc(memoryRecords.pinned), desc(memoryRecords.importance))
    .limit(300);

  if (!query) {
    return NextResponse.json({
      results: rows.slice(0, limit).map((r) => ({ ...r, score: 0 })),
      mode: "browse",
    });
  }

  const qv = embed(query);
  const results = rows
    .map((r) => ({
      id: r.id,
      type: r.type,
      content: r.content,
      confidence: r.confidence,
      importance: r.importance,
      tags: r.tags ?? [],
      pinned: r.pinned,
      score: Number(
        (0.65 * cosine(qv, embed(r.content)) + 0.35 * keywordScore(query, r.content)).toFixed(4),
      ),
    }))
    .filter((r) => r.score > 0.05)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);

  return NextResponse.json({ results, mode: "hybrid" });
}
