"use client";

import { useEffect, useState } from "react";
import { ArrowDownToLine, ArrowUpFromLine, RotateCw } from "lucide-react";
import { WorkArea, useStatus } from "@/components/Shell";
import { Bar, Btn, Chip, Led, Panel, SegBar, Silk } from "@/components/ui";
import { api, fmtBytes } from "@/lib/api";

interface Model {
  id: string;
  name: string;
  family: string;
  quantization: string;
  params: string;
  contextWindow: number;
  sizeMb: number;
  ramMb: number;
  vramMb: number;
  loaded: boolean;
  status: string;
  temperature: number;
  topP: number;
  maxTokens: number;
  capabilities: string[];
}
interface Provider {
  id: string;
  adapter: string;
  name: string;
  endpoint: string;
  status: string;
  version: string;
  latencyMs: number;
}
interface Route {
  task: string;
  label: string;
  modelId: string | null;
  modelName: string | null;
}

export function ModelsView() {
  const [models, setModels] = useState<Model[]>([]);
  const [providers, setProviders] = useState<Provider[]>([]);
  const [routing, setRouting] = useState<Route[]>([]);
  const [totals, setTotals] = useState({ loaded: 0, vramUsed: 0, ramUsed: 0 });
  const [selected, setSelected] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const { status } = useStatus(3000);

  async function load() {
    const data = await api<{
      models: Model[];
      providers: Provider[];
      routing: Route[];
      totals: { loaded: number; vramUsed: number; ramUsed: number };
    }>("/api/models");
    setModels(data.models);
    setProviders(data.providers);
    setRouting(data.routing);
    setTotals(data.totals);
    if (!selected && data.models.length) setSelected(data.models[0].id);
  }

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function toggle(m: Model) {
    setBusy(m.id);
    try {
      await api("/api/models/load", {
        method: "POST",
        body: JSON.stringify({ id: m.id, action: m.loaded ? "unload" : "load" }),
      });
      await load();
    } finally {
      setBusy(null);
    }
  }

  async function patch(field: "temperature" | "topP" | "maxTokens", value: number) {
    if (!selected) return;
    await api("/api/models/load", {
      method: "PATCH",
      body: JSON.stringify({ id: selected, [field]: value }),
    });
    await load();
  }

  async function setRoute(task: string, modelId: string) {
    await api("/api/models/routing", {
      method: "PUT",
      body: JSON.stringify({ task, modelId: modelId || null }),
    });
    await load();
  }

  const active = models.find((m) => m.id === selected) ?? null;
  const t = status?.telemetry;

  const rail = (
    <>
      <div className="border-b border-seam px-3 py-2">
        <Silk tone="ink">Adapters</Silk>
      </div>
      <ul className="border-b border-seam">
        {providers.map((p) => (
          <li key={p.id} className="border-b border-seam/60 px-3 py-2 last:border-0">
            <div className="flex items-center gap-2">
              <Led
                state={p.status === "running" ? "on" : p.status === "idle" ? "amber" : "off"}
                pulse={p.status === "running"}
              />
              <span className="text-[12px] text-ink">{p.name}</span>
            </div>
            <div className="mt-0.5 truncate font-mono text-[9.5px] text-ink4">
              {p.adapter} · {p.endpoint} · {p.version}
            </div>
            <div className="mt-0.5 font-mono text-[9.5px] text-ink4">
              {p.status} · {p.latencyMs}ms
            </div>
          </li>
        ))}
      </ul>

      <div className="px-3 py-2">
        <Silk>VRAM BUDGET</Silk>
        <div className="mt-2">
          <Bar
            label="использовано"
            value={totals.vramUsed}
            max={6144}
            display={fmtBytes(totals.vramUsed)}
          />
        </div>
        <div className="mt-3">
          <Bar
            label="загружено моделей"
            value={totals.loaded}
            max={models.length || 1}
            display={`${totals.loaded} / ${models.length}`}
            tone="ok"
          />
        </div>
      </div>

      <div className="mt-auto border-t border-seam px-3 py-2">
        <p className="text-[11px] leading-[1.5] text-ink3">
          Неиспользуемые модели выгружаются из памяти. Приоритет — пользовательский запрос.
        </p>
      </div>
    </>
  );

  return (
    <WorkArea rail={rail}>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {/* header band */}
        <div className="relative h-[124px] shrink-0 overflow-hidden border-b border-seam">
          <img
            src="/images/heatsink.jpg"
            alt=""
            className="absolute inset-0 h-full w-full object-cover object-center opacity-45"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-chassis via-chassis/85 to-chassis/20" />
          <div className="relative flex h-full flex-col justify-center gap-1 px-5">
            <Silk tone="amber">MODEL MANAGER</Silk>
            <h2 className="font-display text-[20px] font-semibold leading-none text-ink">
              Управление локальными моделями
            </h2>
            <div className="mt-1.5 flex flex-wrap items-center gap-2">
              <Chip tone="ok">{totals.loaded} ЗАГРУЖЕНО</Chip>
              <Chip>VRAM {fmtBytes(totals.vramUsed)} / 6 GB</Chip>
              <Chip>RAM {fmtBytes(totals.ramUsed)}</Chip>
              <Chip tone="amber">{t ? t.tokPerSec.toFixed(1) : "0.0"} TOK/S</Chip>
            </div>
          </div>
        </div>

        <div className="grid gap-px bg-seam lg:grid-cols-[1fr_320px]">
          {/* model table */}
          <div className="bg-chassis p-4">
            <Panel
              title="Installed models"
              right={<span className="font-mono text-[10px] text-ink4">{models.length} шт.</span>}
            >
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-[12.5px]">
                  <thead>
                    <tr>
                      <Th>Модель</Th>
                      <Th>Квант</Th>
                      <Th>Параметры</Th>
                      <Th>Контекст</Th>
                      <Th>VRAM</Th>
                      <Th>Состояние</Th>
                      <Th className="text-right">Действие</Th>
                    </tr>
                  </thead>
                  <tbody>
                    {models.map((m) => (
                      <tr
                        key={m.id}
                        onClick={() => setSelected(m.id)}
                        className={`t cursor-pointer border-b border-seam/60 last:border-0 ${
                          selected === m.id ? "bg-[#15191c]" : "hover:bg-[#121517]"
                        }`}
                      >
                        <td className="px-3 py-2">
                          <div className="flex items-center gap-2">
                            <Led
                              state={m.status === "ready" ? "on" : m.status === "loading" ? "amber" : "off"}
                              pulse={m.status === "loading"}
                            />
                            <span className="font-mono text-[11.5px] text-ink">{m.name}</span>
                          </div>
                          <div className="ml-4 text-[10.5px] text-ink4">
                            {m.family} · {m.capabilities.join(" · ")}
                          </div>
                        </td>
                        <td className="px-3 py-2 font-mono text-[11px] text-ink2">
                          {m.quantization}
                        </td>
                        <td className="px-3 py-2 font-mono text-[11px] text-ink2">{m.params}</td>
                        <td className="px-3 py-2 font-mono text-[11px] text-ink2">
                          {m.contextWindow.toLocaleString("ru")}
                        </td>
                        <td className="px-3 py-2 font-mono text-[11px] text-ink2">
                          {fmtBytes(m.vramMb)}
                        </td>
                        <td className="px-3 py-2">
                          <Chip
                            tone={
                              m.status === "ready" ? "ok" : m.status === "loading" ? "amber" : "dim"
                            }
                          >
                            {m.status}
                          </Chip>
                        </td>
                        <td className="px-3 py-2 text-right">
                          <Btn
                            onClick={() => void toggle(m)}
                            disabled={busy === m.id}
                            variant={m.loaded ? "ghost" : "solid"}
                          >
                            {busy === m.id ? (
                              <RotateCw size={11} className="animate-spin" />
                            ) : m.loaded ? (
                              <ArrowUpFromLine size={11} />
                            ) : (
                              <ArrowDownToLine size={11} />
                            )}
                            {m.loaded ? "UNLOAD" : "LOAD"}
                          </Btn>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Panel>

            {/* routing */}
            <Panel
              title="Model Router · маршрутизация задач"
              className="mt-4"
              right={<span className="font-mono text-[10px] text-ink4">7 путей</span>}
            >
              <table className="w-full border-collapse text-[12.5px]">
                <thead>
                  <tr>
                    <Th>Задача</Th>
                    <Th>Модель</Th>
                  </tr>
                </thead>
                <tbody>
                  {routing.map((r) => (
                    <tr key={r.task} className="border-b border-seam/60 last:border-0">
                      <td className="px-3 py-1.5">
                        <span className="text-ink">{r.label}</span>
                        <span className="ml-2 font-mono text-[10px] text-ink4">{r.task}</span>
                      </td>
                      <td className="px-3 py-1.5">
                        <select
                          value={r.modelId ?? ""}
                          onChange={(e) => void setRoute(r.task, e.target.value)}
                          className="t h-7 w-full max-w-[320px] border border-seam bg-[#0e1113] px-2 font-mono text-[11px] text-ink outline-none hover:border-seam-2 focus:border-amberdk"
                        >
                          <option value="">— не назначено —</option>
                          {models.map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.name}
                            </option>
                          ))}
                        </select>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Panel>
          </div>

          {/* params */}
          <div className="bg-chassis p-4">
            <Panel title="Generation params">
              <div className="space-y-4 p-3">
                {!active ? (
                  <p className="text-[12px] text-ink3">Выберите модель в списке.</p>
                ) : (
                  <>
                    <div className="font-mono text-[11px] text-amber">{active.name}</div>

                    <Slider
                      label="temperature"
                      value={active.temperature}
                      min={0}
                      max={2}
                      step={0.05}
                      onChange={(v) => void patch("temperature", v)}
                    />
                    <Slider
                      label="top_p"
                      value={active.topP}
                      min={0}
                      max={1}
                      step={0.01}
                      onChange={(v) => void patch("topP", v)}
                    />
                    <Slider
                      label="max_tokens"
                      value={active.maxTokens}
                      min={128}
                      max={4096}
                      step={64}
                      onChange={(v) => void patch("maxTokens", v)}
                    />

                    <div className="border-t border-seam pt-3">
                      <Silk>Память модели</Silk>
                      <div className="mt-2 space-y-2.5">
                        <Bar label="VRAM" value={active.vramMb} max={6144} display={fmtBytes(active.vramMb)} />
                        <Bar
                          label="RAM (если выгружена в CPU)"
                          value={active.ramMb}
                          max={8192}
                          display={fmtBytes(active.ramMb)}
                          tone="ink"
                        />
                      </div>
                    </div>

                    <div className="border-t border-seam pt-3">
                      <Silk>Совместимость</Silk>
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {active.capabilities.map((c) => (
                          <Chip key={c}>{c}</Chip>
                        ))}
                        {active.sizeMb > 5000 ? (
                          <Chip tone="err">ТРЕБУЕТ CPU OFFLOAD</Chip>
                        ) : (
                          <Chip tone="ok">ВМЕЩАЕТСЯ В RTX 3050</Chip>
                        )}
                      </div>
                    </div>
                  </>
                )}
              </div>
            </Panel>

            <Panel title="Live VRAM" className="mt-4">
              <div className="space-y-3 p-3">
                <SegBar value={t?.vramUsedMb ?? 0} max={6144} segments={30} />
                <div className="flex justify-between font-mono text-[10px] text-ink4">
                  <span>0</span>
                  <span className="text-ink2">
                    {((t?.vramUsedMb ?? 0) / 1024).toFixed(2)} / 6.00 GB
                  </span>
                  <span>6 GB</span>
                </div>
              </div>
            </Panel>
          </div>
        </div>
      </div>
    </WorkArea>
  );
}

function Th({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return (
    <th className={`silk border-b border-seam px-3 py-1.5 text-left font-medium ${className}`}>
      {children}
    </th>
  );
}

function Slider({
  label,
  value,
  min,
  max,
  step,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (v: number) => void;
}) {
  return (
    <label className="block">
      <div className="mb-1 flex items-baseline justify-between">
        <Silk>{label}</Silk>
        <span className="font-mono text-[11px] tabular-nums text-amber">{value}</span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="h-1 w-full cursor-pointer appearance-none rounded-none bg-[#22262a] accent-[#f0a93b]"
      />
    </label>
  );
}
