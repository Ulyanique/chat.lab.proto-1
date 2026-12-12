import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { docChunks, documents } from "@/db/schema";
import { ensureSeeded } from "@/lib/bootstrap";
import { cosine, embed, keywordScore } from "@/lib/embed";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  await ensureSeeded();
  const url = new URL(req.url);
  const query = url.searchParams.get("q") ?? "";
  const limit = Math.min(30, Number(url.searchParams.get("limit") ?? 8));
  const docFilter = url.searchParams.get("documentId");

  const rows = await db
    .select({
      id: docChunks.id,
      documentId: docChunks.documentId,
      ordinal: docChunks.ordinal,
      text: docChunks.text,
      embedding: docChunks.embedding,
      tokens: docChunks.tokens,
      title: documents.title,
      filename: documents.filename,
    })
    .from(docChunks)
    .innerJoin(documents, eq(docChunks.documentId, documents.id))
    .limit(600);

  const scoped = docFilter ? rows.filter((r) => r.documentId === docFilter) : rows;

  if (!query.trim()) {
    return NextResponse.json({
      mode: "browse",
      results: scoped.slice(0, limit).map((r) => ({
        id: r.id,
        doc: r.title,
        filename: r.filename,
        ordinal: r.ordinal,
        text: r.text,
        tokens: r.tokens,
        score: 0,
      })),
    });
  }

  const qv = embed(query);
  const results = scoped
    .map((r) => ({
      id: r.id,
      doc: r.title,
      filename: r.filename,
      ordinal: r.ordinal,
      text: r.text,
      tokens: r.tokens,
      score: Number(
        (0.65 * cosine(qv, r.embedding ?? []) + 0.35 * keywordScore(query, r.text)).toFixed(4),
      ),
    }))
    .filter((r) => r.score > 0.08)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);

  return NextResponse.json({ mode: "hybrid", results });
}
