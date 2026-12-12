import { and, desc, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db } from "@/db";
import { docChunks, documents, knowledgeClaims } from "@/db/schema";
import { ensureSeeded } from "@/lib/bootstrap";
import { emit } from "@/lib/events";

export const dynamic = "force-dynamic";

const MAX_FIELD = 500;
const MAX_EVIDENCE = 1200;

export async function GET(req: Request) {
  await ensureSeeded();
  const url = new URL(req.url);
  const status = url.searchParams.get("status");
  const documentId = url.searchParams.get("documentId");
  const conditions = [];
  if (status && ["candidate", "verified", "rejected"].includes(status)) {
    conditions.push(eq(knowledgeClaims.status, status));
  }
  if (documentId) conditions.push(eq(knowledgeClaims.documentId, documentId));

  const rows = await db
    .select({
      id: knowledgeClaims.id,
      subject: knowledgeClaims.subject,
      predicate: knowledgeClaims.predicate,
      object: knowledgeClaims.object,
      evidence: knowledgeClaims.evidence,
      confidence: knowledgeClaims.confidence,
      status: knowledgeClaims.status,
      createdAt: knowledgeClaims.createdAt,
      documentId: documents.id,
      documentTitle: documents.title,
      chunkId: docChunks.id,
      ordinal: docChunks.ordinal,
    })
    .from(knowledgeClaims)
    .innerJoin(documents, eq(knowledgeClaims.documentId, documents.id))
    .innerJoin(docChunks, eq(knowledgeClaims.chunkId, docChunks.id))
    .where(conditions.length ? and(...conditions) : undefined)
    .orderBy(desc(knowledgeClaims.createdAt))
    .limit(200);

  return NextResponse.json({ claims: rows });
}

/** Add a source-backed claim for later review; does not assert it as fact. */
export async function POST(req: Request) {
  await ensureSeeded();
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "valid JSON body required" }, { status: 400 });
  }

  const subject = clean(body.subject);
  const predicate = clean(body.predicate);
  const object = clean(body.object);
  const documentId = clean(body.documentId);
  const chunkId = clean(body.chunkId);
  const evidence = typeof body.evidence === "string" ? body.evidence.trim() : "";

  if (!subject || !predicate || !object || !documentId || !chunkId || !evidence) {
    return NextResponse.json(
      { error: "subject, predicate, object, documentId, chunkId and evidence are required" },
      { status: 400 },
    );
  }
  if (evidence.length > MAX_EVIDENCE) {
    return NextResponse.json({ error: `evidence exceeds ${MAX_EVIDENCE} characters` }, { status: 400 });
  }
  const confidence = typeof body.confidence === "number" ? body.confidence : 0.5;
  if (!Number.isFinite(confidence) || confidence < 0 || confidence > 1) {
    return NextResponse.json({ error: "confidence must be between 0 and 1" }, { status: 400 });
  }

  const [source] = await db
    .select({ documentId: docChunks.documentId, text: docChunks.text })
    .from(docChunks)
    .where(and(eq(docChunks.id, chunkId), eq(docChunks.documentId, documentId)))
    .limit(1);
  if (!source) return NextResponse.json({ error: "source chunk not found" }, { status: 404 });
  if (!source.text.includes(evidence)) {
    return NextResponse.json(
      { error: "evidence must be an exact excerpt from the selected source chunk" },
      { status: 400 },
    );
  }

  const [claim] = await db
    .insert(knowledgeClaims)
    .values({ subject, predicate, object, documentId, chunkId, evidence, confidence, status: "candidate" })
    .returning();

  await emit(
    "knowledge.claim.candidate",
    { claimId: claim.id, documentId, chunkId },
    { source: "knowledge-graph" },
  );
  return NextResponse.json({ claim }, { status: 201 });
}

function clean(value: unknown): string {
  return typeof value === "string" ? value.trim().slice(0, MAX_FIELD) : "";
}
