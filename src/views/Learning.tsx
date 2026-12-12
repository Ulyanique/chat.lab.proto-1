"use client";

import { useEffect, useState } from "react";
import { FlaskConical, Play, RefreshCw, ShieldCheck, XOctagon } from "lucide-react";
import { WorkArea } from "@/components/Shell";
import { Btn, Chip, Led, Panel, SegBar, Silk } from "@/components/ui";
import { api, timeAgo } from "@/lib/api";

interface Stage {
  id: string;
  label: string;
  status: string;
  detail: string;
  progress: number;
}
interface Dataset {
  id: string;
  name: string;
  version: number;
  pairs: number;
  train: number;
  val: number;
  dedupRemoved: number;
  quality: number;
  status: string;
  createdAt: string;
}
interface Evaluation {
  id: string;
  candidate: string;
  baseline: string;
  scores: Record<string, number>;
  passed: boolean;
  verdict: string;
  createdAt: string;
}
interface FeedbackRow {
  id: string;
  rating: number;
  kind: string;
  correction: string | null;
  createdAt: string;
}

export function LearningView() {
  const [stages, setStages] = useState<Stage[]>([]);
  const [datasets, setDatasets] = useState<Dataset[]>([]);
  const [evaluations, setEvaluations] = useState<Evaluation[]>([]);
  const [feedback, setFeedback] = useState<FeedbackRow[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [trainingConsent, setTrainingConsent] = useState(false);

  async function load() {
    const data = await api<{
      pipeline: Stage[];
      datasets: Dataset[];
      evaluations: Evaluation[];
      feedback: FeedbackRow[];
      counts: Record<string, number>;
      trainingConsent: boolean;
    }>("/api/learning");
    setStages(data.pipeline);
    setDatasets(data.datasets);
    setEvaluations(data.evaluations);
    setFeedback(data.feedback);
    setCounts(data.counts);
    setTrainingConsent(data.trainingConsent);
  }

  useEffect(() => {
    // The state updates happen after the API request resolves; this is an async data subscription.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, []);

  async function toggleTrainingConsent() {
    setBusy("consent");
    try {
      const enabled = !trainingConsent;
      await api("/api/learning", {
        method: "POST",
        body: JSON.stringify({ action: "consent", enabled }),
      });
      setTrainingConsent(enabled);
      setNotice(enabled
        ? "Согласие включено. Для датасета будут рассматриваться только новые явные исправления."
        : "Согласие отключено. Новые исправления не попадут в будущие датасеты.");
      await load();
    } finally {
      setBusy(null);
    }
  }

  async function action(kind: "dataset" | "evaluate" | "extract") {
    setBusy(kind);
    try {
      const res = await api<{ result: Record<string, unknown> }>("/api/learning", {
        method: "POST",
        body: JSON.stringify({ action: kind }),
      });
      const r = res.result;
      setNotice(
        kind === "dataset"
          ? typeof r.blocked === "string"
            ? r.blocked
            : `Датасет v${r.version} собран: ${r.pairs} пар, качество ${r.quality}`
          : kind === "evaluate"
            ? `Прогон завершён: ${String(r.verdict)}`
            : `Извлечено ${String(r.created)} записей, дубликатов ${String(r.duplicates)}`,
      );
      await load();
      setTimeout(() => setNotice(null), 5000);
    } finally {
      setBusy(null);
    }
  }

  const rail = (
    <>
      <div className="border-b border-seam px-3 py-2">
        <Silk tone="ink">Pipeline</Silk>
      </div>
      <ul className="border-b border-seam">
        {stages.map((s) => (
          <li key={s.id} className="border-b border-seam/60 px-3 py-2 last:border-0">
            <div className="flex items-center gap-2">
              <Led
                state={
                  s.status === "running"
                    ? "on"
                    : s.status === "paused"
                      ? "off"
                      : s.status === "idle"
                        ? "amber"
                        : "amber"
                }
                pulse={s.status === "running"}
              />
              <span className="text-[12px] text-ink">{s.label}</span>
            </div>
            <div className="mt-1.5">
              <SegBar value={s.progress * 100} max={100} segments={16} tone={s.status === "paused" ? "ink" : "amber"} />
            </div>
            <div className="mt-1 font-mono text-[9.5px] text-ink4">{s.detail}</div>
          </li>
        ))}
      </ul>

      <div className="px-3 py-2.5">
        <Silk>Сбор данных</Silk>
        <div className="mt-1.5 font-mono text-[10.5px] text-ink2">
          {counts.feedback ?? 0} оценок · {counts.datasets ?? 0} датасетов
        </div>
        <div className="font-mono text-[10.5px] text-ink2">
          {counts.memory ?? 0} записей · {counts.evaluations ?? 0} прогонов
        </div>
      </div>

      <div className="mt-auto border-t border-seam px-3 py-2">
        <p className="text-[11px] leading-[1.5] text-ink3">
          Обучение не запускается само: на 8 ГБ ОЗУ это ручная или планируемая операция.
        </p>
      </div>
    </>
  );

  const latest = evaluations[0];

  return (
    <WorkArea rail={rail}>
      <div className="flex h-9 shrink-0 items-center justify-between border-b border-seam bg-panel/70 px-4">
        <div className="flex items-center gap-2.5">
          <Led state="amber" pulse />
          <Silk tone="amber">LEARNING ENGINE</Silk>
          <span className="font-mono text-[10px] text-ink4">
            {stages.filter((s) => s.status === "running").length} активных этапов
          </span>
        </div>
        <div className="flex gap-1.5">
          <Btn onClick={() => void action("extract")} disabled={!!busy}>
            {busy === "extract" ? <RefreshCw size={11} className="animate-spin" /> : <Play size={11} />}
            ИЗВЛЕЧЬ ФАКТЫ
          </Btn>
          <Btn onClick={() => void action("dataset")} disabled={!!busy}>
            {busy === "dataset" ? <RefreshCw size={11} className="animate-spin" /> : <FlaskConical size={11} />}
            СОБРАТЬ ДАТАСЕТ
          </Btn>
          <Btn variant="solid" onClick={() => void action("evaluate")} disabled={!!busy}>
            {busy === "evaluate" ? <RefreshCw size={11} className="animate-spin" /> : <ShieldCheck size={11} />}
            ОЦЕНИТЬ ВЕРСИЮ
          </Btn>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-4">
        {notice && (
          <div className="mb-3 border border-ok/40 bg-ok/8 px-3 py-2 text-[12.5px] text-ok">
            {notice}
          </div>
        )}

        <Panel title="Разрешение на обучение" className="mb-4">
          <div className="flex flex-col gap-3 p-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="max-w-3xl text-[12px] leading-relaxed text-ink2">
              По умолчанию выключено. При включении будущие явные исправления могут войти в черновой датасет;
              история чатов и автоматическая память не используются. Отключение блокирует последующий сбор.
            </div>
            <Btn variant={trainingConsent ? "solid" : "ghost"} disabled={busy === "consent"} onClick={() => void toggleTrainingConsent()}>
              {busy === "consent" && <RefreshCw size={11} className="animate-spin" />}
              {trainingConsent ? "СОГЛАСИЕ ВКЛЮЧЕНО" : "ВКЛЮЧИТЬ ОБУЧЕНИЕ"}
            </Btn>
          </div>
        </Panel>

        <div className="grid gap-4 xl:grid-cols-2">
          {/* datasets */}
          <Panel
            title="Dataset Builder · версии"
            right={<span className="font-mono text-[10px] text-ink4">split 90 / 10</span>}
          >
            <div className="overflow-x-auto">
            <table className="w-full border-collapse text-[12.5px]">
              <thead>
                <tr>
                  <Th>Версия</Th>
                  <Th>Пары</Th>
                  <Th>Train / Val</Th>
                  <Th>Дубли</Th>
                  <Th>Качество</Th>
                  <Th>Статус</Th>
                </tr>
              </thead>
              <tbody>
                {datasets.map((d) => (
                  <tr key={d.id} className="border-b border-seam/60 last:border-0">
                    <td className="px-3 py-2">
                      <span className="font-mono text-[11.5px] text-ink">{d.name}</span>
                      <div className="text-[10px] text-ink4">{timeAgo(d.createdAt)}</div>
                    </td>
                    <td className="px-3 py-2 font-mono tabular-nums text-ink2">{d.pairs}</td>
                    <td className="px-3 py-2 font-mono tabular-nums text-ink2">
                      {d.train} / {d.val}
                    </td>
                    <td className="px-3 py-2 font-mono tabular-nums text-ink3">−{d.dedupRemoved}</td>
                    <td className="px-3 py-2">
                      <div className="flex items-center gap-1.5">
                        <span className="w-[60px]">
                          <SegBar value={d.quality * 100} max={100} segments={12} tone={d.quality > 0.7 ? "ok" : "amber"} />
                        </span>
                        <span className="font-mono text-[10.5px] tabular-nums text-ink2">
                          {d.quality.toFixed(2)}
                        </span>
                      </div>
                    </td>
                    <td className="px-3 py-2">
                      <Chip tone={d.status === "promoted" ? "ok" : d.status === "rejected" ? "err" : "amber"}>
                        {d.status}
                      </Chip>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
          </Panel>

          {/* evaluation */}
          <Panel
            title="Evaluation Engine · сравнение версий"
            right={
              latest ? (
                <Chip tone={latest.passed ? "ok" : "err"}>{latest.passed ? "PASS" : "FAIL"}</Chip>
              ) : null
            }
          >
            {latest ? (
              <div className="p-3">
                <div className="mb-3 flex flex-wrap items-center gap-2 border-b border-seam pb-3">
                  <span className="font-mono text-[12px] text-amber">{latest.candidate}</span>
                  <span className="text-ink3">против</span>
                  <span className="font-mono text-[12px] text-ink2">{latest.baseline}</span>
                </div>

                <ul className="space-y-2.5">
                  {Object.entries(latest.scores).map(([metric, value]) => (
                    <li key={metric}>
                      <div className="mb-1 flex items-baseline justify-between gap-2">
                        <span className="text-[12.5px] text-ink2">{metric}</span>
                        <span className="font-mono text-[11.5px] tabular-nums text-ink">
                          {Number(value).toFixed(3)}
                        </span>
                      </div>
                      <SegBar
                        value={Number(value) * 100}
                        max={100}
                        segments={24}
                        tone={
                          metric === "Количество ошибок"
                            ? Number(value) > 0.1
                              ? "err"
                              : "ok"
                            : Number(value) >= 0.8
                              ? "ok"
                              : "amber"
                        }
                      />
                    </li>
                  ))}
                </ul>

                <div
                  className={`mt-3 border px-3 py-2 text-[12.5px] ${
                    latest.passed ? "border-ok/40 bg-ok/8 text-ok" : "border-err/40 bg-err/8 text-err"
                  }`}
                >
                  {latest.passed ? <ShieldCheck size={12} className="mr-1.5 inline" /> : <XOctagon size={12} className="mr-1.5 inline" />}
                  {latest.verdict}
                </div>

                <div className="mt-3 border-t border-seam pt-2.5 text-[11.5px] leading-[1.6] text-ink3">
                  Новая версия не заменяет рабочую автоматически: при провале маршрут
                  остаётся на предыдущем идентификаторе модели.
                </div>
              </div>
            ) : (
              <div className="p-6 text-center text-[12px] text-ink4">Прогонов пока нет</div>
            )}
          </Panel>
        </div>

        {/* feedback */}
        <Panel
          title="Experience Learning · оценки и исправления"
          className="mt-4"
          right={<span className="font-mono text-[10px] text-ink4">{feedback.length} записей</span>}
        >
          <ul>
            {feedback.map((f) => (
              <li key={f.id} className="flex items-start gap-3 border-b border-seam/60 px-3 py-2 last:border-0">
                <span className="mt-0.5">
                  <Chip tone={f.kind === "correction" ? "amber" : f.rating > 0 ? "ok" : "err"}>
                    {f.kind === "correction" ? "CORRECTION" : f.rating > 0 ? "+1" : "−1"}
                  </Chip>
                </span>
                <span className="flex-1 text-[13px] leading-[1.55] text-ink2">
                  {f.correction ?? "Оценка ответа без комментария"}
                </span>
                <span className="font-mono text-[9.5px] text-ink4">{timeAgo(f.createdAt)}</span>
              </li>
            ))}
          </ul>
        </Panel>
      </div>
    </WorkArea>
  );
}

function Th({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return (
    <th
      className={`silk border-b border-seam px-3 py-1.5 text-left font-medium text-ink3 ${className}`}
    >
      {children}
    </th>
  );
}
