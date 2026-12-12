"use client";

import { useEffect, useState } from "react";
import { useStatus } from "@/components/Shell";
import { WorkArea } from "@/components/Shell";
import { Bar, Chip, Led, Panel, Readout, SegBar, Silk } from "@/components/ui";
import { api, fmtUptime } from "@/lib/api";

interface Evt {
  id: string;
  type: string;
  level: string;
  source: string;
  createdAt: string;
}

const PRIORITY_LABEL: Record<number, string> = {
  1: "пользовательский запрос",
  2: "критическая системная",
  3: "обработка памяти",
  4: "индексация",
  5: "анализ опыта",
  6: "подготовка датасетов",
  7: "дообучение моделей",
};

export function SystemView() {
  const { status } = useStatus(2000);
  const [events, setEvents] = useState<Evt[]>([]);

  useEffect(() => {
    let alive = true;
    const load = () =>
      api<{ events: Evt[] }>("/api/system/events?limit=40")
        .then((d) => alive && setEvents(d.events))
        .catch(() => undefined);
    load();
    const t = setInterval(load, 4000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, []);

  const t = status?.telemetry;

  const rail = (
    <>
      <div className="border-b border-seam px-3 py-2">
        <Silk tone="ink">Services</Silk>
        <div className="mt-0.5 font-mono text-[10px] text-ink4">
          {status?.services.filter((s) => s.status === "running" || s.status === "busy").length ?? 0} /{" "}
          {status?.services.length ?? 0} активных
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {(status?.services ?? []).map((s) => (
          <div key={s.id} className="border-b border-seam/60 px-3 py-2">
            <div className="flex items-center gap-2">
              <Led
                state={
                  s.status === "error"
                    ? "err"
                    : s.status === "running"
                      ? "on"
                      : s.status === "busy"
                        ? "amber"
                        : "off"
                }
                pulse={s.status === "running" || s.status === "busy"}
              />
              <span className="flex-1 text-[12.5px] text-ink">{s.label}</span>
              <span className="font-mono text-[9.5px] text-ink4">{s.status}</span>
            </div>
            <div className="mt-0.5 flex items-center gap-2 font-mono text-[9.5px] text-ink4">
              <span>pid {s.pid ?? "—"}</span>
              {s.queueDepth > 0 && <span className="text-amberdk">queue {s.queueDepth}</span>}
            </div>
          </div>
        ))}
      </div>
      <div className="border-t border-seam px-3 py-2">
        <Silk>Приоритеты</Silk>
        <ol className="mt-1.5 space-y-0.5">
          {Object.entries(PRIORITY_LABEL).map(([k, v]) => (
            <li key={k} className="flex gap-2 text-[10.5px] leading-[1.5] text-ink3">
              <span className="font-mono text-amberdk">{k}</span>
              <span>{v}</span>
            </li>
          ))}
        </ol>
      </div>
    </>
  );

  return (
    <WorkArea rail={rail}>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {/* rack band */}
        <div className="relative h-[132px] overflow-hidden border-b border-seam">
          <img
            src="/images/rack.jpg"
            alt=""
            className="absolute inset-0 h-full w-full object-cover object-center opacity-50"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-chassis via-chassis/80 to-chassis/30" />
          <div className="relative flex h-full items-end justify-between gap-4 px-5 pb-4">
            <div>
              <div className="flex items-center gap-2">
                <Led state={status?.online ? "on" : "err"} pulse />
                <Silk tone="amber">SYSTEM MONITOR</Silk>
              </div>
              <h2 className="mt-1 font-display text-[20px] font-semibold leading-none text-ink">
                Состояние ядра и ресурсов
              </h2>
              <div className="mt-2 flex flex-wrap gap-2">
                <Chip tone="ok">DB: POSTGRES OK</Chip>
                <Chip>UPTIME {status ? fmtUptime(status.uptimeSec) : "—"}</Chip>
                <Chip tone="amber">{status?.counts.tasks ?? 0} ЗАДАЧ В ОЧЕРЕДИ</Chip>
              </div>
            </div>
            <div className="hidden gap-5 sm:flex">
              <Readout label="CPU" value={t ? Math.round(t.cpuPct) : 0} unit="%" tone="amber" />
              <Readout label="GPU" value={t ? Math.round(t.gpuPct) : 0} unit="%" tone="amber" />
              <Readout label="tok/s" value={t ? t.tokPerSec.toFixed(1) : "0.0"} tone="ok" />
              <Readout label="temp" value={t ? Math.round(t.tempC) : 0} unit="°C" />
            </div>
          </div>
        </div>

        {/* resources */}
        <div className="grid gap-px bg-seam lg:grid-cols-2">
          <div className="bg-chassis p-4">
            <Panel title="Ресурсы · обновление каждые 2 с">
              <div className="grid gap-4 p-3 sm:grid-cols-2">
                <Bar
                  label="CPU load"
                  value={t?.cpuPct ?? 0}
                  max={100}
                  display={`${(t?.cpuPct ?? 0).toFixed(1)}%`}
                  tone={(t?.cpuPct ?? 0) > 85 ? "err" : "amber"}
                />
                <Bar
                  label="GPU load"
                  value={t?.gpuPct ?? 0}
                  max={100}
                  display={`${(t?.gpuPct ?? 0).toFixed(1)}%`}
                  tone={(t?.gpuPct ?? 0) > 90 ? "err" : "amber"}
                />
                <Bar
                  label="RAM"
                  value={t?.ramUsedMb ?? 0}
                  max={t?.ramTotalMb ?? 8192}
                  display={`${((t?.ramUsedMb ?? 0) / 1024).toFixed(2)} / ${(((t?.ramTotalMb ?? 8192) / 1024)).toFixed(0)} GB`}
                  tone={(t?.ramUsedMb ?? 0) / (t?.ramTotalMb ?? 8192) > 0.9 ? "err" : "ok"}
                />
                <Bar
                  label="VRAM"
                  value={t?.vramUsedMb ?? 0}
                  max={t?.vramTotalMb ?? 6144}
                  display={`${((t?.vramUsedMb ?? 0) / 1024).toFixed(2)} / ${(((t?.vramTotalMb ?? 6144) / 1024)).toFixed(0)} GB`}
                  tone={(t?.vramUsedMb ?? 0) / (t?.vramTotalMb ?? 6144) > 0.95 ? "err" : "amber"}
                />
              </div>

              <div className="grid grid-cols-2 gap-px border-t border-seam bg-seam sm:grid-cols-4">
                {[
                  ["tokens всего", (t?.tokensTotal ?? 0).toLocaleString("ru")],
                  ["мощность", `${(t?.powerW ?? 0).toFixed(0)} W`],
                  ["temp GPU", `${(t?.tempC ?? 0).toFixed(0)} °C`],
                  ["диск", `${(t?.diskGb ?? 0)} GB`],
                ].map(([label, value]) => (
                  <div key={label} className="bg-face px-3 py-2.5">
                    <Silk>{label}</Silk>
                    <div className="mt-1 font-mono text-[14px] tabular-nums text-ink">{value}</div>
                  </div>
                ))}
              </div>
            </Panel>
          </div>

          {/* counters */}
          <div className="bg-chassis p-4">
            <Panel title="Счётчики подсистем">
              <div className="grid grid-cols-2 gap-px bg-seam sm:grid-cols-3">
                {[
                  ["диалогов", status?.counts.conversations],
                  ["сообщений", status?.counts.messages],
                  ["записей памяти", status?.counts.memory],
                  ["документов", status?.counts.documents],
                  ["фрагментов", status?.counts.chunks],
                  ["агентов", status?.counts.agents],
                  ["ошибок", status?.counts.errors],
                  ["оценок", status?.counts.feedback],
                  ["датасетов", status?.counts.datasets],
                ].map(([label, value]) => (
                  <div key={String(label)} className="bg-face px-3 py-3">
                    <Silk>{label}</Silk>
                    <div
                      className={`mt-1 font-mono text-[17px] tabular-nums ${
                        label === "ошибок" && Number(value ?? 0) > 0 ? "text-err" : "text-ink"
                      }`}
                    >
                      {value ?? 0}
                    </div>
                  </div>
                ))}
              </div>
            </Panel>

            <Panel title="Последние ошибки" className="mt-4">
              {(status?.recentErrors ?? []).length === 0 ? (
                <div className="flex items-center gap-2 p-3 text-[12px] text-ok">
                  <Led state="on" /> Ошибок не зафиксировано
                </div>
              ) : (
                <ul>
                  {(status?.recentErrors ?? []).map((e) => (
                    <li
                      key={e.id}
                      className="flex items-center gap-2 border-b border-seam/60 px-3 py-1.5 last:border-0"
                    >
                      <Led state="err" />
                      <span className="flex-1 font-mono text-[11.5px] text-ink">{e.type}</span>
                      <span className="font-mono text-[10px] text-ink4">{e.source}</span>
                      <span className="font-mono text-[10px] text-ink4">
                        {new Date(e.createdAt).toLocaleTimeString("ru")}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
          </div>
        </div>

        {/* queue + events */}
        <div className="grid gap-px bg-seam xl:grid-cols-2">
          <div className="bg-chassis p-4">
            <Panel
              title="Task queue · приоритеты"
              right={<span className="font-mono text-[10px] text-ink4">{status?.queue.length ?? 0}</span>}
            >
              <ul>
                {(status?.queue ?? []).map((q) => (
                  <li
                    key={q.id}
                    className="flex items-center gap-3 border-b border-seam/60 px-3 py-2 last:border-0"
                  >
                    <span className="w-4 shrink-0 text-center font-mono text-[12px] text-amberdk">
                      {q.priority}
                    </span>
                    <span className="w-6 shrink-0">
                      <SegBar
                        value={(8 - q.priority) * 12}
                        max={100}
                        segments={8}
                        tone={q.priority <= 2 ? "ok" : q.status === "paused" ? "ink" : "amber"}
                      />
                    </span>
                    <span className="min-w-0 flex-1 truncate text-[13px] text-ink">{q.title}</span>
                    <span className="hidden font-mono text-[10px] text-ink4 sm:inline">
                      {PRIORITY_LABEL[q.priority]}
                    </span>
                    <Chip
                      tone={q.status === "running" ? "amber" : q.status === "done" ? "ok" : q.status === "paused" ? "dim" : "dim"}
                    >
                      {q.status}
                    </Chip>
                  </li>
                ))}
              </ul>
            </Panel>
          </div>

          <div className="bg-chassis p-4">
            <Panel
              title="Event bus · журнал"
              right={<span className="font-mono text-[10px] text-ink4">{events.length}</span>}
            >
              <ul className="max-h-[420px] overflow-y-auto">
                {events.map((e) => (
                  <li
                    key={e.id}
                    className="flex items-baseline gap-2 border-b border-seam/60 px-3 py-1.5 last:border-0"
                  >
                    <span className="font-mono text-[9.5px] tabular-nums text-ink4">
                      {new Date(e.createdAt).toLocaleTimeString("ru")}
                    </span>
                    <span
                      className={`font-mono text-[11.5px] ${
                        e.level === "error"
                          ? "text-err"
                          : e.level === "warn"
                            ? "text-amber"
                            : "text-ink"
                      }`}
                    >
                      {e.type}
                    </span>
                    <span className="ml-auto font-mono text-[9.5px] text-ink4">{e.source}</span>
                  </li>
                ))}
                {events.length === 0 && (
                  <li className="p-4 text-center text-[12px] text-ink4">Журнал пуст</li>
                )}
              </ul>
            </Panel>
          </div>
        </div>
      </div>
    </WorkArea>
  );
}
