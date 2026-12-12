"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Check,
  Copy,
  CornerDownLeft,
  Brain,
  Pencil,
  Pin,
  Plus,
  RefreshCw,
  Send,
  Square,
  ThumbsDown,
  ThumbsUp,
  Trash2,
  Library,
} from "lucide-react";
import { WorkArea, useStatus } from "@/components/Shell";
import { Markdown } from "@/components/Markdown";
import { Btn, Chip, Led, Silk } from "@/components/ui";
import { api, timeAgo } from "@/lib/api";
import { useCore } from "@/lib/store";

interface Source {
  doc: string;
  chunk: number;
  score: number;
}
interface MemoryRef {
  id: string;
  type: string;
  content: string;
}
interface Msg {
  id: string;
  role: "user" | "assistant";
  content: string;
  modelId?: string | null;
  tokensOut?: number;
  latencyMs?: number;
  status?: string;
  sources?: Source[] | null;
  memoryIds?: string[];
  createdAt: string;
}
interface Conv {
  id: string;
  title: string;
  updatedAt: string;
  messageCount: number;
  pinned?: boolean;
}

const SUGGESTIONS = [
  "Что ты помнишь обо мне?",
  "Как ограничить использование памяти на RTX 3050?",
  "Как система выбирает фрагменты для контекста?",
  "С чего начать fine-tuning на слабом железе?",
];

