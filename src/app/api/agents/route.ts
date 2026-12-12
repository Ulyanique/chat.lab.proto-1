import { NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { agentRuns, agents, models, tools } from "@/db/schema";
import { ensureSeeded } from "@/lib/bootstrap";

export const dynamic = "force-dynamic";

export async function GET() {
  await ensureSeeded();
  const [rows, runs, toolRows, modelRows] = await Promise.all([
    db.select().from(agents),
    db.select().from(agentRuns).orderBy(desc(agentRuns.startedAt)).limit(30),
    db.select().from(tools),
    db.select().from(models),
  ]);

  const modelById = new Map(modelRows.map((m) => [m.id, m.name]));

  return NextResponse.json({
    agents: rows.map((a) => ({
      id: a.id,
      name: a.name,
      slug: a.slug,
      description: a.description,
      systemPrompt: a.systemPrompt,
      tools: a.tools ?? [],
      permissions: a.permissions ?? [],
      modelId: a.modelId,
      modelName: a.modelId ? (modelById.get(a.modelId) ?? null) : null,
      status: a.status,
      runs: a.runs,
    })),
    runs: runs.map((r) => ({
      id: r.id,
      agentId: r.agentId,
      task: r.task,
      status: r.status,
      steps: r.steps ?? [],
      tokens: r.tokens,
      startedAt: r.startedAt.toISOString(),
      finishedAt: r.finishedAt?.toISOString() ?? null,
    })),
    tools: toolRows.map((t) => ({
      id: t.id,
      name: t.name,
      description: t.description,
      permission: t.permission,
      enabled: t.enabled,
      calls: t.calls,
      inputSchema: t.inputSchema,
    })),
  });
}

export async function POST(req: Request) {
  await ensureSeeded();
  const body = await req.json().catch(() => ({}));
  const slug = String(body.slug ?? "");
  const [row] = await db.select().from(agents).where(eq(agents.slug, slug)).limit(1);
  if (!row) return NextResponse.json({ error: "agent not found" }, { status: 404 });

  const [updated] = await db
    .update(agents)
    .set({ status: body.status === "stopped" ? "idle" : row.status })
    .where(eq(agents.id, row.id))
    .returning();

  return NextResponse.json({ agent: updated });
}
