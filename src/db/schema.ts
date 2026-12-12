import {
  boolean,
  doublePrecision,
  integer,
  jsonb,
  pgTable,
  real,
  text,
  timestamp,
} from "drizzle-orm/pg-core";

const id = () =>
  text("id")
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID());

const now = () =>
  timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow();

/* ── CHAT ─────────────────────────────────────────────────────────── */

export const conversations = pgTable("conversations", {
  id: id(),
  title: text("title").notNull(),
  modelId: text("model_id"),
  pinned: boolean("pinned").notNull().default(false),
  messageCount: integer("message_count").notNull().default(0),
  createdAt: now(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const messages = pgTable("messages", {
  id: id(),
  conversationId: text("conversation_id")
    .notNull()
    .references(() => conversations.id, { onDelete: "cascade" }),
  role: text("role").notNull(), // user | assistant | system
  content: text("content").notNull(),
  modelId: text("model_id"),
  tokensIn: integer("tokens_in").notNull().default(0),
  tokensOut: integer("tokens_out").notNull().default(0),
  latencyMs: integer("latency_ms").notNull().default(0),
  status: text("status").notNull().default("complete"), // streaming | complete | stopped | error
  sources: jsonb("sources").$type<Array<{ doc: string; chunk: number; score: number }>>(),
  memoryIds: jsonb("memory_ids").$type<string[]>().notNull().default([]),
  createdAt: now(),
});

/* ── MODELS ───────────────────────────────────────────────────────── */

export const providers = pgTable("providers", {
  id: id(),
  adapter: text("adapter").notNull(), // ollama | llama-cpp | lm-studio | transformers
  name: text("name").notNull(),
  endpoint: text("endpoint").notNull(),
  status: text("status").notNull().default("stopped"),
  version: text("version"),
  latencyMs: integer("latency_ms").notNull().default(0),
});

export const models = pgTable("models", {
  id: id(),
  name: text("name").notNull(),
  providerId: text("provider_id").references(() => providers.id, {
    onDelete: "set null",
  }),
  family: text("family").notNull(),
  quantization: text("quantization").notNull(),
  params: text("params").notNull(),
  contextWindow: integer("context_window").notNull(),
  sizeMb: integer("size_mb").notNull(),
  ramMb: integer("ram_mb").notNull(),
  vramMb: integer("vram_mb").notNull(),
  loaded: boolean("loaded").notNull().default(false),
  status: text("status").notNull().default("unloaded"), // unloaded | loading | ready | error
  temperature: real("temperature").notNull().default(0.7),
  topP: real("top_p").notNull().default(0.9),
  maxTokens: integer("max_tokens").notNull().default(1024),
  capabilities: jsonb("capabilities")
    .$type<string[]>()
    .notNull().default([]),
});

export const modelRouting = pgTable("model_routing", {
  task: text("task").primaryKey(),
  modelId: text("model_id").references(() => models.id, { onDelete: "set null" }),
});

/* ── MEMORY ───────────────────────────────────────────────────────── */

export const memoryRecords = pgTable("memory_records", {
  id: id(),
  type: text("type").notNull(), // episodic | semantic | procedural | profile
  content: text("content").notNull(),
  sourceIds: jsonb("source_ids").$type<string[]>().notNull().default([]),
  confidence: real("confidence").notNull().default(0.5),
  importance: real("importance").notNull().default(0.5),
  tags: jsonb("tags").$type<string[]>().notNull().default([]),
  pinned: boolean("pinned").notNull().default(false),
  accessCount: integer("access_count").notNull().default(0),
  createdAt: now(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  lastAccessedAt: timestamp("last_accessed_at", { withTimezone: true }),
});

export const memoryPolicy = pgTable("memory_policy", {
  type: text("type").primaryKey(),
  enabled: boolean("enabled").notNull().default(true),
  horizonDays: integer("horizon_days").notNull().default(90),
});

/* ── KNOWLEDGE ────────────────────────────────────────────────────── */

export const documents = pgTable("documents", {
  id: id(),
  filename: text("filename").notNull(),
  ext: text("ext").notNull(),
  title: text("title").notNull(),
  bytes: integer("bytes").notNull().default(0),
  chunks: integer("chunks").notNull().default(0),
  indexed: integer("indexed").notNull().default(0),
  status: text("status").notNull().default("queued"), // queued | processing | indexed | error
  tags: jsonb("tags").$type<string[]>().notNull().default([]),
  importedAt: now(),
  indexedAt: timestamp("indexed_at", { withTimezone: true }),
});

export const docChunks = pgTable("doc_chunks", {
  id: id(),
  documentId: text("document_id")
    .notNull()
    .references(() => documents.id, { onDelete: "cascade" }),
  ordinal: integer("ordinal").notNull(),
  text: text("text").notNull(),
  embedding: jsonb("embedding").$type<number[]>().notNull().default([]),
  tokens: integer("tokens").notNull().default(0),
});

/** Source-grounded candidate facts. Claims remain reviewable and traceable. */
export const knowledgeClaims = pgTable("knowledge_claims", {
  id: id(),
  subject: text("subject").notNull(),
  predicate: text("predicate").notNull(),
  object: text("object").notNull(),
  documentId: text("document_id")
    .notNull()
    .references(() => documents.id, { onDelete: "cascade" }),
  chunkId: text("chunk_id")
    .notNull()
    .references(() => docChunks.id, { onDelete: "cascade" }),
  evidence: text("evidence").notNull(),
  confidence: real("confidence").notNull().default(0.5),
  status: text("status").notNull().default("candidate"), // candidate | verified | rejected
  createdAt: now(),
});

/* ── LEARNING ─────────────────────────────────────────────────────── */

export const feedback = pgTable("feedback", {
  id: id(),
  messageId: text("message_id"),
  rating: integer("rating").notNull(), // 1 | -1 | 0
  correction: text("correction"),
  kind: text("kind").notNull().default("rating"), // rating | correction | preference
  createdAt: now(),
});

export const datasets = pgTable("datasets", {
  id: id(),
  name: text("name").notNull(),
  version: integer("version").notNull(),
  pairs: integer("pairs").notNull().default(0),
  train: integer("train").notNull().default(0),
  val: integer("val").notNull().default(0),
  dedupRemoved: integer("dedup_removed").notNull().default(0),
  quality: real("quality").notNull().default(0),
  status: text("status").notNull().default("draft"), // draft | ready | promoted | rejected
  createdAt: now(),
});

export const evaluations = pgTable("evaluations", {
  id: id(),
  candidate: text("candidate").notNull(),
  baseline: text("baseline").notNull(),
  scores: jsonb("scores").$type<Record<string, number>>().notNull().default({}),
  passed: boolean("passed").notNull().default(false),
  verdict: text("verdict").notNull().default("pending"),
  createdAt: now(),
});

/* ── AGENTS / TOOLS / PLUGINS ─────────────────────────────────────── */

export const agents = pgTable("agents", {
  id: id(),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique(),
  description: text("description").notNull(),
  systemPrompt: text("system_prompt").notNull(),
  tools: jsonb("tools").$type<string[]>().notNull().default([]),
  permissions: jsonb("permissions").$type<string[]>().notNull().default([]),
  modelId: text("model_id"),
  status: text("status").notNull().default("idle"),
  runs: integer("runs").notNull().default(0),
});

export const agentRuns = pgTable("agent_runs", {
  id: id(),
  agentId: text("agent_id")
    .notNull()
    .references(() => agents.id, { onDelete: "cascade" }),
  task: text("task").notNull(),
  status: text("status").notNull().default("running"),
  steps: jsonb("steps").$type<string[]>().notNull().default([]),
  tokens: integer("tokens").notNull().default(0),
  startedAt: now(),
  finishedAt: timestamp("finished_at", { withTimezone: true }),
});

export const tools = pgTable("tools", {
  id: id(),
  name: text("name").notNull().unique(),
  description: text("description").notNull(),
  inputSchema: jsonb("input_schema").$type<Record<string, unknown>>(),
  permission: text("permission").notNull().default("read"),
  enabled: boolean("enabled").notNull().default(true),
  calls: integer("calls").notNull().default(0),
});

export const plugins = pgTable("plugins", {
  id: id(),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  version: text("version").notNull(),
  description: text("description").notNull(),
  permissions: jsonb("permissions").$type<string[]>().notNull().default([]),
  entrypoint: text("entrypoint").notNull(),
  status: text("status").notNull().default("installed"), // installed | disabled | incompatible
});

/* ── RUNTIME / MONITORING ─────────────────────────────────────────── */

export const services = pgTable("services", {
  id: id(),
  name: text("name").notNull().unique(),
  label: text("label").notNull(),
  status: text("status").notNull().default("stopped"),
  pid: integer("pid"),
  uptimeSec: integer("uptime_sec").notNull().default(0),
  heartbeat: timestamp("heartbeat", { withTimezone: true }),
  queueDepth: integer("queue_depth").notNull().default(0),
});

export const tasks = pgTable("tasks", {
  id: id(),
  kind: text("kind").notNull(),
  title: text("title").notNull(),
  priority: integer("priority").notNull().default(5), // 1 = user request … 7 = fine-tune
  status: text("status").notNull().default("queued"), // queued | running | done | paused | failed
  service: text("service"),
  createdAt: now(),
  startedAt: timestamp("started_at", { withTimezone: true }),
});

export const events = pgTable("events", {
  id: id(),
  type: text("type").notNull(),
  level: text("level").notNull().default("info"),
  source: text("source").notNull().default("core"),
  payload: jsonb("payload").$type<Record<string, unknown>>().default({}),
  createdAt: now(),
});

export const settings = pgTable("settings", {
  key: text("key").primaryKey(),
  value: jsonb("value").notNull(),
});
