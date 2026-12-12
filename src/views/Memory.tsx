"use client";

import { useCallback, useEffect, useState } from "react";
import { Pin, Search, Trash2, X } from "lucide-react";
import { WorkArea } from "@/components/Shell";
import { Btn, Chip, Led, Panel, SegBar, Silk } from "@/components/ui";
import { api } from "@/lib/api";

interface MemRec {
  id: string;
  type: string;
  content: string;
  confidence: number;
  importance: number;
  tags: string[];
  pinned: boolean;
  accessCount: number;
  createdAt: string;
  lastAccessedAt: string | null;
}
interface Policy {
  type: string;
  enabled: boolean;
  horizonDays: number;
}

const TYPES: Array<{ id: string; label: string; hint: string }> = [
  { id: "episodic", label: "Episodic", hint: "события, действия, решения" },
  { id: "semantic", label: "Semantic", hint: "факты, понятия, связи" },
  { id: "procedural", label: "Procedural", hint: "алгоритмы и процедуры" },
  { id: "profile", label: "User Profile", hint: "предпочтения и контекст" },
];

export function MemoryView() {
  const [records, setRecords] = useState<MemRec[]>([]);
  const [policy, setPolicy] = useState<Policy[]>([]);
  const [byType, setByType] = useState<Record<string, number>>({});
  const [filter, setFilter] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<(MemRec & { score?: number })[] | null>(null);
  const [selected, setSelected] = useState<MemRec | null>(null);
  const [draft, setDraft] = useState("");

  const load = useCallback(async () => {
    const data = await api<{
      records: MemRec[];
      byType: Record<string, number>;
      policy: Policy[];
      total: number;
    }>(`/api/memory${filter ? `?type=${filter}` : ""}`);
    setRecords(data.records);
    setByType(data.byType);
    setPolicy(data.policy);
  }, [filter]);

  useEffect(() => {
    void load();
  }, [load]);

  async function search() {
    const data = await api<{ results: (MemRec & { score?: number })[] }>(
      "/api/memory/search",
      { method: "POST", body: JSON.stringify({ query, limit: 40 }) },
    );
    setResults(data.results);
  }

  async function patch(id: string, body: Record<string, unknown>) {
    await api(`/api/memory/${id}`, { method: "PATCH", body: JSON.stringify(body) });
    await load();
    if (selected?.id === id) {
      const next = records.find((r) => r.id === id);
      if (next) setSelected({ ...next, ...(body as Partial<MemRec>) });
    }
  }

  async function remove(id: string) {
    await api(`/api/memory/${id}`, { method: "DELETE" });
    setSelected(null);
    await load();
  }

  async function togglePolicy(type: string, enabled: boolean) {
    await api("/api/memory", {
      method: "PATCH",
      body: JSON.stringify({ type, enabled, horizonDays: 90 }),
    });
    await load();
  }

  const list = (results ?? records) as (MemRec & { score?: number })[];

  const rail = (
    <>
      <div className="border-b border-seam px-3 py-2">
        <Silk tone="ink">Memory types</Silk>
      </div>
      <div className="border-b border-seam">
        <button
          onClick={() => {
            setFilter(null);
            setResults(null);
          }}
          className={`t flex w-full items-center justify-between border-l-2 px-3 py-2 text-left ${
            filter === null ? "border-amber bg-[#15191c]" : "border-transparent hover:bg-[#121517]"
          }`}
        >
          <span className="text-[12.5px] text-ink">Все записи</span>
          <span className="font-mono text-[10px] text-ink4">
            {Object.values(byType).reduce((a, b) => a + b, 0)}
          </span>
        </button>
        {TYPES.map((t) => (
          <button
            key={t.id}
            onClick={() => {
              setFilter(t.id);
              setResults(null);
            }}
            className={`t flex w-full flex-col items-start gap-0.5 border-l-2 px-3 py-2 text-left ${
              filter === t.id
                ? "border-amber bg-[#15191c]"
                : "border-transparent hover:bg-[#121517]"
            }`}
          >
            <span className="flex w-full items-center justify-between">
              <span className="text-[12.5px] text-ink">{t.label}</span>
              <span className="font-mono text-[10px] text-ink4">{byType[t.id] ?? 0}</span>
            </span>
            <span className="text-[10.5px] text-ink4">{t.hint}</span>
          </button>
        ))}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-3 py-2.5">
        <Silk>Retention policy</Silk>
        <ul className="mt-2 space-y-2">
          {TYPES.map((t) => {
            const p = policy.find((x) => x.type === t.id);
            const enabled = p?.enabled ?? true;
            return (
              <li key={t.id} className="flex items-center justify-between gap-2">
                <span className="text-[11.5px] text-ink2">{t.label}</span>
                <button
                  onClick={() => void togglePolicy(t.id, !enabled)}
                  title="Запретить сохранение этого типа"
                  className={`t h-[18px] w-8 border ${
                    enabled ? "border-ok/60 bg-ok/20" : "border-seam bg-[#14171a]"
                  }`}
                >
                  <span
                    className={`t block h-[14px] w-[14px] ${
                      enabled ? "ml-[14px] bg-ok" : "ml-[1px] bg-ink4"
                    }`}
                  />
                </button>
              </li>
            );
          })}
        </ul>
        <p className="mt-3 text-[10.5px] leading-[1.5] text-ink4">
          Выключенный тип не сохраняется Memory Worker после диалогов. Записи с низкой
          полезностью устаревают через 90 дней.
        </p>
      </div>
    </>
  );

  return (
    <WorkArea rail={rail}>
      <div className="flex h-9 shrink-0 items-center gap-2 border-b border-seam bg-panel/70 px-4">
        <Silk tone="amber">MEMORY SYSTEM</Silk>
        <span className="font-mono text-[10px] text-ink4">
          {records.length} записей · {Object.values(byType).reduce((a, b) => a + b, 0)} всего
        </span>
        <div className="ml-auto flex items-center gap-2">
          <div className="inset flex h-7 items-center gap-1.5 border border-seam px-2 focus-within:border-amberdk/60">
            <Search size={12} className="text-ink4" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && void search()}
              placeholder="Гибридный поиск по памяти…"
              className="w-[200px] bg-transparent text-[12px] text-ink outline-none placeholder:text-ink4"
            />
          </div>
          <Btn onClick={() => void search()} variant="solid">
            SEARCH
          </Btn>
          {results && (
            <Btn onClick={() => setResults(null)}>
              <X size={11} /> СБРОС
            </Btn>
          )}
        </div>
      </div>

      <div className="flex min-h-0 flex-1">
        <div className="min-h-0 flex-1 overflow-y-auto p-4">
          <Panel
            title={results ? `Результаты поиска · ${results.length}` : "Долговременная память"}
            right={<span className="font-mono text-[10px] text-ink4">hybrid · 0.65 vec + 0.35 lex</span>}
          >
            {list.length === 0 ? (
              <div className="p-8 text-center text-[12px] text-ink4">
                Записей нет. Memory Worker извлечёт факты после завершения диалога.
              </div>
            ) : (
              <ul>
                {list.map((r) => (
                  <li
                    key={r.id}
                    onClick={() => {
                      setSelected(r);
                      setDraft(r.content);
                    }}
                    className={`t cursor-pointer border-b border-seam/60 px-3 py-2.5 last:border-0 ${
                      selected?.id === r.id ? "bg-[#15191c]" : "hover:bg-[#121517]"
                    }`}
                  >
                    <div className="flex items-start gap-2.5">
                      <span className="mt-1">
                        <Led
                          state={r.pinned ? "amber" : "on"}
                          pulse={r.confidence > 0.9}
                        />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Chip tone={r.pinned ? "amber" : "dim"}>{r.type}</Chip>
                          {r.tags.map((t) => (
                            <span key={t} className="font-mono text-[9.5px] text-ink4">
                              #{t}
                            </span>
                          ))}
                          {typeof r.score === "number" && r.score > 0 && (
                            <span className="font-mono text-[9.5px] text-amber">
                              score {r.score.toFixed(3)}
                            </span>
                          )}
                        </div>
                        <p className="mt-1 text-[13px] leading-[1.5] text-ink">{r.content}</p>
                        <div className="mt-1.5 flex items-center gap-3">
                          <Meter label="conf" value={r.confidence} />
                          <Meter label="imp" value={r.importance} />
                          <span className="font-mono text-[9.5px] text-ink4">
                            обращений {r.accessCount}
                          </span>
                        </div>
                      </div>
                      <div className="flex gap-1 opacity-0 transition-opacity group-hover:opacity-100">
                        <IconBtn
                          label={r.pinned ? "Открепить" : "Закрепить"}
                          onClick={() => void patch(r.id, { pinned: !r.pinned })}
                        >
                          <Pin size={11} />
                        </IconBtn>
                        <IconBtn label="Удалить" onClick={() => void remove(r.id)}>
                          <Trash2 size={11} />
                        </IconBtn>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>

        {/* detail */}
        <aside className="hidden w-[300px] shrink-0 overflow-y-auto border-l border-seam bg-panel/70 xl:block">
          {!selected ? (
            <div className="p-4">
              <Silk>Запись</Silk>
              <p className="mt-2 text-[12px] leading-[1.6] text-ink3">
                Выберите запись слева, чтобы отредактировать её, закрепить или удалить.
              </p>
            </div>
          ) : (
            <div className="p-4">
              <div className="flex items-center justify-between">
                <Silk tone="amber">RECORD</Silk>
                <Chip>{selected.type}</Chip>
              </div>

              <textarea
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                rows={7}
                className="inset mt-2 w-full resize-y border border-seam p-2 text-[13px] leading-[1.55] text-ink outline-none focus:border-amberdk/60"
              />

              <div className="mt-2 flex gap-1.5">
                <Btn
                  variant="solid"
                  onClick={() => void patch(selected.id, { content: draft })}
                  disabled={!draft.trim() || draft === selected.content}
                >
                  SAVE
                </Btn>
                <Btn onClick={() => setDraft(selected.content)}>RESET</Btn>
                <Btn variant="danger" onClick={() => void remove(selected.id)}>
                  <Trash2 size={11} />
                </Btn>
              </div>

              <div className="mt-4 space-y-2 border-t border-seam pt-3">
                <Row k="confidence" v={selected.confidence.toFixed(3)} />
                <Row k="importance" v={selected.importance.toFixed(3)} />
                <Row k="accesses" v={String(selected.accessCount)} />
                <Row k="created" v={new Date(selected.createdAt).toLocaleDateString("ru")} />
                <Row
                  k="last accessed"
                  v={
                    selected.lastAccessedAt
                      ? new Date(selected.lastAccessedAt).toLocaleString("ru")
                      : "—"
                  }
                />
                <Row k="pinned" v={selected.pinned ? "yes" : "no"} />
              </div>

              <div className="mt-4 border-t border-seam pt-3">
                <Silk>Tags</Silk>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {selected.tags.length ? (
                    selected.tags.map((t) => <Chip key={t}>{t}</Chip>)
                  ) : (
                    <span className="text-[11px] text-ink4">нет тегов</span>
                  )}
                </div>
              </div>
            </div>
          )}
        </aside>
      </div>
    </WorkArea>
  );
}

function Meter({ label, value }: { label: string; value: number }) {
  return (
    <span className="flex items-center gap-1.5">
      <span className="silk text-ink3">{label}</span>
      <span className="w-[54px]">
        <SegBar value={value * 100} max={100} segments={10} tone={value > 0.8 ? "ok" : "amber"} />
      </span>
      <span className="font-mono text-[9.5px] tabular-nums text-ink3">{value.toFixed(2)}</span>
    </span>
  );
}

function IconBtn({
  children,
  onClick,
  label,
}: {
  children: React.ReactNode;
  onClick: () => void;
  label: string;
}) {
  return (
    <button
      title={label}
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      className="t grid h-6 w-6 place-items-center border border-seam bg-[#15181b] text-ink3 hover:border-amberdk hover:text-amber"
    >
      {children}
    </button>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex items-baseline justify-between gap-2">
      <span className="silk text-ink3">{k}</span>
      <span className="font-mono text-[11px] tabular-nums text-ink2">{v}</span>
    </div>
  );
}
