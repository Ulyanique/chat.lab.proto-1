CREATE TABLE IF NOT EXISTS "knowledge_claims" (
  "id" text PRIMARY KEY NOT NULL,
  "subject" text NOT NULL,
  "predicate" text NOT NULL,
  "object" text NOT NULL,
  "document_id" text NOT NULL REFERENCES "documents"("id") ON DELETE CASCADE,
  "chunk_id" text NOT NULL REFERENCES "doc_chunks"("id") ON DELETE CASCADE,
  "evidence" text NOT NULL,
  "confidence" real NOT NULL DEFAULT 0.5 CHECK ("confidence" >= 0 AND "confidence" <= 1),
  "status" text NOT NULL DEFAULT 'candidate' CHECK ("status" IN ('candidate', 'verified', 'rejected')),
  "created_at" timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS "knowledge_claims_document_id_idx" ON "knowledge_claims" ("document_id");
CREATE INDEX IF NOT EXISTS "knowledge_claims_status_created_at_idx" ON "knowledge_claims" ("status", "created_at" DESC);
