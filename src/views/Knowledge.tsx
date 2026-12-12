"use client";

import { useCallback, useEffect, useState } from "react";
import { Check, FileUp, RefreshCw, Search, Trash2, X } from "lucide-react";
import { WorkArea, useStatus } from "@/components/Shell";
import { Btn, Chip, Led, Panel, Silk } from "@/components/ui";
import { api, timeAgo } from "@/lib/api";

interface Doc {
  id: string;
  filename: string;
  title: string;
  ext: string;
  bytes: number;
  chunks: number;
  indexed: number;
  status: string;
  tags: string[];
  importedAt: string;
}
interface Hit {
  id: string;
  doc: string;
  filename: string;
  ordinal: number;
  text: string;
  tokens: number;
  score: number;
}
interface Claim {
  id: string;
  subject: string;
  predicate: string;
  object: string;
  evidence: string;
  confidence: number;
  status: "candidate" | "verified" | "rejected";
  documentId: string;
  documentTitle: string;
  chunkId: string;
  ordinal: number;
}

export function KnowledgeView() {
  const [docs, setDocs] = useState<Doc[]>([]);
  const [totals, setTotals] = useState({ documents: 0, chunks: 0 });
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<Hit[] | null>(null);
  const [claims, setClaims] = useState<Claim[]>([]);
  const [reviewing, setReviewing] = useState<string | null>(null);
  const [mode, setMode] = useState("browse");
  const [importing, setImporting] = useState(false);
  const [fileName, setFileName] = useState("");
  const [body, setBody] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const { status } = useStatus(5000);

  const load = useCallback(async () => {
    const [data, graph] = await Promise.all([
      api<{ documents: Doc[]; totals: { documents: number; chunks: number } }>("/api/knowledge"),
      api<{ claims: Claim[] }>("/api/knowledge/claims"),
    ]);
    setDocs(data.documents);
    setTotals(data.totals);
    setClaims(graph.claims);
  }, []);

  useEffect(() => {
    void load();
    void search("");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function search(q?: string) {
    const term = q ?? query;
    const data = await api<{ results: Hit[]; mode: string }>(
      `/api/knowledge/search?limit=12&q=${encodeURIComponent(term)}`,
    );
    setHits(data.results);
    setMode(data.mode);
  }

  async function doImport() {
    if (!body.trim()) return;
    setImporting(true);
    try {
      const name = fileName.trim() || "заметка.md";
      await api("/api/knowledge", {
        method: "POST",
        body: JSON.stringify({ filename: name, content: body }),
      });
      setNotice(`«${name}» импортирован и проиндексирован`);
      setFileName("");
      setBody("");
      await load();
      await search();
      setTimeout(() => setNotice(null), 4000);
    } finally {
      setImporting(false);
    }
  }

  async function removeDoc(id: string) {
    await api(`/api/knowledge/${id}`, { method: "DELETE" });
    await load();
    await search();
  }

  async function reviewClaim(id: string, nextStatus: "verified" | "rejected") {
    setReviewing(id);
    try {
      await api(`/api/knowledge/claims/${id}`, {
        method: "PATCH",
        body: JSON.stringify({ status: nextStatus }),
      });
      await load();
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Не удалось обновить утверждение");
    } finally {
      setReviewing(null);
    }
  }

  const rail = (
    <>
      <div className="border-b border-seam px-3 py-2">
        <Silk tone="ink">Documents</Silk>
        <div className="mt-0.5 font-mono text-[10px] text-ink4">
          {totals.documents} док. · {totals.chunks} фрагментов
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {docs.map((d) => (
          <div key={d.id} className="group border-b border-seam/60 px-3 py-2">
            <div className="flex items-start gap-2">
              <Led
                state={d.status === "indexed" ? "on" : d.status === "processing" ? "amber" : "err"}
                pulse={d.status === "processing"}
              />
              <div className="min-w-0 flex-1">
                <div className="truncate text-[12px] text-ink">{d.title}</div>
                <div className="truncate font-mono text-[9.5px] text-ink4">
                  {d.filename} · {d.ext.toUpperCase()}
                </div>
                <div className="mt-0.5 flex items-center gap-1.5 font-mono text-[9.5px] text-ink4">
                  <span>{d.indexed}/{d.chunks} indexed</span>
                  <span>· {timeAgo(d.importedAt)}</span>
                </div>
              </div>
              <button
                title="Удалить документ и переиндексировать"
                onClick={() => void removeDoc(d.id)}
                className="t hidden h-5 w-5 place-items-center border border-seam bg-[#15181b] text-ink3 hover:border-err hover:text-err group-hover:grid"
              >
                <Trash2 size={11} />
              </button>
            </div>
          </div>
        ))}
        {docs.length === 0 && (
          <div className="px-3 py-6 text-center text-[11px] text-ink4">База пуста</div>
        )}
      </div>

      <div className="border-t border-seam px-3 py-2">
        <Silk>Embedding adapter</Silk>
        <div className="mt-1 font-mono text-[10px] text-ink2">
          nomic-embed-text · 128 dims
        </div>
        <div className="font-mono text-[9.5px] text-ink4">cosine + keyword · hybrid</div>
      </div>
    </>
  );

  return (
    <WorkArea rail={rail}>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {/* band */}
        <div className="relative h-[118px] overflow-hidden border-b border-seam">
          <img
            src="/images/knowledge.jpg"
            alt=""
            className="absolute inset-0 h-full w-full object-cover object-right opacity-40"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-chassis via-chassis/85 to-transparent" />
          <div className="relative flex h-full flex-col justify-center gap-1 px-5">
            <Silk tone="amber">KNOWLEDGE BASE · RAG</Silk>
            <h2 className="font-display text-[20px] font-semibold leading-none text-ink">
              Локальные документы и семантический поиск
            </h2>
            <div className="mt-1.5 flex gap-2">
              <Chip tone="ok">{totals.documents} ИСТОЧНИКОВ</Chip>
              <Chip>{totals.chunks} ФРАГМЕНТОВ</Chip>
              <Chip>OFFLINE</Chip>
            </div>
          </div>
        </div>

        <div className="grid gap-px bg-seam xl:grid-cols-[1fr_360px]">
          {/* search + results */}
          <div className="bg-chassis p-4">
            <Panel
              title="Semantic + keyword search"
              right={<span className="font-mono text-[10px] text-ink4">{mode}</span>}
            >
              <div className="flex items-center gap-2 border-b border-seam p-3">
                <Search size={13} className="text-ink4" />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && void search()}
                  placeholder="Найти в базе знаний…"
                  className="flex-1 bg-transparent text-[13.5px] text-ink outline-none placeholder:text-ink4"
                />
                <Btn variant="solid" onClick={() => void search()}>
                  SEARCH
                </Btn>
              </div>

              <ul>
                {(hits ?? []).length === 0 ? (
                  <li className="p-8 text-center text-[12px] text-ink4">
                    Совпадений нет. Импортируйте документ справа — он будет разбит на
                    фрагменты и проиндексирован.
                  </li>
                ) : (
                  (hits ?? []).map((h) => (
                    <li key={h.id} className="border-b border-seam/60 px-3 py-2.5 last:border-0">
                      <div className="flex items-center gap-2">
                        <Chip tone="amber">{h.score.toFixed(3)}</Chip>
                        <span className="text-[12px] text-ink">{h.doc}</span>
                        <span className="font-mono text-[9.5px] text-ink4">
                          {h.filename} · фрагмент {h.ordinal} · {h.tokens} tok
                        </span>
                      </div>
                      <p className="mt-1 border-l-2 border-seam pl-2.5 text-[13px] leading-[1.55] text-ink2">
                        {h.text}
                      </p>
                    </li>
                  ))
                )}
              </ul>
            </Panel>

            <Panel title="Индекс" className="mt-4">
              <div className="grid grid-cols-2 gap-px bg-seam sm:grid-cols-4">
                {[
                  ["документов", totals.documents],
                  ["фрагментов", totals.chunks],
                  ["измерений", 128],
                  ["порог совпадения", 0.08],
                ].map(([label, value]) => (
                  <div key={String(label)} className="bg-face px-3 py-2.5">
                    <Silk>{label}</Silk>
                    <div className="mt-1 font-mono text-[15px] tabular-nums text-ink">
                      {String(value)}
                    </div>
                  </div>
                ))}
              </div>
            </Panel>

            <Panel
              title="Knowledge graph · claims"
              className="mt-4"
              right={<span className="font-mono text-[10px] text-ink4">{claims.length} утверждений</span>}
            >
              {claims.length === 0 ? (
                <div className="p-4 text-[11px] leading-relaxed text-ink4">
                  Граф пока пуст. Кандидаты фактов будут привязаны к точным выдержкам источников;
                  автоматическое извлечение ещё не подключено.
                </div>
              ) : (
                <ul className="divide-y divide-seam/60">
                  {claims.map((claim) => (
                    <li key={claim.id} className="space-y-2 p-3">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Chip tone={claim.status === "verified" ? "ok" : claim.status === "rejected" ? "err" : "amber"}>
                          {claim.status.toUpperCase()}
                        </Chip>
                        <span className="font-mono text-[9.5px] text-ink4">
                          {claim.documentTitle} · фрагмент {claim.ordinal} · {(claim.confidence * 100).toFixed(0)}%
                        </span>
                      </div>
                      <div className="text-[12px] leading-relaxed text-ink">
                        <strong>{claim.subject}</strong> <span className="text-amber">{claim.predicate}</span> <strong>{claim.object}</strong>
                      </div>
                      <blockquote className="border-l-2 border-seam pl-2.5 text-[11px] leading-relaxed text-ink3">
                        {claim.evidence}
                      </blockquote>
                      {claim.status === "candidate" && (
                        <div className="flex gap-1.5">
                          <Btn disabled={reviewing === claim.id} onClick={() => void reviewClaim(claim.id, "verified")}>
                            <Check size={11} /> Проверить
                          </Btn>
                          <Btn disabled={reviewing === claim.id} onClick={() => void reviewClaim(claim.id, "rejected")}>
                            <X size={11} /> Отклонить
                          </Btn>
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
          </div>

          {/* import */}
          <div className="bg-chassis p-4">
            <Panel title="Import document">
              <div className="space-y-2.5 p-3">
                <div>
                  <Silk>filename</Silk>
                  <input
                    value={fileName}
                    onChange={(e) => setFileName(e.target.value)}
                    placeholder="notes.md · report.pdf · data.json"
                    className="inset mt-1 h-8 w-full border border-seam px-2 font-mono text-[12px] text-ink outline-none placeholder:text-ink4 focus:border-amberdk/60"
                  />
                </div>
                <div>
                  <Silk>содержимое</Silk>
                  <textarea
                    value={body}
                    onChange={(e) => setBody(e.target.value)}
                    rows={12}
                    placeholder="Вставьте текст документа. Будет разбит на фрагменты ≤700 символов, каждый получит embedding и попадёт в индекс."
                    className="inset mt-1 w-full resize-y border border-seam p-2 text-[12.5px] leading-[1.55] text-ink outline-none placeholder:text-ink4 focus:border-amberdk/60"
                  />
                </div>
                <div className="flex items-center gap-2">
                  <Btn variant="solid" onClick={() => void doImport()} disabled={importing || !body.trim()}>
                    {importing ? <RefreshCw size={11} className="animate-spin" /> : <FileUp size={11} />}
                    {importing ? "ИНДЕКСАЦИЯ…" : "IMPORT + INDEX"}
                  </Btn>
                  <span className="font-mono text-[9.5px] text-ink4">{body.length} симв.</span>
                </div>
                {notice && (
                  <div className="border border-ok/40 bg-ok/8 px-2 py-1.5 text-[11.5px] text-ok">
                    {notice}
                  </div>
                )}
                <p className="border-t border-seam pt-2.5 text-[10.5px] leading-[1.5] text-ink4">
                  Поддерживаются TXT, Markdown, PDF, DOCX, HTML, JSON, CSV и исходный код.
                  Извлечение текста выполняется локально.
                </p>
              </div>
            </Panel>

            <Panel title="Источники в ответах" className="mt-4">
              <div className="p-3">
                <p className="text-[12px] leading-[1.6] text-ink2">
                  RAG всегда показывает документ, номер фрагмента и скор. База знаний
                  хранится отдельно от личной памяти и не смешивается с ней.
                </p>
                <div className="mt-2.5 flex items-center gap-2 font-mono text-[10px] text-ink4">
                  <Led state="on" /> статус индекса: {status ? "OK" : "…"}
                </div>
              </div>
            </Panel>
          </div>
        </div>
      </div>
    </WorkArea>
  );
}
