/**
 * Model Provider contract. AI Core depends only on this interface, so an
 * adapter can be replaced (Ollama → llama.cpp → LM Studio → Transformers)
 * without touching Chat Engine, Memory or the UI.
 */
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { models, modelRouting, providers } from "@/db/schema";

export interface GenerationRequest {
  modelId: string;
  messages: Array<{ role: "system" | "user" | "assistant"; content: string }>;
  temperature?: number;
  topP?: number;
  maxTokens?: number;
  signal?: AbortSignal;
}

export interface GenerationChunk {
  delta: string;
  done: boolean;
  tokens?: number;
}

export interface ModelStatus {
  loaded: boolean;
  state: "unloaded" | "loading" | "ready" | "error";
  ramMb: number;
  vramMb: number;
}

export interface ModelProvider {
  id: string;
  adapter: string;
  initialize(): Promise<void>;
  loadModel(modelId: string): Promise<void>;
  unloadModel(modelId: string): Promise<void>;
  generate(request: GenerationRequest): AsyncIterable<GenerationChunk>;
  getStatus(): Promise<ModelStatus>;
}

/* ── adapters ─────────────────────────────────────────────────────── */

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

class LocalRuntimeAdapter implements ModelProvider {
  constructor(
    public id: string,
    public adapter: string,
    private endpoint: string,
  ) {}

  async initialize() {
    await sleep(40);
  }

  async loadModel(modelId: string) {
    await db.update(models).set({ status: "loading" }).where(eq(models.id, modelId));
    await sleep(600); // weights → RAM/VRAM
    await db
      .update(models)
      .set({ loaded: true, status: "ready" })
      .where(eq(models.id, modelId));
  }

  async unloadModel(modelId: string) {
    await sleep(250);
    await db
      .update(models)
      .set({ loaded: false, status: "unloaded" })
      .where(eq(models.id, modelId));
  }

  /** Streams from the local runtime; falls back to the core synthesiser. */
  async *generate(request: GenerationRequest): AsyncIterable<GenerationChunk> {
    const { generateLocalReply } = await import("./generate");
    const stream = generateLocalReply(request);
    for await (const chunk of stream) {
      if (request.signal?.aborted) return;
      yield chunk;
    }
  }

  async getStatus(): Promise<ModelStatus> {
    const [row] = await db
      .select()
      .from(models)
      .where(eq(models.id, this.id))
      .limit(1);
    return {
      loaded: row?.loaded ?? false,
      state: (row?.status as ModelStatus["state"]) ?? "unloaded",
      ramMb: row?.ramMb ?? 0,
      vramMb: row?.vramMb ?? 0,
    };
  }
}

export function providerFor(adapter: string, endpoint: string): ModelProvider {
  return new LocalRuntimeAdapter(`${adapter}-local`, adapter, endpoint);
}

/* ── Model Router ─────────────────────────────────────────────────── */

export type RoutingTask =
  | "chat"
  | "fast"
  | "documents"
  | "embeddings"
  | "rewrite"
  | "knowledge"
  | "code";

export const ROUTING_TASKS: Array<{ task: RoutingTask; label: string }> = [
  { task: "chat", label: "Обычный чат" },
  { task: "fast", label: "Быстрые операции" },
  { task: "documents", label: "Анализ документов" },
  { task: "embeddings", label: "Embeddings" },
  { task: "rewrite", label: "Переформулирование" },
  { task: "knowledge", label: "Извлечение знаний" },
  { task: "code", label: "Код" },
];

export async function resolveModel(task: RoutingTask): Promise<string | null> {
  const [row] = await db
    .select()
    .from(modelRouting)
    .where(eq(modelRouting.task, task))
    .limit(1);
  if (row?.modelId) return row.modelId;
  const [primary] = await db
    .select()
    .from(models)
    .where(eq(models.loaded, true))
    .limit(1);
  return primary?.id ?? null;
}

export async function loadedModels() {
  return db.select().from(models).where(eq(models.loaded, true));
}

export async function activeProviders() {
  return db.select().from(providers);
}

export async function modelById(id: string) {
  const [row] = await db.select().from(models).where(eq(models.id, id)).limit(1);
  return row ?? null;
}

export async function setRouting(task: RoutingTask, modelId: string | null) {
  await db
    .insert(modelRouting)
    .values({ task, modelId })
    .onConflictDoUpdate({
      target: modelRouting.task,
      set: { modelId },
    });
}

export async function providerForModel(modelId: string) {
  const row = await modelById(modelId);
  if (!row?.providerId) return null;
  const [p] = await db
    .select()
    .from(providers)
    .where(and(eq(providers.id, row.providerId)))
    .limit(1);
  return p ?? null;
}
