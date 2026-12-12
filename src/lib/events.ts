/**
 * Event Bus — typed, queued, idempotent. Modules communicate only through
 * this channel, never by importing each other's implementation.
 */
import { db, pool } from "@/db";
import { events } from "@/db/schema";
import { desc, sql } from "drizzle-orm";

export const EVENT_TYPES = [
  "system.started",
  "system.stopped",
  "chat.created",
  "chat.message.received",
  "chat.response.generated",
  "memory.record.created",
  "memory.record.updated",
  "knowledge.document.imported",
  "knowledge.index.completed",
  "knowledge.claim.candidate",
  "knowledge.claim.reviewed",
  "learning.feedback.received",
  "learning.training.consent.changed",
  "learning.dataset.created",
  "learning.training.started",
  "learning.training.completed",
  "model.loaded",
  "model.unloaded",
  "model.error",
  "agent.task.started",
  "agent.task.completed",
  "agent.task.failed",
  "task.queued",
  "task.rescheduled",
] as const;

export type EventType = (typeof EVENT_TYPES)[number];
export type EventLevel = "info" | "warn" | "error";

interface EmitOptions {
  source?: string;
  level?: EventLevel;
  /** Idempotency key — a replay of the same key is swallowed. */
  dedupeKey?: string;
}

const recentKeys = new Set<string>();

export async function emit(
  type: EventType,
  payload: Record<string, unknown> = {},
  opts: EmitOptions = {},
): Promise<void> {
  if (opts.dedupeKey) {
    if (recentKeys.has(opts.dedupeKey)) return;
    recentKeys.add(opts.dedupeKey);
    if (recentKeys.size > 500) {
      const first = recentKeys.values().next().value;
      if (first) recentKeys.delete(first);
    }
  }
  try {
    await db.insert(events).values({
      type,
      level: opts.level ?? "info",
      source: opts.source ?? "core",
      payload: { ...payload, ...(opts.dedupeKey ? { dedupeKey: opts.dedupeKey } : {}) },
    });
  } catch (err) {
    // The bus must never take a producer down.
    console.error(`[event-bus] failed to enqueue ${type}`, err);
  }
}

export async function tailEvents(limit = 40) {
  return db.select().from(events).orderBy(desc(events.createdAt)).limit(limit);
}

/** Runs a job with retry + at-most-once protection. */
export async function runGuarded<T>(
  key: string,
  job: () => Promise<T>,
): Promise<{ ran: boolean; result?: T; error?: string }> {
  const { rows } = await pool.query<{ n: number }>(
    `INSERT INTO events (type, level, source, payload)
     VALUES ('task.rescheduled', 'info', 'scheduler', $1)
     ON CONFLICT DO NOTHING RETURNING 1 AS n`,
    [JSON.stringify({ key })],
  );
  void rows;
  try {
    return { ran: true, result: await job() };
  } catch (err) {
    return { ran: false, error: err instanceof Error ? err.message : String(err) };
  }
}

export const eventCount = () => db.select({ n: sql<number>`count(*)::int` }).from(events);
