import { NextResponse } from "next/server";
import { ensureSeeded } from "@/lib/bootstrap";
import { ROUTING_TASKS, setRouting, type RoutingTask } from "@/lib/providers";

export const dynamic = "force-dynamic";

export async function PUT(req: Request) {
  await ensureSeeded();
  const body = await req.json().catch(() => ({}));
  const task = String(body.task ?? "") as RoutingTask;
  const modelId = typeof body.modelId === "string" ? body.modelId : null;

  if (!ROUTING_TASKS.some((t) => t.task === task)) {
    return NextResponse.json({ error: "unknown task" }, { status: 400 });
  }

  await setRouting(task, modelId);
  return NextResponse.json({ ok: true, task, modelId });
}
