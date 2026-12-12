# Knowledge system: first implementation boundary

The first increment deliberately separates **source-backed claims** from established facts. No imported page is allowed to silently become ground truth, and no online source is fetched by the server yet.

## Current flow

1. Import text into `documents` and `doc_chunks` using the existing knowledge API.
2. An extractor (future worker) proposes a claim as `(subject, predicate, object)` and must attach an exact evidence excerpt, document ID, and chunk ID.
3. `POST /api/knowledge/claims` checks that the chunk belongs to the document and that the evidence is literally present in that chunk. The claim is saved as `candidate`.
4. A reviewer may set the claim to `verified`, `rejected`, or back to `candidate` with `PATCH /api/knowledge/claims/:id`.
5. `GET /api/knowledge/claims` exposes claims, source title, chunk ordinal, evidence, confidence, and status.

Claims retain provenance through foreign keys. Removing a document removes its chunks and claims. Confidence is metadata for prioritization, not a proof of truth. Verification means reviewed in this system; it does not imply independent external corroboration.

## Database

Apply `drizzle/0001_knowledge_claims.sql` after the existing `documents` and `doc_chunks` tables exist. The Drizzle schema contains the matching `knowledgeClaims` definition. This additive migration creates no model-training data and does not change existing documents.

## Personal-data training gate

The Learning screen now has an opt-in control, off by default. Enabling it records a consent timestamp. Dataset building accepts only explicit correction feedback created after that timestamp; ordinary chat history and extracted personal memory are excluded. Turning consent off blocks future dataset builds. This MVP stores dataset metadata only; it does not yet persist training pairs, start a training worker, or modify model weights.

## Next milestones

- Add an explicit source registry: canonical URL or dump identifier, capture/revision time, language, license, attribution, and ingestion hash.
- Implement bounded, resumable ingestion as durable jobs; do not put bulk crawling or model training in a Next.js request handler.
- Add deterministic parsers and model-assisted extraction behind a worker interface. Preserve evidence spans and extraction/model versions for every candidate.
- Add entity resolution, aliases, typed predicates, temporal qualifiers, contradiction links, and graph queries only after measuring extraction accuracy.
- Add multimodal assets via modality-specific extractors; retain links between each extracted text/transcript/region and the exact source asset and location.
- Build evaluation sets for extraction precision/recall, source attribution, contradiction detection, and downstream answers before any automated promotion.
- Keep corpus learning separate from personal-chat training consent. A public corpus import must not implicitly authorize use of private conversations.

## Not included yet

This increment does not crawl the web, download Wikipedia, parse PDFs/images/audio/video, invoke an LLM for claim extraction, run a background worker, or fine-tune model weights. Those require bounded resource policies, source-specific license handling, and a measurable evaluation plan.
