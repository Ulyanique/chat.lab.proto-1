import { NextResponse } from "next/server";
import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { modelRouting, models, providers } from "@/db/schema";
import { ensureSeeded } from "@/lib/bootstrap";
import { ROUTING_TASKS } from "@/lib/providers";

export const dynamic = "force-dynamic";

export async function GET() {
  await ensureSeeded();
  const [rows, routing, provs] = await Promise.all([
    db.select().from(models).orderBy(asc(models.loaded), asc(models.name)),
    db.select().from(modelRouting),
    db.select().from(providers),
  ]);

  const modelById = new Map(rows.map((m) => [m.id, m]));

  return NextResponse.json({
    providers: provs.map((p) => ({
      id: p.id,
      adapter: p.adapter,
      name: p.name,
      endpoint: p.endpoint,
      status: p.status,
      version: p.version,
      latencyMs: p.latencyMs,
    })),
    models: rows.map((m) => ({
      id: m.id,
      name: m.name,
      family: m.family,
      quantization: m.quantization,
      params: m.params,
      contextWindow: m.contextWindow,
      sizeMb: m.sizeMb,
      ramMb: m.ramMb,
      vramMb: m.vramMb,
      loaded: m.loaded,
      status: m.status,
      temperature: m.temperature,
      topP: m.topP,
      maxTokens: m.maxTokens,
      capabilities: m.capabilities ?? [],
    })),
    routing: ROUTING_TASKS.map(({ task, label }) => ({
      task,
      label,
      modelId: routing.find((r) => r.task === task)?.modelId ?? null,
      modelName:
        modelById.get(routing.find((r) => r.task === task)?.modelId ?? "")?.name ??
        null,
    })),
    totals: {
      loaded: rows.filter((m) => m.loaded).length,
      vramUsed: rows.filter((m) => m.loaded).reduce((s, m) => s + m.vramMb, 0),
      ramUsed: rows.filter((m) => m.loaded).reduce((s, m) => s + m.ramMb, 0),
    },
  });
}
