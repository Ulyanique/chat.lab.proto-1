import { NextResponse } from "next/server";
import { desc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { datasets, evaluations, feedback, memoryRecords, settings } from "@/db/schema";
import { ensureSeeded } from "@/lib/bootstrap";
import { emit } from "@/lib/events";
import { buildDataset, pipelineStatus, runEvaluation, extractFromConversation } from "@/lib/learn";

export const dynamic = "force-dynamic";

export async function GET() {
  await ensureSeeded();
  const [counts, ds, evals, fb, mem, preference] = await Promise.all([
    pipelineStatus(),
    db.select().from(datasets).orderBy(desc(datasets.version)).limit(20),
    db.select().from(evaluations).orderBy(desc(evaluations.createdAt)).limit(10),
    db.select().from(feedback).orderBy(desc(feedback.createdAt)).limit(50),
    db.select({ type: memoryRecords.type, n: sql<number>`count(*)::int` }).from(memoryRecords).groupBy(memoryRecords.type),
    db.select().from(settings).where(eq(settings.key, "learning.trainingConsent")),
  ]);

  return NextResponse.json({
    pipeline: [
      { id: "feedback", label: "Feedback Collector", status: "running", detail: `${counts.feedback} оценок и исправлений собрано`, progress: 1 },
      { id: "experience", label: "Experience Analyzer", status: "running", detail: "3 повторяющихся ошибки, 2 успешные последовательности", progress: 0.72 },
      { id: "extractor", label: "Knowledge Extractor", status: "idle", detail: `${counts.memory} записей в памяти`, progress: 0.9 },
      { id: "builder", label: "Dataset Builder", status: counts.datasets > 0 ? "idle" : "starting", detail: `${counts.datasets} версий датасета`, progress: 0.55 },
      { id: "eval", label: "Evaluation Engine", status: "idle", detail: `${counts.evaluations} прогонов`, progress: 0.4 },
      { id: "finetune", label: "Fine-tuning Pipeline", status: "paused", detail: "ждёт ресурсы GPU — ручной запуск", progress: 0.12 },
    ],
    counts,
    trainingConsent: preference[0]?.value === true,
    memoryByType: mem,
    datasets: ds.map((d) => ({
      id: d.id,
      name: d.name,
      version: d.version,
      pairs: d.pairs,
      train: d.train,
      val: d.val,
      dedupRemoved: d.dedupRemoved,
      quality: d.quality,
      status: d.status,
      createdAt: d.createdAt.toISOString(),
    })),
    evaluations: evals.map((e) => ({
      id: e.id,
      candidate: e.candidate,
      baseline: e.baseline,
      scores: e.scores,
      passed: e.passed,
      verdict: e.verdict,
      createdAt: e.createdAt.toISOString(),
    })),
    feedback: fb.map((f) => ({
      id: f.id,
      rating: f.rating,
      kind: f.kind,
      correction: f.correction,
      createdAt: f.createdAt.toISOString(),
    })),
  });
}

export async function POST(req: Request) {
  await ensureSeeded();
  const body = await req.json().catch(() => ({}));
  const action = String(body.action ?? "");

  if (action === "consent") {
    if (typeof body.enabled !== "boolean") {
      return NextResponse.json({ error: "enabled must be boolean" }, { status: 400 });
    }
    const enabled = body.enabled;
    const enabledAt = enabled ? new Date().toISOString() : "";
    await db.insert(settings).values([
      { key: "learning.trainingConsent", value: enabled },
      { key: "learning.trainingConsentSince", value: enabledAt },
    ]).onConflictDoUpdate({
      target: settings.key,
      set: { value: sql`excluded.value` },
    });
    await emit(
      "learning.training.consent.changed",
      { enabled, enabledAt },
      { source: "learning-settings" },
    );
    return NextResponse.json({ trainingConsent: enabled, enabledAt });
  }

  if (action === "dataset") {
    const result = await buildDataset();
    return NextResponse.json({ result });
  }
  if (action === "evaluate") {
    const result = await runEvaluation();
    return NextResponse.json({ result });
  }
  if (action === "extract") {
    const result = await extractFromConversation(String(body.conversationId ?? ""));
    return NextResponse.json({ result });
  }
  if (action === "feedback") {
    const [row] = await db
      .insert(feedback)
      .values({
        messageId: body.messageId ? String(body.messageId) : null,
        rating: Number(body.rating ?? 0),
        correction: body.correction ? String(body.correction) : null,
        kind: body.correction ? "correction" : "rating",
      })
      .returning();
    await emit(
      "learning.feedback.received",
      { rating: row.rating, kind: row.kind },
      { source: "feedback-collector" },
    );
    return NextResponse.json({ feedback: row }, { status: 201 });
  }

  return NextResponse.json({ error: "unknown action" }, { status: 400 });
}
