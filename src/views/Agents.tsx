"use client";

import { useEffect, useState } from "react";
import { Play, RefreshCw, ScrollText, ShieldAlert } from "lucide-react";
import { WorkArea } from "@/components/Shell";
import { Btn, Chip, Led, Panel, Silk } from "@/components/ui";
import { api, timeAgo } from "@/lib/api";

interface Agent {
  id: string;
  name: string;
  slug: string;
  description: string;
  systemPrompt: string;
  tools: string[];
  permissions: string[];
  modelId: string | null;
  modelName: string | null;
  status: string;
  runs: number;
}
interface Run {
  id: string;
  agentId: string;
  task: string;
  status: string;
  steps: string[];
  tokens: number;
  startedAt: string;
  finishedAt: string | null;
}
interface Tool {
  id: string;
  name: string;
  description: string;
  permission: string;
  enabled: boolean;
  calls: number;
}

export function AgentsView() {
  const [agents, setAgents] = useState<Agent[]>([]);
  const [runs, setRuns] = useState<Run[]>([]);
  const [tools, setTools] = useState<Tool[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [task, setTask] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ steps: string[]; denied: string[]; tokens: number } | null>(null);

  async function load() {
    const data = await api<{ agents: Agent[]; runs: Run[]; tools: Tool[] }>("/api/agents");
    setAgents(data.agents);
    setRuns(data.runs);
    setTools(data.tools);
    if (!selected && data.agents.length) setSelected(data.agents[0].id);
  }

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const agent = agents.find((a) => a.id === selected) ?? null;

  async function execute() {
    if (!agent || !task.trim()) return;
    setBusy(true);
    setResult(null);
    try {
      const res = await api<{ run: Run; denied: string[] }>(`/api/agents/${agent.id}/execute`, {
        method: "POST",
        body: JSON.stringify({ task }),
      });
      setResult({ steps: res.run.steps, denied: res.denied, tokens: res.run.tokens });
      setTask("");
      await load();
    } finally {
      setBusy(false);
    }
  }

  async function toggleTool(id: string, enabled: boolean) {
    await api("/api/tools", { method: "PATCH", body: JSON.stringify({ id, enabled }) });
    await load();
  }

  const agentRuns = runs.filter((r) => r.agentId === selected);

  const rail = (
    <>
      <div className="border-b border-seam px-3 py-2">
        <Silk tone="ink">Agent registry</Silk>
        <div className="mt-0.5 font-mono text-[10px] text-ink4">{agents.length} агентов</div>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {agents.map((a) => {
          const active = a.id === selected;
          return (
            <button
              key={a.id}
              onClick={() => {
                setSelected(a.id);
                setResult(null);
              }}
              className={`t block w-full border-l-2 px-3 py-2 text-left ${
                active ? "border-amber bg-[#15191c]" : "border-transparent hover:bg-[#121517]"
              }`}
            >
              <span className="flex items-center gap-2">
                <Led
                  state={a.status === "running" ? "amber" : a.status === "busy" ? "on" : "off"}
                  pulse={a.status === "running"}
                />
                <span className="text-[12.5px] text-ink">{a.name}</span>
              </span>
              <span className="mt-0.5 block truncate text-[10.5px] text-ink4">{a.description}</span>
              <span className="mt-0.5 block font-mono text-[9.5px] text-ink4">
                {a.slug} · {a.runs} runs · {a.status}
              </span>
            </button>
          );
        })}
      </div>

      <div className="border-t border-seam px-3 py-2">
        <Silk>Права</Silk>
        <p className="mt-1 text-[10.5px] leading-[1.5] text-ink4">
          Ни один агент не получает неограниченного доступа к ОС. Сеть — только по явному
          разрешению.
        </p>
      </div>
    </>
  );

  return (
    <WorkArea rail={rail}>
      <div className="flex h-9 shrink-0 items-center gap-2.5 border-b border-seam bg-panel/70 px-4">
        <Silk tone="amber">AGENT SYSTEM</Silk>
        <span className="font-mono text-[10px] text-ink4">
          {agents.filter((a) => a.status !== "idle").length} активных · {runs.length} запусков
        </span>
        <span className="ml-auto flex items-center gap-2">
          <Chip>{tools.length} ИНСТРУМЕНТОВ</Chip>
          <Chip tone="amber">{tools.reduce((s, t) => s + t.calls, 0)} ВЫЗОВОВ</Chip>
        </span>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-4">
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_360px]">
          <div className="space-y-4">
            {agent && (
              <Panel
                title={agent.name}
                right={
                  <span className="flex items-center gap-2">
                    <Chip tone={agent.status === "idle" ? "dim" : "amber"}>{agent.status}</Chip>
                    <span className="font-mono text-[10px] text-ink4">{agent.slug}</span>
                  </span>
                }
              >
                <div className="space-y-3 p-3">
                  <p className="text-[13px] leading-[1.6] text-ink2">{agent.description}</p>

                  <div>
                    <Silk>System instructions</Silk>
                    <pre className="inset mt-1.5 overflow-x-auto border border-seam p-2.5 font-mono text-[11.5px] leading-[1.6] text-ink">
                      {agent.systemPrompt}
                    </pre>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <Silk>Tools</Silk>
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {agent.tools.map((t) => (
                          <Chip key={t} tone="amber">
                            {t}
                          </Chip>
                        ))}
                      </div>
                    </div>
                    <div>
                      <Silk>Permissions</Silk>
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {agent.permissions.map((p) => (
                          <Chip key={p} tone={p.startsWith("network") ? "err" : "ok"}>
                            {p}
                          </Chip>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 border-t border-seam pt-2.5">
                    <Silk>Модель</Silk>
                    <span className="font-mono text-[11.5px] text-amber">
                      {agent.modelName ?? "основная LLM"}
                    </span>
                    <span className="ml-auto font-mono text-[10px] text-ink4">
                      {agent.runs} выполненных задач
                    </span>
                  </div>
                </div>
              </Panel>
            )}

            <Panel
              title="Run history"
              right={<span className="font-mono text-[10px] text-ink4">{agentRuns.length}</span>}
            >
              {agentRuns.length === 0 ? (
                <div className="p-6 text-center text-[12px] text-ink4">Запусков не было</div>
              ) : (
                <ul>
                  {agentRuns.map((r) => (
                    <li key={r.id} className="border-b border-seam/60 px-3 py-2.5 last:border-0">
                      <div className="flex items-center gap-2">
                        <Led state={r.status === "done" ? "on" : r.status === "running" ? "amber" : "err"} pulse={r.status === "running"} />
                        <span className="flex-1 text-[13px] text-ink">{r.task}</span>
                        <span className="font-mono text-[9.5px] text-ink4">{r.tokens} tok</span>
                        <span className="font-mono text-[9.5px] text-ink4">{timeAgo(r.startedAt)}</span>
                      </div>
                      <ol className="mt-1.5 space-y-0.5 border-l border-seam pl-3">
                        {r.steps.map((s, i) => (
                          <li key={i} className="font-mono text-[11px] leading-[1.55] text-ink3">
                            <span className="text-amberdk">{String(i + 1).padStart(2, "0")}</span> {s}
                          </li>
                        ))}
                      </ol>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
          </div>

          {/* execute + tools */}
          <div className="space-y-4">
            <Panel title="Execute task">
              <div className="space-y-2.5 p-3">
                <textarea
                  value={task}
                  onChange={(e) => setTask(e.target.value)}
                  rows={5}
                  placeholder="Опишите задачу для агента…"
                  className="inset w-full resize-y border border-seam p-2 text-[13px] leading-[1.55] text-ink outline-none placeholder:text-ink4 focus:border-amberdk/60"
                />
                <div className="flex items-center gap-2">
                  <Btn variant="solid" onClick={() => void execute()} disabled={busy || !task.trim()}>
                    {busy ? <RefreshCw size={11} className="animate-spin" /> : <Play size={11} />}
                    EXECUTE
                  </Btn>
                  <span className="font-mono text-[9.5px] text-ink4">
                    шаги пишутся в журнал
                  </span>
                </div>

                {result && (
                  <div className="border border-seam bg-[#0d0f11] p-2.5">
                    <div className="flex items-center gap-2">
                      <ScrollText size={11} className="text-ok" />
                      <Silk tone="ink">Результат · {result.tokens} tok</Silk>
                    </div>
                    <ol className="mt-1.5 space-y-0.5">
                      {result.steps.map((s, i) => (
                        <li key={i} className="font-mono text-[11px] leading-[1.55] text-ink2">
                          <span className="text-amberdk">{String(i + 1).padStart(2, "0")}</span> {s}
                        </li>
                      ))}
                    </ol>
                    {result.denied.length > 0 && (
                      <div className="mt-2 flex items-start gap-1.5 border-t border-seam pt-2 text-[11px] text-err">
                        <ShieldAlert size={11} className="mt-0.5" />
                        Отказано по правам: {result.denied.join(", ")}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </Panel>

            <Panel
              title="Tool System"
              right={<span className="font-mono text-[10px] text-ink4">{tools.length}</span>}
            >
              <ul>
                {tools.map((t) => (
                  <li key={t.id} className="flex items-start gap-2.5 border-b border-seam/60 px-3 py-2 last:border-0">
                    <button
                      onClick={() => void toggleTool(t.id, !t.enabled)}
                      title={t.enabled ? "Отключить" : "Включить"}
                      className={`t mt-0.5 h-[16px] w-8 shrink-0 border ${
                        t.enabled ? "border-ok/60 bg-ok/20" : "border-seam bg-[#14171a]"
                      }`}
                    >
                      <span
                        className={`t block h-[12px] w-[12px] ${
                          t.enabled ? "ml-[14px] bg-ok" : "ml-[1px] bg-ink4"
                        }`}
                      />
                    </button>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono text-[11.5px] text-ink">{t.name}</span>
                        <Chip tone={t.permission === "execute" ? "err" : t.permission === "network" ? "err" : "dim"}>
                          {t.permission}
                        </Chip>
                      </div>
                      <div className="text-[11px] text-ink3">{t.description}</div>
                    </div>
                    <span className="font-mono text-[9.5px] tabular-nums text-ink4">{t.calls}</span>
                  </li>
                ))}
              </ul>
            </Panel>
          </div>
        </div>
      </div>
    </WorkArea>
  );
}