export function ChatView() {
  const { setGenerating, activeConversation, setActiveConversation } = useCore();
  const { status } = useStatus(4000);

  const [convs, setConvs] = useState<Conv[]>([]);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [title, setTitle] = useState("");
  const [input, setInput] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [streamText, setStreamText] = useState("");
  const [streamMeta, setStreamMeta] = useState<{ sources: Source[]; memory: MemoryRef[] }>({
    sources: [],
    memory: [],
  });
  const [copied, setCopied] = useState<string | null>(null);
  const [editing, setEditing] = useState<{ id: string; text: string } | null>(null);
  const [openPanel, setOpenPanel] = useState<string | null>(null);
  const [memoryById, setMemoryById] = useState<
    Record<string, { type: string; content: string; confidence: number }>
  >({});

  const abortRef = useRef<AbortController | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const taRef = useRef<HTMLTextAreaElement>(null);

  const loadConvs = useCallback(async () => {
    const data = await api<{ conversations: Conv[] }>("/api/chat");
    setConvs(data.conversations);
    return data.conversations;
  }, []);

  const openConv = useCallback(
    async (id: string) => {
      const data = await api<{
        conversation: Conv;
        messages: Msg[];
        memoryById: Record<string, { type: string; content: string; confidence: number }>;
      }>(`/api/chat/${id}`);
      setActiveConversation(id);
      setTitle(data.conversation.title);
      setMsgs(data.messages);
      setMemoryById(data.memoryById ?? {});
      setStreamText("");
      setStreamMeta({ sources: [], memory: [] });
    },
    [setActiveConversation],
  );

  useEffect(() => {
    loadConvs().then((list) => {
      if (list.length && !activeConversation) void openConv(list[0].id);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [msgs, streamText]);

  async function newChat() {
    const data = await api<{ conversation: Conv }>("/api/chat", {
      method: "POST",
      body: JSON.stringify({ title: "Новый диалог" }),
    });
    await loadConvs();
    setActiveConversation(data.conversation.id);
    setTitle(data.conversation.title);
    setMsgs([]);
    setStreamText("");
    setStreamMeta({ sources: [], memory: [] });
    taRef.current?.focus();
  }

  async function removeConv(id: string) {
    await api(`/api/chat/${id}`, { method: "DELETE" });
    const list = await loadConvs();
    if (id === activeConversation) {
      if (list[0]) void openConv(list[0].id);
      else await newChat();
    }
  }

  async function renameConv(id: string) {
    const next = window.prompt("Название диалога", convs.find((c) => c.id === id)?.title ?? "");
    if (!next?.trim()) return;
    await api(`/api/chat/${id}`, { method: "PATCH", body: JSON.stringify({ title: next }) });
    await loadConvs();
    if (id === activeConversation) setTitle(next);
  }

  async function pinConv(id: string, pinned: boolean) {
    await api(`/api/chat/${id}`, { method: "PATCH", body: JSON.stringify({ pinned }) });
    await loadConvs();
  }

  /* ── streaming send ─────────────────────────────────────────────── */
  async function send(text?: string) {
    const content = (text ?? input).trim();
    if (!content || streaming || !activeConversation) return;

    const convId = activeConversation;
    setInput("");
    setStreaming(true);
    setGenerating(true);
    setStreamText("");
    setStreamMeta({ sources: [], memory: [] });
    setMsgs((m) => [
      ...m,
      {
        id: `local-${Date.now()}`,
        role: "user",
        content,
        createdAt: new Date().toISOString(),
      },
    ]);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const res = await fetch(`/api/chat/${convId}/message`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content }),
        signal: controller.signal,
      });
      if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let acc = "";

      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const parts = buffer.split("\n\n");
        buffer = parts.pop() ?? "";
        for (const part of parts) {
          const line = part.trim();
          if (!line.startsWith("data:")) continue;
          const payload = JSON.parse(line.slice(5));
          if (payload.error) throw new Error(payload.error);
          if (payload.delta) {
            acc += payload.delta;
            setStreamText(acc);
          }
          if (payload.done) {
            setStreamMeta({ sources: payload.sources ?? [], memory: payload.memory ?? [] });
          }
        }
      }

      await openConv(convId);
      await loadConvs();
    } catch (err) {
      if ((err as Error).name !== "AbortError") {
        setMsgs((m) => [
          ...m,
          {
            id: `err-${Date.now()}`,
            role: "assistant",
            content: `**Ошибка генерации.** \`${String((err as Error).message)}\`\n\nПроверьте, что локальный runtime запущен и модель загружена в разделе **Models**.`,
            status: "error",
            createdAt: new Date().toISOString(),
          },
        ]);
      } else {
        await openConv(convId);
      }
    } finally {
      setStreaming(false);
      setGenerating(false);
      setStreamText("");
      abortRef.current = null;
    }
  }

  async function regenerate() {
    if (!activeConversation || streaming) return;
    const convId = activeConversation;
    setStreaming(true);
    setGenerating(true);
    setStreamText("");
    setStreamMeta({ sources: [], memory: [] });

    try {
      const res = await fetch(`/api/chat/${convId}/message`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content: "" }),
      });
      if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let acc = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const parts = buffer.split("\n\n");
        buffer = parts.pop() ?? "";
        for (const part of parts) {
          const line = part.trim();
          if (!line.startsWith("data:")) continue;
          const payload = JSON.parse(line.slice(5));
          if (payload.delta) {
            acc += payload.delta;
            setStreamText(acc);
          }
          if (payload.done) setStreamMeta({ sources: payload.sources ?? [], memory: payload.memory ?? [] });
        }
      }
      await openConv(convId);
    } catch (err) {
      if ((err as Error).name !== "AbortError") console.error(err);
      await openConv(convId);
    } finally {
      setStreaming(false);
      setGenerating(false);
      setStreamText("");
    }
  }

  async function saveEdit() {
    if (!editing || !activeConversation) return;
    await api(`/api/chat/${activeConversation}`, {
      method: "PUT",
      body: JSON.stringify({ messageId: editing.id, content: editing.text }),
    });
    setEditing(null);
    await openConv(activeConversation);
  }

  async function rate(messageId: string, rating: number) {
    await api("/api/learning", {
      method: "POST",
      body: JSON.stringify({ action: "feedback", messageId, rating }),
    });
    setCopied(`rate-${messageId}`);
    setTimeout(() => setCopied(null), 1200);
  }

  function copy(text: string, key: string) {
    navigator.clipboard?.writeText(text);
    setCopied(key);
    setTimeout(() => setCopied(null), 1400);
  }

  /* ── rail ───────────────────────────────────────────────────────── */
  const rail = (
    <>
      <div className="border-b border-seam p-2">
        <Btn variant="solid" className="h-8 w-full" onClick={newChat}>
          <Plus size={12} /> NEW CHAT
        </Btn>
      </div>

      <div className="border-b border-seam px-3 py-2">
        <Silk tone="ink">Conversations</Silk>
        <div className="mt-1 font-mono text-[10px] text-ink4">
          {convs.length} всего · {status?.counts.messages ?? 0} сообщений
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="px-3 pb-1 pt-2.5">
          <Silk>Recent</Silk>
        </div>
        {convs.length === 0 ? (
          <div className="px-3 py-6 text-center text-[11px] text-ink4">
            Диалогов пока нет
          </div>
        ) : (
          <ul>
            {convs.map((c) => {
              const active = c.id === activeConversation;
              return (
                <li key={c.id} className="group relative">
                  <button
                    onClick={() => void openConv(c.id)}
                    className={`t flex w-full flex-col items-start gap-0.5 border-l-2 px-3 py-2 text-left ${
                      active
                        ? "border-amber bg-[#15191c]"
                        : "border-transparent hover:bg-[#121517]"
                    }`}
                  >
                    <span
                      className={`w-full truncate text-[12.5px] leading-tight ${
                        active ? "text-ink" : "text-ink2 group-hover:text-ink"
                      }`}
                    >
                      {c.pinned ? "▣ " : ""}
                      {c.title}
                    </span>
                    <span className="font-mono text-[9.5px] text-ink4">
                      {timeAgo(c.updatedAt)} · {c.messageCount} msgs
                    </span>
                  </button>

                  <div className="absolute right-1.5 top-1.5 hidden gap-0.5 group-hover:flex">
                    <RailIcon label="Закрепить" onClick={() => void pinConv(c.id, !c.pinned)}>
                      <Pin size={11} />
                    </RailIcon>
                    <RailIcon label="Переименовать" onClick={() => void renameConv(c.id)}>
                      <Pencil size={11} />
                    </RailIcon>
                    <RailIcon label="Удалить" onClick={() => void removeConv(c.id)}>
                      <Trash2 size={11} />
                    </RailIcon>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <div className="border-t border-seam px-3 py-2">
        <Silk>Context policy</Silk>
        <p className="mt-1 text-[11px] leading-[1.5] text-ink3">
          В модель передаётся только релевантное подмножество истории, записи памяти и
          фрагменты базы знаний.
        </p>
      </div>
    </>
  );

  /* ── main ───────────────────────────────────────────────────────── */
  return (
    <WorkArea rail={rail}>
      {/* conversation header */}
      <div className="flex h-9 shrink-0 items-center justify-between border-b border-seam bg-panel/70 px-4">
        <div className="flex min-w-0 items-center gap-2.5">
          <Led state={streaming ? "amber" : "on"} pulse={streaming} />
          <span className="truncate text-[12.5px] text-ink">
            {title || "Диалог не выбран"}
          </span>
          {status?.primaryModel ? (
            <span className="hidden font-mono text-[9.5px] text-ink4 md:inline">
              {status.primaryModel.name}
            </span>
          ) : null}
        </div>
        <div className="flex items-center gap-1.5">
          <Btn onClick={() => void regenerate()} disabled={streaming || msgs.length === 0} title="Повторить генерацию">
            <RefreshCw size={11} /> REGENERATE
          </Btn>
        </div>
      </div>

      {/* thread */}
      <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-[820px] px-5 py-6">
          {msgs.length === 0 && !streaming ? (
            <EmptyState onPick={(s) => void send(s)} />
          ) : (
            <div className="space-y-5">
              {msgs.map((m) => (
                <Message
                  key={m.id}
                  m={m}
                  copied={copied}
                  editing={editing}
                  memoryById={memoryById}
                  onCopy={copy}
                  onRate={rate}
                  onEdit={setEditing}
                  onSaveEdit={saveEdit}
                  onCancelEdit={() => setEditing(null)}
                  onEditChange={(text) => setEditing({ id: m.id, text })}
                  onTogglePanel={(k) => setOpenPanel(openPanel === k ? null : k)}
                  openPanel={openPanel}
                />
              ))}

              {streaming ? (
                <div className="relative pl-4">
                  <span className="absolute left-0 top-1 h-[calc(100%-8px)] w-[2px] bg-amber" />
                  <div className="mb-1.5 flex items-center gap-2">
                    <Silk tone="amber">LOCAL CORE</Silk>
                    <span className="font-mono text-[9.5px] text-ink4">
                      {streamText.length} симв.
                    </span>
                  </div>
                  <div className="text-[14.5px] leading-[1.68] text-ink">
                    <Markdown text={streamText} />
                    <span className="caret" />
                  </div>
                </div>
              ) : null}
            </div>
          )}
        </div>
      </div>

      {/* composer */}
      <div className="shrink-0 border-t border-seam bg-[#0d0f11] px-4 py-3">
        <div className="mx-auto w-full max-w-[820px]">
          <div className="inset flex items-end gap-2 border border-seam px-3 py-2 focus-within:border-amberdk/60">
            <textarea
              ref={taRef}
              rows={1}
              value={input}
              onChange={(e) => {
                setInput(e.target.value);
                e.target.style.height = "auto";
                e.target.style.height = `${Math.min(160, e.target.scrollHeight)}px`;
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  void send();
                }
              }}
              placeholder="Ask anything..."
              className="max-h-[160px] min-h-[22px] flex-1 resize-none bg-transparent text-[14px] leading-[1.5] text-ink outline-none placeholder:text-ink4"
            />
            {streaming ? (
              <Btn variant="danger" onClick={() => abortRef.current?.abort()}>
                <Square size={11} /> STOP
              </Btn>
            ) : (
              <Btn
                variant="solid"
                onClick={() => void send()}
                disabled={!input.trim() || !activeConversation}
                title="Отправить (Enter)"
              >
                <Send size={11} /> SEND
              </Btn>
            )}
          </div>

          <div className="mt-1.5 flex items-center justify-between gap-3">
            <span className="font-mono text-[9.5px] text-ink4">
              ENTER — отправить · SHIFT+ENTER — перенос · генерация локальная, офлайн
            </span>
            <span className="flex items-center gap-2">
              <Chip tone="amber">MEMORY {status?.counts.memory ?? 0}</Chip>
              <Chip>KB {status?.counts.chunks ?? 0}</Chip>
            </span>
          </div>
        </div>
      </div>
    </WorkArea>
  );
}

function RailIcon({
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
      className="t grid h-5 w-5 place-items-center border border-seam bg-[#15181b] text-ink3 hover:border-amberdk hover:text-amber"
    >
      {children}
    </button>
  );
}

function EmptyState({ onPick }: { onPick: (s: string) => void }) {
  return (
    <div className="pt-6">
      <div className="mb-1 flex items-center gap-2">
        <Led state="amber" pulse />
        <Silk tone="amber">LOCAL AI CORE · ГОТОВ К РАБОТЕ</Silk>
      </div>
      <p className="max-w-[560px] text-[13px] leading-[1.6] text-ink2">
        Запросы выполняются на этом компьютере. История, память и база знаний хранятся
        локально и не покидают машину — интернет не требуется.
      </p>

      <div className="mt-5 border-t border-seam">
        {SUGGESTIONS.map((s, i) => (
          <button
            key={s}
            onClick={() => onPick(s)}
            className="t group flex w-full items-center gap-3 border-b border-seam px-1 py-2.5 text-left hover:bg-[#121517]"
          >
            <span className="font-mono text-[10px] text-ink4 group-hover:text-amber">
              {String(i + 1).padStart(2, "0")}
            </span>
            <span className="flex-1 text-[13.5px] text-ink2 group-hover:text-ink">{s}</span>
            <Send size={12} className="text-ink4 opacity-0 group-hover:opacity-100" />
          </button>
        ))}
      </div>
    </div>
  );
}

function Message({
  m,
  copied,
  editing,
  memoryById,
  onCopy,
  onRate,
  onEdit,
  onSaveEdit,
  onCancelEdit,
  onEditChange,
  onTogglePanel,
  openPanel,
}: {
  m: Msg;
  copied: string | null;
  editing: { id: string; text: string } | null;
  memoryById: Record<string, { type: string; content: string; confidence: number }>;
  onCopy: (t: string, k: string) => void;
  onRate: (id: string, r: number) => void;
  onEdit: (v: { id: string; text: string } | null) => void;
  onSaveEdit: () => void;
  onCancelEdit: () => void;
  onEditChange: (t: string) => void;
  onTogglePanel: (k: string) => void;
  openPanel: string | null;
}) {
  const isUser = m.role === "user";
  const sources = (m.sources ?? []) as Source[];

  return (
    <div className="group relative pl-4">
      {!isUser && (
        <span className="absolute left-0 top-1 h-[calc(100%-8px)] w-[2px] bg-amberdk" />
      )}
      {isUser && (
        <span className="absolute left-0 top-1 h-[calc(100%-8px)] w-[2px] bg-seam-2" />
      )}

      <div className="mb-1.5 flex flex-wrap items-center gap-2">
        <Silk tone={isUser ? "dim" : "amber"}>
          {isUser ? "ВЫ" : "LOCAL CORE"}
        </Silk>
        {m.modelId ? (
          <span className="font-mono text-[9.5px] text-ink4">{m.modelId}</span>
        ) : null}
        {m.tokensOut ? (
          <span className="font-mono text-[9.5px] text-ink4">
            {m.tokensOut} tok · {((m.latencyMs ?? 0) / 1000).toFixed(1)}s
          </span>
        ) : null}
        {m.status === "error" ? <Chip tone="err">ERROR</Chip> : null}
        {m.status === "stopped" ? <Chip tone="amber">STOPPED</Chip> : null}
      </div>

      {editing?.id === m.id ? (
        <div className="border border-amberdk/50 bg-[#0e1113] p-2">
          <textarea
            value={editing.text}
            onChange={(e) => onEditChange(e.target.value)}
            rows={4}
            autoFocus
            className="w-full resize-y bg-transparent text-[14px] leading-[1.6] text-ink outline-none"
          />
          <div className="mt-1.5 flex gap-1.5">
            <Btn variant="solid" onClick={onSaveEdit}>
              <Check size={11} /> СОХРАНИТЬ И ПЕРЕГЕНЕРИРОВАТЬ
            </Btn>
            <Btn onClick={onCancelEdit}>ОТМЕНА</Btn>
          </div>
        </div>
      ) : (
        <div className={isUser ? "text-[14.5px] leading-[1.6] text-ink" : ""}>
          {isUser ? (
            <p className="whitespace-pre-wrap text-[14.5px] leading-[1.6]">{m.content}</p>
          ) : (
            <Markdown text={m.content} />
          )}
        </div>
      )}

      {/* RAG sources */}
      {sources.length > 0 && editing?.id !== m.id ? (
        <div className="mt-2">
          <button
            onClick={() => onTogglePanel(`src-${m.id}`)}
            className="t inline-flex items-center gap-1.5 border border-seam px-2 py-0.5 text-[10px] text-ink3 hover:border-amberdk/60 hover:text-amber"
          >
            <Library size={10} />
            ИСТОЧНИКИ · {sources.length}
          </button>
          {openPanel === `src-${m.id}` && (
            <ul className="mt-1.5 space-y-1 border border-seam bg-[#0d0f11] p-2">
              {sources.map((s, i) => (
                <li key={i} className="flex items-baseline gap-2 text-[11.5px]">
                  <span className="font-mono text-[10px] text-amberdk">
                    {String(i + 1).padStart(2, "0")}
                  </span>
                  <span className="text-ink2">{s.doc}</span>
                  <span className="font-mono text-[10px] text-ink4">
                    · фрагмент {s.chunk} · score {s.score}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}

      {/* long-term memory injected into this turn */}
      {(m.memoryIds ?? []).length > 0 && editing?.id !== m.id ? (
        <div className="mt-2">
          <button
            onClick={() => onTogglePanel(`mem-${m.id}`)}
            className="t inline-flex items-center gap-1.5 border border-seam px-2 py-0.5 text-[10px] text-ink3 hover:border-amberdk/60 hover:text-amber"
          >
            <Brain size={10} />
            ПАМЯТЬ · {m.memoryIds!.length}
          </button>
          {openPanel === `mem-${m.id}` && (
            <ul className="mt-1.5 space-y-1.5 border border-seam bg-[#0d0f11] p-2">
              {m.memoryIds!.map((id) => {
                const rec = memoryById[id];
                if (!rec) return null;
                return (
                  <li key={id} className="flex items-baseline gap-2 text-[11.5px]">
                    <Chip tone="amber">{rec.type}</Chip>
                    <span className="flex-1 text-ink2">{rec.content}</span>
                    <span className="font-mono text-[9.5px] text-ink4">
                      conf {rec.confidence.toFixed(2)}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      ) : null}

      {/* actions */}
      {!isUser && editing?.id !== m.id ? (
        <div className="mt-2 flex flex-wrap items-center gap-1.5 opacity-0 transition-opacity duration-150 group-hover:opacity-100 focus-within:opacity-100">
          <MiniAction onClick={() => onCopy(m.content, `c-${m.id}`)} label="Копировать">
            {copied === `c-${m.id}` ? <Check size={11} /> : <Copy size={11} />}
          </MiniAction>
          <MiniAction onClick={() => onRate(m.id, 1)} label="Полезно">
            {copied === `rate-${m.id}` ? <Check size={11} /> : <ThumbsUp size={11} />}
          </MiniAction>
          <MiniAction onClick={() => onRate(m.id, -1)} label="Неточно">
            <ThumbsDown size={11} />
          </MiniAction>
        </div>
      ) : null}

      {isUser && editing?.id !== m.id ? (
        <div className="mt-1.5 flex gap-1.5 opacity-0 transition-opacity duration-150 group-hover:opacity-100 focus-within:opacity-100">
          <MiniAction
            onClick={() => onEdit({ id: m.id, text: m.content })}
            label="Редактировать"
          >
            <Pencil size={11} />
          </MiniAction>
          <MiniAction onClick={() => onCopy(m.content, `c-${m.id}`)} label="Копировать">
            {copied === `c-${m.id}` ? <Check size={11} /> : <Copy size={11} />}
          </MiniAction>
        </div>
      ) : null}
    </div>
  );
}

function MiniAction({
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
      onClick={onClick}
      className="t inline-flex h-6 items-center gap-1 border border-seam bg-[#131619] px-1.5 text-[10px] text-ink3 hover:border-amberdk/60 hover:text-amber"
    >
      {children}
      <span className="hidden sm:inline">{label}</span>
    </button>
  );
}
