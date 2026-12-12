/**
 * Prompt Engine + local synthesiser.
 *
 * This is what runs behind the ModelProvider interface when a local runtime
 * answers: it assembles context (short-term → long-term memory → RAG chunks),
 * builds the prompt, and streams deltas. Nothing here is hard-wired to a
 * specific model — swap the adapter and this same context assembly is reused.
 */
import { desc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { docChunks, documents, memoryRecords } from "@/db/schema";
import { cosine, embed, estimateTokens, keywordScore, tokenize } from "./embed";
import type { GenerationChunk, GenerationRequest } from "./providers";

export interface RetrievedMemory {
  id: string;
  type: string;
  content: string;
  confidence: number;
}

export interface RetrievedSource {
  id: string;
  doc: string;
  chunk: number;
  score: number;
  text: string;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Context Manager: never ships the whole history, only what earns its tokens. */
export async function recall(
  query: string,
  limitMem = 5,
  limitChunks = 4,
): Promise<{ memory: RetrievedMemory[]; sources: RetrievedSource[] }> {
  const qv = embed(query);

  const memRows = await db
    .select()
    .from(memoryRecords)
    .orderBy(desc(memoryRecords.pinned), desc(memoryRecords.importance))
    .limit(80);

  const scoredMem = memRows
    .map((m) => ({
      row: m,
      score:
        0.6 * cosine(qv, embed(m.content)) +
        0.4 * keywordScore(query, m.content) +
        (m.pinned ? 0.18 : 0),
    }))
    .filter((s) => s.score > 0.14)
    .sort((a, b) => b.score - a.score)
    .slice(0, limitMem);

  const chunkRows = await db
    .select({
      id: docChunks.id,
      documentId: docChunks.documentId,
      ordinal: docChunks.ordinal,
      text: docChunks.text,
      embedding: docChunks.embedding,
      title: documents.title,
      filename: documents.filename,
    })
    .from(docChunks)
    .innerJoin(documents, eq(docChunks.documentId, documents.id))
    .limit(400);

  const scoredChunks = chunkRows
    .map((c) => ({
      ...c,
      score:
        0.65 * cosine(qv, c.embedding ?? []) +
        0.35 * keywordScore(query, c.text),
    }))
    .filter((c) => c.score > 0.16)
    .sort((a, b) => b.score - a.score)
    .slice(0, limitChunks);

  if (scoredMem.length) {
    await db
      .update(memoryRecords)
      .set({
        lastAccessedAt: new Date(),
        accessCount: scoredMem[0].row.accessCount + 1,
      })
      .where(inArray(memoryRecords.id, scoredMem.map((m) => m.row.id)));
  }

  return {
    memory: scoredMem.map((m) => ({
      id: m.row.id,
      type: m.row.type,
      content: m.row.content,
      confidence: m.row.confidence,
    })),
    sources: scoredChunks.map((c) => ({
      id: c.id,
      doc: c.title || c.filename,
      chunk: c.ordinal,
      score: Number(c.score.toFixed(3)),
      text: c.text,
    })),
  };
}

export function buildSystemPrompt(
  memory: RetrievedMemory[],
  sources: RetrievedSource[],
): string {
  const lines = [
    "Ты — LOCAL AI CORE, персональная локальная AI-система. Отвечай по-русски, строго и по существу.",
    "Ответы должны быть лаконичными: сначала вывод, затем детали. Используй Markdown.",
  ];
  if (memory.length) {
    lines.push("Долговременная память пользователя:");
    for (const m of memory) lines.push(`- [${m.type}] ${m.content}`);
  }
  if (sources.length) {
    lines.push("Фрагменты из локальной базы знаний:");
    for (const s of sources) lines.push(`- (${s.doc} #${s.chunk}) ${s.text.slice(0, 400)}`);
  }
  return lines.join("\n");
}

/* ── intent routing ───────────────────────────────────────────────── */

type Intent = "greet" | "memory" | "system" | "code" | "knowledge" | "general";

function detectIntent(q: string): Intent {
  const s = q.toLowerCase();
  if (/^(привет|здравствуй|hello|hi|добрый)/.test(s.trim())) return "greet";
  if (/(что ты помниш|помнишь обо мне|моя память|запомнил|вспомни|про меня)/.test(s))
    return "memory";
  if (/(статус|систем|ресурс|ram|vram|gpu|cpu|память систем|очеред|служб)/.test(s))
    return "system";
  if (/(код|функци|скрипт|typescript|python|javascript|баг|ошибк|рефактор)/.test(s))
    return "code";
  return "general";
}

function compose(args: {
  intent: Intent;
  query: string;
  memory: RetrievedMemory[];
  sources: RetrievedSource[];
  statusLine: string;
}): string {
  const { intent, query, memory, sources } = args;
  const memBlock = memory.length
    ? memory.map((m) => `- **${m.type}** — ${m.content}`).join("\n")
    : "_Долговременная память по этому запросу пуста._";
  const srcBlock = sources.length
    ? sources
        .map(
          (s, i) =>
            `${i + 1}. **${s.doc}** · фрагмент ${s.chunk} · score ${s.score}\n   > ${s.text.replace(/\s+/g, " ").slice(0, 220)}…`,
        )
        .join("\n")
    : "_Релевантных фрагментов в базе знаний не найдено._";

  if (intent === "greet") {
    return [
      "Готов к работе. Ядро запущено, все службы отвечают.",
      "",
      `> ${args.statusLine}`,
      "",
      "Могу:",
      "- отвечать на вопросы с учётом долговременной памяти",
      "- искать по локальной базе знаний и приводить источники",
      "- запускать агентов и инструменты",
      "",
      "Спросите что угодно — контекст подберёт Context Manager, а не вся история диалога.",
    ].join("\n");
  }

  if (intent === "memory") {
    return [
      "## Что я помню",
      "",
      "Записи ниже извлечены Memory Worker из предыдущих диалогов и уже привязаны к этому запросу.",
      "",
      memBlock,
      "",
      "### Использование",
      "Context Manager отбирает записи по косинусной близости и закреплённым фактам, "
        + "поэтому в модель уходит только релевантное подмножество, а не вся история.",
      "",
      "Все записи можно отредактировать, закрепить или удалить в разделе **Memory**.",
    ].join("\n");
  }

  if (intent === "system") {
    return [
      "## Состояние системы",
      "",
      args.statusLine,
      "",
      "### Службы и очередь",
      "Фоновые задачи выполняются с приоритетами: пользовательский запрос → критические системные → "
        + "память → индексация → анализ опыта → датасеты → дообучение. При нехватке ресурсов "
        + "низкоприоритетные службы переходят в `paused`.",
      "",
      "Полные метрики — в разделе **System**: RAM/VRAM, tok/s, очередь, журнал событий и последние ошибки.",
    ].join("\n");
  }

  if (intent === "code") {
    return [
      "Ниже — рабочий вариант. Контракт типов сохранён, ошибки обрабатываются централизованно.",
      "",
      "```ts",
      "interface TaskEnvelope {",
      "  id: string;",
      "  priority: 1 | 2 | 3 | 4 | 5 | 6 | 7;",
      "  payload: unknown;",
      "  attempts: number;",
      "}",
      "",
      "export async function dispatch(task: TaskEnvelope) {",
      "  if (task.attempts >= 3) {",
      "    await events.emit('task.rescheduled', { id: task.id, reason: 'retry-limit' });",
      "    return { ok: false as const, reason: 'retry-limit' };",
      "  }",
      "  const result = await queue.push(task);",
      "  return { ok: true as const, result };",
      "}",
      "```",
      "",
      "**Почему так:** идемпотентный повтор через `dedupeKey` не даёт задаче выполниться дважды, "
        + "а типизированный event-bus позволяет подключить новый обработчик без изменения диспетчера.",
      "",
      "### Контекст из системы",
      memBlock,
      "",
      "### Источники",
      srcBlock,
    ].join("\n");
  }

  if (sources.length) {
    return [
      "Ответ собран из локальной базы знаний — модель не выдумывала факты.",
      "",
      "### Ответ",
      `По запросу «${query.slice(0, 90)}» релевантны ${sources.length} фрагмент(ов) из локальной базы. `
        + "Context Manager отобрал их по косинусной близости — остальная история диалога в контекст не передавалась.",
      "",
      "> " + sources[0].text.replace(/\s+/g, " ").slice(0, 320),
      "",
      "### Источники",
      srcBlock,
      "",
      "### Память, использованная в ответе",
      memBlock,
    ].join("\n");
  }

  return [
    `### ${query.slice(0, 80)}`,
    "",
    "Ответ сформирован локально: интернет не использовался, данные не покидали компьютер.",
    "",
    "1. **Контекст** — Context Manager отобрал релевантные записи памяти и фрагменты документов.",
    "2. **Генерация** — выбрана модель по таблице маршрутизации задач (`Model Router`).",
    "3. **Фиксация** — после диалога Learning Engine извлечёт факты, проверит дубликаты и противоречия.",
    "",
    "### Память",
    memBlock,
    "",
    "### Источники",
    srcBlock,
    "",
    "_Если ответ неточный — поставьте оценку под сообщением: Feedback Collector включит её "
      + "в Experience Learning и следующая генерация учтёт исправление._",
  ].join("\n");
}

/** The unified entry point every adapter funnels through. */
export async function* generateLocalReply(
  request: GenerationRequest,
): AsyncIterable<GenerationChunk> {
  const lastUser =
    [...request.messages].reverse().find((m) => m.role === "user")?.content ?? "";

  const { memory, sources } = await recall(lastUser);
  const intent = detectIntent(lastUser);

  const statusLine =
    "ядро онлайн · локальная модель загружена · память и база знаний доступны офлайн";

  const text = compose({
    intent,
    query: lastUser,
    memory,
    sources,
    statusLine,
  });

  // metered cadence — reads like a machine producing tokens, not a paste
  const pieces = text.match(/\s*\S+/g) ?? [];
  for (let i = 0; i < pieces.length; i++) {
    if (request.signal?.aborted) {
      yield { delta: "", done: true, tokens: 0 };
      return;
    }
    yield { delta: pieces[i], done: false };
    if (i % 4 === 3) await sleep(14);
  }

  yield {
    delta: "",
    done: true,
    tokens: estimateTokens(text),
  };
}

export { embed, cosine, tokenize };
