import { NextResponse } from "next/server";
import { desc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { docChunks, documents } from "@/db/schema";
import { ensureSeeded } from "@/lib/bootstrap";
import { emit } from "@/lib/events";
import { embed, estimateTokens } from "@/lib/embed";

export const dynamic = "force-dynamic";

export async function GET() {
  await ensureSeeded();
  const rows = await db
    .select()
    .from(documents)
    .orderBy(desc(documents.importedAt));

  const chunkCount = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(docChunks);

  return NextResponse.json({
    documents: rows.map((d) => ({
      id: d.id,
      filename: d.filename,
      title: d.title,
      ext: d.ext,
      bytes: d.bytes,
      chunks: d.chunks,
      indexed: d.indexed,
      status: d.status,
      tags: d.tags ?? [],
      importedAt: d.importedAt.toISOString(),
      indexedAt: d.indexedAt?.toISOString() ?? null,
    })),
    totals: { documents: rows.length, chunks: chunkCount[0]?.n ?? 0 },
  });
}

/** Import → extract → chunk → embed → index. */
export async function POST(req: Request) {
  await ensureSeeded();
  const body = await req.json().catch(() => ({}));
  const filename = String(body.filename ?? "untitled.txt").trim().slice(0, 120);
  const raw = String(body.content ?? "").trim();
  if (!raw) return NextResponse.json({ error: "content required" }, { status: 400 });

  const ext = filename.includes(".") ? filename.split(".").pop()!.toLowerCase() : "txt";
  const title = filename.replace(/\.[^.]+$/, "");

  const paragraphs = raw
    .split(/\n{2,}/)
    .map((p) => p.replace(/\s+/g, " ").trim())
    .filter((p) => p.length > 40);

  const pieces: string[] = [];
  for (const p of paragraphs) {
    if (p.length <= 700) {
      pieces.push(p);
    } else {
      for (let i = 0; i < p.length; i += 700) pieces.push(p.slice(i, i + 700));
    }
  }
  if (!pieces.length) pieces.push(raw.slice(0, 700));

  const docId = crypto.randomUUID();
  await db.insert(documents).values({
    id: docId,
    filename,
    ext,
    title,
    bytes: raw.length,
    chunks: pieces.length,
    indexed: 0,
    status: "processing",
    tags: Array.isArray(body.tags) ? body.tags.map(String) : [ext],
  });

  await emit(
    "knowledge.document.imported",
    { documentId: docId, filename, chunks: pieces.length },
    { source: "indexing-worker" },
  );

  for (let i = 0; i < pieces.length; i++) {
    await db.insert(docChunks).values({
      documentId: docId,
      ordinal: i + 1,
      text: pieces[i],
      embedding: embed(pieces[i]),
      tokens: estimateTokens(pieces[i]),
    });
  }

  const [done] = await db
    .update(documents)
    .set({ indexed: pieces.length, status: "indexed", indexedAt: new Date() })
    .where(eq(documents.id, docId))
    .returning();

  await emit(
    "knowledge.index.completed",
    { documentId: docId, chunks: pieces.length },
    { source: "indexing-worker", dedupeKey: `index:${docId}` },
  );

  return NextResponse.json({ document: done }, { status: 201 });
}
