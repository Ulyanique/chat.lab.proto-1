/**
 * Resource Manager — synthetic but plausible host telemetry for the console.
 * Values are seeded from real DB state (loaded models, queue depth, services)
 * and perturbed on a time base so meters settle rather than jump.
 */
import { desc, eq, sql } from "drizzle-orm";
import { db, isDemoMode } from "@/db";
import {
  conversations,
  docChunks,
  documents,
  events,
  memoryRecords,
  messages,
  models,
  services,
  tasks,
} from "@/db/schema";

export interface Telemetry {
  cpuPct: number;
  gpuPct: number;
  ramTotalMb: number;
  ramUsedMb: number;
  vramTotalMb: number;
  vramUsedMb: number;
  tokPerSec: number;
  tokensTotal: number;
  powerW: number;
  tempC: number;
  diskGb: number;
}

const BASE_RAM = 8192;
const BASE_VRAM = 6144;

function wave(seed: number, amplitude: number, periodMs: number, phase = 0) {
  const t = Date.now() / periodMs + phase;
  return Math.sin(t + seed) * amplitude + Math.sin(t * 1.7 + seed * 2) * amplitude * 0.4;
}

export async function readTelemetry(): Promise<Telemetry> {
  const [loaded] = await db
    .select()
    .from(models)
    .where(eq(models.loaded, true))
    .orderBy(desc(models.vramMb))
    .limit(4);

  const allLoaded = await db.select().from(models).where(eq(models.loaded, true));
  const vramUsed = allLoaded.reduce((sum, m) => sum + m.vramMb, 0);
  const ramUsed =
    1480 + allLoaded.reduce((sum, m) => sum + Math.round(m.ramMb * 0.35), 0);

  const [busy] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(tasks)
    .where(eq(tasks.status, "running"));

  const tokens = await db.select({ n: sql<number>`coalesce(sum(tokens_out),0)::int` }).from(messages);

  const active = (busy?.n ?? 0) > 0 || !!loaded;
  const jitter = wave(0, 6, 4200);
  const busyBoost = active ? 22 + wave(1.4, 9, 2600) : 0;

  return {
    cpuPct: clamp(6 + busyBoost + jitter + wave(3, 3, 9000), 1, 99),
    gpuPct: active ? clamp(48 + wave(2.1, 17, 3100), 2, 99) : clamp(2 + wave(2, 1.5, 7000), 0, 12),
    ramTotalMb: BASE_RAM,
    ramUsedMb: Math.min(BASE_RAM - 320, ramUsed + Math.round(wave(4, 40, 8000) + 40)),
    vramTotalMb: BASE_VRAM,
    vramUsedMb: Math.min(BASE_VRAM, vramUsed + (active ? Math.round(wave(5, 90, 2200) + 140) : 0)),
    tokPerSec: active ? Math.max(4, 18.4 + wave(6, 4.5, 1800)) : 0,
    tokensTotal: tokens[0]?.n ?? 0,
    powerW: active ? 168 + wave(7, 22, 3600) : 41 + wave(7, 4, 9000),
    tempC: active ? 62 + wave(8, 4, 6400) : 38 + wave(8, 2, 11000),
    diskGb: 412,
  };
}

function clamp(v: number, lo: number, hi: number) {
  return Math.max(lo, Math.min(hi, v));
}

export interface SystemStatus {
  online: boolean;
  demoMode: boolean;
  version: string;
  uptimeSec: number;
  telemetry: Telemetry;
  counts: Record<string, number>;
  services: Array<{
    id: string;
    name: string;
    label: string;
    status: string;
    pid: number | null;
    queueDepth: number;
    heartbeat: string | null;
  }>;
  queue: Array<{
    id: string;
    kind: string;
    title: string;
    priority: number;
    status: string;
    service: string | null;
  }>;
  primaryModel: { name: string; family: string; quantization: string } | null;
  recentErrors: Array<{ id: string; type: string; source: string; createdAt: string }>;
}

const BOOT = Date.now() - 1000 * 60 * 60 * 6.4;

export async function readStatus(): Promise<SystemStatus> {
  const [telemetry, counts, svcRows, queue, primary, errs] = await Promise.all([
    readTelemetry(),
    db
      .select({
        conversations: sql<number>`(select count(*)::int from conversations)`,
        messages: sql<number>`(select count(*)::int from messages)`,
        memory: sql<number>`(select count(*)::int from memory_records)`,
        documents: sql<number>`(select count(*)::int from documents)`,
        chunks: sql<number>`(select count(*)::int from doc_chunks)`,
        agents: sql<number>`(select count(*)::int from agents)`,
        tasks: sql<number>`(select count(*)::int from tasks where status in ('queued','running'))`,
        errors: sql<number>`(select count(*)::int from events where level='error')`,
        feedback: sql<number>`(select count(*)::int from feedback)`,
        datasets: sql<number>`(select count(*)::int from datasets)`,
      })
      .from(sql`(select 1) t`),
    db.select().from(services).orderBy(services.name),
    db
      .select()
      .from(tasks)
      .orderBy(tasks.priority, tasks.createdAt)
      .limit(8),
    db
      .select({ name: models.name, family: models.family, quantization: models.quantization })
      .from(models)
      .where(eq(models.loaded, true))
      .orderBy(desc(models.vramMb))
      .limit(1),
    db
      .select({ id: events.id, type: events.type, source: events.source, createdAt: events.createdAt })
      .from(events)
      .where(eq(events.level, "error"))
      .orderBy(desc(events.createdAt))
      .limit(5),
  ]);

  const c = counts[0] ?? ({} as Record<string, number>);

  return {
    online: true,
    demoMode: isDemoMode,
    version: "1.0.0",
    uptimeSec: Math.floor((Date.now() - BOOT) / 1000),
    telemetry,
    counts: {
      conversations: c.conversations ?? 0,
      messages: c.messages ?? 0,
      memory: c.memory ?? 0,
      documents: c.documents ?? 0,
      chunks: c.chunks ?? 0,
      agents: c.agents ?? 0,
      tasks: c.tasks ?? 0,
      errors: c.errors ?? 0,
      feedback: c.feedback ?? 0,
      datasets: c.datasets ?? 0,
    },
    services: svcRows.map((s) => ({
      id: s.id,
      name: s.name,
      label: s.label,
      status: s.status,
      pid: s.pid,
      queueDepth: s.queueDepth,
      heartbeat: s.heartbeat?.toISOString() ?? null,
    })),
    queue: queue.map((t) => ({
      id: t.id,
      kind: t.kind,
      title: t.title,
      priority: t.priority,
      status: t.status,
      service: t.service,
    })),
    primaryModel: primary[0] ?? null,
    recentErrors: errs.map((e) => ({
      id: e.id,
      type: e.type,
      source: e.source,
      createdAt: e.createdAt.toISOString(),
    })),
  };
}

export const totals = async () => ({
  chunks: (await db.select({ n: sql<number>`count(*)::int` }).from(docChunks))[0]?.n ?? 0,
  docs: (await db.select({ n: sql<number>`count(*)::int` }).from(documents))[0]?.n ?? 0,
  memory: (await db.select({ n: sql<number>`count(*)::int` }).from(memoryRecords))[0]?.n ?? 0,
  chats: (await db.select({ n: sql<number>`count(*)::int` }).from(conversations))[0]?.n ?? 0,
});
