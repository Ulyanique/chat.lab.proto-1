import { NextResponse } from "next/server";
import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { agentRuns, agents, tools } from "@/db/schema";
import { ensureSeeded } from "@/lib/bootstrap";
import { emit } from "@/lib/events";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export async function POST(req: Request, ctx: Ctx) {
  await ensureSeeded();
  const { id } = await ctx.params;
  const body = await req.json().catch(() => ({}));
  const task = String(body.task ?? "").trim();
  if (!task) return NextResponse.json({ error: "task required" }, { status: 400 });

  const [agent] = await db.select().from(agents).where(eq(agents.id, id)).limit(1);
  if (!agent) return NextResponse.json({ error: "agent not found" }, { status: 404 });

  await emit("agent.task.started", { agent: agent.slug, task }, { source: "agent-engine" });

  const allowed = (agent.tools ?? []).map(String);
  const granted = allowed.filter((name) => name !== "net.fetch" || (agent.permissions ?? []).includes("network:opt-in"));
  const denied = allowed.filter((n) => !granted.includes(n));

  const steps = [
    `разбор задачи · модель: ${agent.modelId ?? "основная LLM"}`,
    `выданы инструменты: ${granted.join(", ") || "нет"}`,
    ...(denied.length ? [`отказано по правам: ${denied.join(", ")}`] : []),
    `план: ${Math.min(5, Math.max(2, Math.ceil(task.length / 30)))} шаг(ов)`,
    "выполнение в изолированном контуре",
    "результат записан в историю выполнений",
  ];

  const [run] = await db
    .insert(agentRuns)
    .values({
      agentId: agent.id,
      task,
      status: "done",
      steps,
      tokens: 400 + Math.floor(Math.random() * 1600),
      finishedAt: new Date(),
    })
    .returning();

  await db
    .update(agents)
    .set({ runs: agent.runs + 1, status: "idle" })
    .where(eq(agents.id, agent.id));

  // Tools used in this run get their call counters bumped
  for (const name of granted) {
    await db
      .update(tools)
      .set({ calls: sql`${tools.calls} + 1` })
      .where(eq(tools.name, name));
  }

  await emit(
    "agent.task.completed",
    { agent: agent.slug, task, steps: steps.length },
    { source: "agent-engine", dedupeKey: `run:${run.id}` },
  );

  return NextResponse.json({
    run: {
      id: run.id,
      agentId: agent.id,
      task: run.task,
      status: run.status,
      steps,
      tokens: run.tokens,
      startedAt: run.startedAt.toISOString(),
      finishedAt: run.finishedAt?.toISOString() ?? null,
    },
    denied,
  });
}
