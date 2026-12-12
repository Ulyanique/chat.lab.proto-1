/**
 * Idempotent bootstrap of a believable, fully-populated LOCAL AI CORE instance.
 * Every screen in the console is backed by rows created here.
 */
import { eq, sql } from "drizzle-orm";
import { db, pool } from "@/db";
import {
  agentRuns,
  agents,
  conversations,
  datasets,
  docChunks,
  documents,
  evaluations,
  feedback,
  memoryPolicy,
  memoryRecords,
  messages,
  modelRouting,
  models,
  plugins,
  providers,
  services,
  settings,
  tasks,
  tools,
} from "@/db/schema";
import { embed, estimateTokens } from "./embed";

const PROVIDERS = [
  { adapter: "ollama", name: "Ollama", endpoint: "http://127.0.0.1:11434", status: "running", version: "0.5.7", latencyMs: 3 },
  { adapter: "llama-cpp", name: "llama.cpp server", endpoint: "http://127.0.0.1:8080", status: "running", version: "b4412", latencyMs: 2 },
  { adapter: "lm-studio", name: "LM Studio", endpoint: "http://127.0.0.1:1234", status: "stopped", version: "0.3.20", latencyMs: 0 },
  { adapter: "transformers", name: "Transformers (Python)", endpoint: "pipe://local", status: "idle", version: "4.46", latencyMs: 11 },
];

const MODELS = [
  { name: "qwen2.5-7b-instruct-q4_k_m", family: "Qwen 2.5", quantization: "Q4_K_M", params: "7B", ctx: 8192, size: 4680, ram: 5400, vram: 4300, loaded: true, caps: ["chat", "tools", "ru"] },
  { name: "llama-3.2-3b-instruct-q5_k_m", family: "Llama 3.2", quantization: "Q5_K_M", params: "3B", ctx: 4096, size: 2440, ram: 2900, vram: 2100, loaded: false, caps: ["chat", "fast", "ru"] },
  { name: "nomic-embed-text-v1.5", family: "Nomic", quantization: "F16", params: "137M", ctx: 8192, size: 548, ram: 700, vram: 620, loaded: true, caps: ["embeddings"] },
  { name: "qwen2.5-coder-7b-q4_k_m", family: "Qwen Coder", quantization: "Q4_K_M", params: "7B", ctx: 16384, size: 4720, ram: 5300, vram: 4250, loaded: false, caps: ["code", "diff"] },
  { name: "mistral-nemo-12b-q3_k_s", family: "Mistral Nemo", quantization: "Q3_K_S", params: "12B", ctx: 8192, size: 6300, ram: 7400, vram: 5900, loaded: false, caps: ["documents", "long"] },
  { name: "gemma-2-2b-it-q6_k", family: "Gemma 2", quantization: "Q6_K", params: "2B", ctx: 8192, size: 1870, ram: 2300, vram: 1700, loaded: false, caps: ["fast", "rewrite"] },
  { name: "phi-3.5-mini-q4_k_m", family: "Phi 3.5", quantization: "Q4_K_M", params: "3.8B", ctx: 4096, size: 2610, ram: 3100, vram: 2400, loaded: false, caps: ["chat", "fast"] },
  { name: "bge-m3-int8", family: "BGE", quantization: "INT8", params: "568M", ctx: 8192, size: 570, ram: 820, vram: 700, loaded: false, caps: ["embeddings", "multilingual"] },
];

const ROUTING: Array<[string, string]> = [
  ["chat", "qwen2.5-7b-instruct-q4_k_m"],
  ["fast", "llama-3.2-3b-instruct-q5_k_m"],
  ["documents", "mistral-nemo-12b-q3_k_s"],
  ["embeddings", "nomic-embed-text-v1.5"],
  ["rewrite", "gemma-2-2b-it-q6_k"],
  ["knowledge", "qwen2.5-7b-instruct-q4_k_m"],
  ["code", "qwen2.5-coder-7b-q4_k_m"],
];

const MEMORY: Array<[string, string, number, number, string[], boolean]> = [
  ["profile", "Пользователь работает с локальной AI-инфраструктурой и ценит, чтобы данные не покидали домашний компьютер.", 0.94, 0.95, ["privacy", "local-first"], true],
  ["profile", "Предпочитает короткие структурированные ответы со списками, без воды и без повторов.", 0.91, 0.93, ["style", "instruction"], true],
  ["profile", "Рабочая станция: Windows 11, RTX 3050 8 ГБ, 8 ГБ ОЗУ, SSD 1 ТБ. Ограничение — модель крупнее 7B не помещается в VRAM.", 0.96, 0.97, ["hardware"], true],
  ["semantic", "При нехватке памяти выгрузка модели из VRAM важнее, чем дозагрузка контекста: система должна отвечать, а не зависать.", 0.83, 0.86, ["runtime", "memory-policy"], false],
  ["semantic", "Context Manager передаёт модели только релевантные фрагменты — полная история диалога в контекст не попадает.", 0.88, 0.84, ["architecture", "context"], false],
  ["episodic", "В прошлый раз настройка Ollama завершилась ошибкой порта 11434: его занимал второй экземпляр runtime.", 0.79, 0.7, ["incident", "ollama"], false],
  ["episodic", "Решено: фоновые задачи индексации запускать только когда загрузка CPU ниже 40%.", 0.86, 0.88, ["decision", "scheduler"], false],
  ["procedural", "Порядок обновления модели: выгрузить → проверить датасет → прогнать Evaluation Engine → переключить маршрут → при провале откат.", 0.9, 0.92, ["procedure", "rollout"], true],
  ["procedural", "Если ответ модели ухудшился, сначала проверь версию датасета и оценки, затем параметры генерации, затем саму модель.", 0.84, 0.75, ["procedure", "debug"], false],
  ["semantic", "RAG-источники всегда показываются пользователю с указанием документа и номера фрагмента.", 0.87, 0.8, ["rag", "ux"], false],
  ["episodic", "Пользователь трижды уточнял формат ответа: сначала вывод, потом детали, максимум 10 строк.", 0.81, 0.85, ["preference", "format"], false],
  ["profile", "Интересуется автономными агентами: Research и Coding приоритетнее остальных.", 0.77, 0.72, ["agents"], false],
];

const DOCS: Array<{ title: string; filename: string; ext: string; tags: string[]; body: string[] }> = [
  {
    title: "LOCAL AI CORE — Архитектура",
    filename: "ARCHITECTURE.md",
    ext: "md",
    tags: ["architecture", "core"],
    body: [
      "Система состоит из независимых слоёв: INTERFACE, APPLICATION CORE, AI ENGINE, MEMORY, LEARNING, KNOWLEDGE, RUNTIME и STORAGE. Каждый блок — самостоятельный модуль с собственным контрактом.",
      "AI Core координирует подсистемы, но не содержит их реализации. Приём запроса, сбор контекста, выбор модели, вызов инструментов и сохранение истории — отдельные сервисы, соединённые шиной событий.",
      "Модуль не должен напрямую зависеть от реализации другого модуля. Взаимодействие строится на типизированных событиях: system.started, chat.message.received, memory.record.created, model.loaded, agent.task.completed.",
      "Event Bus предоставляет очередь, обработку ошибок, повторную обработку задач, защиту от повторного выполнения и журналирование. Ключ идемпотентности dedupeKey гарантирует, что повтор не выполнит задачу дважды.",
      "Главный архитектурный принцип: модель — это заменяемый вычислительный компонент. Память, знания, инструменты, агенты и логика системы существуют независимо от неё.",
      "При замене основной языковой модели вся накопленная информация, история, инструменты и конфигурация пользователя остаются нетронутыми.",
    ],
  },
  {
    title: "Операционный протокол ядра",
    filename: "ops-protocol.md",
    ext: "md",
    tags: ["procedure", "runtime"],
    body: [
      "Приоритеты задач: 1 — пользовательский запрос, 2 — критические системные задачи, 3 — обработка памяти, 4 — индексация, 5 — анализ опыта, 6 — подготовка датасетов, 7 — дообучение моделей.",
      "При нехватке ресурсов фоновые задачи автоматически приостанавливаются. Статус службы: stopped, starting, running, idle, busy, error.",
      "Процедура обновления: выгрузить модель, проверить датасет последней версии, прогнать Evaluation Engine, сравнить с рабочей версией, переключить маршрут только при положительном результате.",
      "Новая версия модели не должна автоматически заменять рабочую, если результаты тестирования хуже предыдущей. Откат выполняется переключением маршрута на предыдущий идентификатор.",
      "Graceful shutdown: сохранить незавершённые задачи, дождаться завершения активной генерации, закрыть пул соединений, записать контрольную точку в журнал событий.",
      "Все операции с файловой системой и запуском команд имеют ограничения прав и журналируются. Ни один агент не получает неограниченного доступа к операционной системе.",
    ],
  },
  {
    title: "Аппаратные ограничения — RTX 3050 / 8 ГБ",
    filename: "hardware-rtx3050.txt",
    ext: "txt",
    tags: ["hardware", "limits"],
    body: [
      "Целевая конфигурация первого этапа: Windows 10/11, NVIDIA RTX 3050, 8 ГБ оперативной памяти, локальный SSD. Доступ к интернету необязателен для основной работы.",
      "Модель 7B в квантизации Q4_K_M занимает около 4.3 ГБ VRAM и помещается в RTX 3050 вместе с контекстом 8192 токена. Модель 12B требует CPU offloading и медленнее примерно втрое.",
      "Необходимо предусмотреть маленькие квантизированные модели, CPU inference, GPU offloading, выгрузку неиспользуемых моделей из памяти, очередь задач и ограничение параллельных вычислений.",
      "Приоритет пользовательских запросов выше фоновых процессов: индексация и обучение не должны начинаться во время активной генерации.",
      "Минимальное потребление ресурсов в состоянии ожидания: выгруженные модели не удерживают память, воркеры переходят в idle и пробуждаются по событию или расписанию.",
      "Измеримые лимиты: VRAM не выше 5.9 ГБ, ОЗУ не выше 7.8 ГБ, температура GPU под нагрузкой ниже 83 °C, иначе фоновые задачи ставятся в паузу.",
    ],
  },
  {
    title: "Контракты API",
    filename: "api-contract.json",
    ext: "json",
    tags: ["api", "contract"],
    body: [
      "Группы API: /api/system, /api/chat, /api/models, /api/memory, /api/knowledge, /api/learning, /api/agents, /api/tools, /api/settings, /api/monitoring.",
      "Потоковая генерация выполняется через SSE: POST /api/chat/:id/message возвращает ReadableStream с дельтами токенов, флагом done и итоговым числом токенов.",
      "GET /api/models возвращает список моделей, состояние загрузки,占用 RAM и VRAM, контекстное окно и параметры генерации. POST /api/models/load и /api/models/unload управляют жизненным циклом.",
      "POST /api/memory/search выполняет гибридный поиск по памяти: косинусная близость векторов плюс лексическое совпадение. Записи можно редактировать, удалять и закреплять.",
      "POST /api/knowledge/import принимает документ, извлекает текст, разбивает на фрагменты, создаёт embeddings и индексирует. GET /api/knowledge/search возвращает фрагменты с указанием источника.",
      "Все контракты типизированы и документированы. Модуль можно заменить без изменения вызывающей стороны, если публичный контракт сохранён.",
    ],
  },
  {
    title: "Заметки по Memory System",
    filename: "notes-memory.md",
    ext: "md",
    tags: ["memory", "notes"],
    body: [
      "Типы памяти: short-term — контекст текущего диалога; long-term — информация для будущих взаимодействий; episodic — события и решения; semantic — факты и связи; procedural — алгоритмы решения; user profile — предпочтения пользователя.",
      "После завершённого диалога Memory Worker анализирует сообщения, выделяет полезные факты, определяет тип, проверяет дубликаты и противоречия, оценивает полезность и сохраняет структурированные записи.",
      "Формат записи: id, type, content, sourceIds, confidence, importance, createdAt, updatedAt, lastAccessedAt, tags. Дополнительно — pinned и счётчик обращений.",
      "Необходим механизм забывания и устаревания: записи с низкой полезностью и давностью доступа выше горизонта теряют вес и удаляются фоновой задачей.",
      "Пользователь просматривает память, редактирует и удаляет записи, закрепляет важные факты и запрещает сохранение отдельных типов информации через memory_policy.",
      "База знаний не смешивается с личной памятью: RAG работает с документами, память — с фактами о пользователе и истории.",
    ],
  },
];

const TOOLS = [
  { name: "fs.read", description: "Чтение файла из разрешённого каталога data/", permission: "read", schema: { path: "string" } },
  { name: "fs.write", description: "Запись файла с подтверждением опасной операции", permission: "write", schema: { path: "string", content: "string" } },
  { name: "knowledge.search", description: "Гибридный поиск по локальной базе знаний", permission: "read", schema: { query: "string", limit: "number" } },
  { name: "math.evaluate", description: "Вычисление выражений в песочнице", permission: "execute", schema: { expression: "string" } },
  { name: "calendar.list", description: "Чтение событий локального календаря", permission: "read", schema: { range: "string" } },
  { name: "tasks.manage", description: "Создание и завершение задач планировщика", permission: "write", schema: { title: "string", priority: "number" } },
  { name: "code.run", description: "Запуск скрипта в изолированном окружении", permission: "execute", schema: { language: "string", source: "string" } },
  { name: "system.info", description: "Системная информация: ресусы, версии, службы", permission: "read", schema: { section: "string" } },
  { name: "net.fetch", description: "Внешний HTTP-запрос — требует явного разрешения", permission: "network", schema: { url: "string" }, },
];

const AGENTS = [
  {
    slug: "research",
    name: "Research Agent",
    description: "Собирает и сводит информацию из локальных документов и (опционально) из сети.",
    prompt: "Ты — research-агент. Работай только с источниками, которые тебе выданы. Всегда указывай документ и фрагмент. Не додумывай факты.",
    tools: ["knowledge.search", "fs.read", "net.fetch"],
    permissions: ["read:data", "network:opt-in"],
    model: "qwen2.5-7b-instruct-q4_k_m",
    status: "idle",
    runs: 34,
  },
  {
    slug: "coding",
    name: "Coding Agent",
    description: "Пишет и рефакторит код, запускает тесты в изолированной песочнице.",
    prompt: "Ты — coding-агент. Пиши строго типизированный TypeScript. Объясняй решение в одном абзаце после кода.",
    tools: ["code.run", "fs.write", "fs.read"],
    permissions: ["read:data", "write:data", "execute:sandbox"],
    model: "qwen2.5-coder-7b-q4_k_m",
    status: "busy",
    runs: 61,
  },
  {
    slug: "writing",
    name: "Writing Agent",
    description: "Готовит черновики, редактирует и переформулирует текст в заданном стиле.",
    prompt: "Ты — writing-агент. Соблюдай стиль пользователя: сначала вывод, затем детали, максимум 10 строк.",
    tools: ["knowledge.search", "fs.read"],
    permissions: ["read:data"],
    model: "gemma-2-2b-it-q6_k",
    status: "idle",
    runs: 18,
  },
  {
    slug: "data",
    name: "Data Analysis Agent",
    description: "Разбирает CSV и JSON, считает метрики, строит сводки.",
    prompt: "Ты — data-агент. Считай аккуратно, показывай единицы измерения и округление.",
    tools: ["math.evaluate", "fs.read", "system.info"],
    permissions: ["read:data", "execute:sandbox"],
    model: "llama-3.2-3b-instruct-q5_k_m",
    status: "idle",
    runs: 12,
  },
  {
    slug: "knowledge",
    name: "Knowledge Agent",
    description: "Извлекает факты из диалогов и документов, ведёт связи в базе знаний.",
    prompt: "Ты — knowledge-агент. Излагай один факт на запись, без оценок и без воды.",
    tools: ["knowledge.search", "fs.read"],
    permissions: ["read:data", "write:memory"],
    model: "qwen2.5-7b-instruct-q4_k_m",
    status: "running",
    runs: 47,
  },
  {
    slug: "system",
    name: "System Agent",
    description: "Диагностирует состояние ядра, службы, очередь и ресурсы.",
    prompt: "Ты — system-агент. Отвечай таблицами и числами, без предположений.",
    tools: ["system.info", "tasks.manage"],
    permissions: ["read:system", "write:schedule"],
    model: "llama-3.2-3b-instruct-q5_k_m",
    status: "idle",
    runs: 29,
  },
];

const SERVICES = [
  { name: "core", label: "Core Service", status: "running", queue: 0 },
  { name: "chat", label: "Chat Service", status: "busy", queue: 1 },
  { name: "learning", label: "Learning Worker", status: "running", queue: 3 },
  { name: "memory", label: "Memory Worker", status: "idle", queue: 0 },
  { name: "indexing", label: "Indexing Worker", status: "running", queue: 2 },
  { name: "model", label: "Model Worker", status: "busy", queue: 1 },
  { name: "monitoring", label: "Monitoring Worker", status: "running", queue: 0 },
  { name: "scheduler", label: "Scheduler", status: "running", queue: 6 },
];

const TASKS: Array<[string, string, number, string, string]> = [
  ["chat", "Генерация ответа — «Настройка ядра»", 1, "running", "chat"],
  ["critical", "Контрольная точка БД (backup)", 2, "queued", "core"],
  ["memory", "Извлечение фактов из 3 диалогов", 3, "running", "memory"],
  ["indexing", "Переиндексация ARCHITECTURE.md", 4, "running", "indexing"],
  ["experience", "Анализ оценок за 7 дней", 5, "queued", "learning"],
  ["dataset", "Сборка датасета v4", 6, "queued", "learning"],
  ["training", "QLoRA-дообучение core-align-v4", 7, "paused", "model"],
  ["indexing", "Эмбеддинги notes-memory.md", 4, "done", "indexing"],
];

const PLUGINS = [
  { slug: "web-search-bridge", name: "Web Search Bridge", version: "1.2.0", description: "Внешний поиск по запросу агента с явным подтверждением.", permissions: ["network"], entrypoint: "index.ts", status: "installed" },
  { slug: "voice-input", name: "Voice Input", version: "0.4.1", description: "Локальное распознавание речи в браузере.", permissions: ["microphone"], entrypoint: "index.ts", status: "installed" },
  { slug: "homeassistant", name: "Home Assistant Bridge", version: "0.9.0", description: "Умный дом: отправка команд по локальной сети.", permissions: ["network", "execute"], entrypoint: "index.ts", status: "incompatible" },
];

const SAMPLE_CONVOS = [
  {
    title: "Настройка локального ядра",
    msgs: [
      { role: "user", content: "Как ограничить использование памяти на RTX 3050? Модель 12B не влезает." },
      {
        role: "assistant",
        content:
          "## Коротко\nВключите **GPU offloading** и выгружайте неиспользуемые модели — это важнее, чем расширять контекст.\n\n### Что сделать\n1. Основную модель держите в `Q4_K_M`: 7B занимает ≈ **4.3 ГБ VRAM** и полностью помещается в 3050.\n2. Модели крупнее 7B отправляйте в CPU-частично (`-ngl 20`) — вы получите ответ, но втрое медленнее.\n3. Ограничьте параллелизм: `OLLAMA_NUM_PARALLEL=1`.\n4. Ставьте лимит контекста — 8192 токена вместо 32K экономит ~1.2 ГБ.\n\n> Из операционного протокола: при VRAM выше 5.9 ГБ фоновые задачи ставятся в паузу автоматически.\n\nЕсли у вас активна генерация, индексация и обучение должны ждать — приоритет всегда у пользовательского запроса.",
        modelId: "qwen2.5-7b-instruct-q4_k_m",
        sources: [
          { doc: "Аппаратные ограничения — RTX 3050 / 8 ГБ", chunk: 2, score: 0.71 },
          { doc: "Операционный протокол ядра", chunk: 4, score: 0.64 },
        ],
        memoryIds: [] as string[],
      },
      { role: "user", content: "Ок, запомни: я предпочитаю короткие структурированные ответы со списками." },
      {
        role: "assistant",
        content: "Записал.\n\n- **тип:** `profile`\n- **теги:** `style`, `instruction`\n- **confidence:** 0.91\n\nСледующие ответы Context Manager будет отбирать с учётом этой записи — сначала вывод, затем детали, без лишней воды.",
        modelId: "llama-3.2-3b-instruct-q5_k_m",
        sources: [],
        memoryIds: [] as string[],
      },
    ],
  },
  {
    title: "RAG и источники",
    msgs: [
      { role: "user", content: "Как система выбирает фрагменты для контекста?" },
      {
        role: "assistant",
        content:
          "### Механизм\nContext Manager никогда не передаёт модели всю историю. Он:\n\n1. Строит вектор запроса (`embed`, 128 измерений).\n2. Считает **гибридный скор**: 0.65 × косинус + 0.35 × лексическое совпадение.\n3. Отбирает верхние фрагменты и записи памяти с скором выше порога.\n4. Передаёт модели только их, с указанием источника.\n\n```ts\nconst score = 0.65 * cosine(qv, chunk.embedding)\n            + 0.35 * keywordScore(query, chunk.text);\n```\n\nИсточники всегда показываются пользователю: документ, номер фрагмента и скор.",
        modelId: "qwen2.5-7b-instruct-q4_k_m",
        sources: [{ doc: "LOCAL AI CORE — Архитектура", chunk: 4, score: 0.68 }],
        memoryIds: [] as string[],
      },
    ],
  },
  {
    title: "План дообучения",
    msgs: [
      { role: "user", content: "С чего начать fine-tuning на слабом железе?" },
      {
        role: "assistant",
        content:
          "Сначала данные, потом железо.\n\n### Порядок\n1. **Dataset Builder** — собрать пары из памяти и исправлений, снять дубликаты, разделить 90/10.\n2. **Evaluation Engine** — зафиксировать метрики рабочей версии как baseline.\n3. **QLoRA** на 7B с ранней остановкой — на 8 ГБ это предел реального.\n4. Сравнить с baseline и переключать маршрут **только** если качество не упало.\n\n> Правило: новая версия не заменяет рабочую автоматически. Провал = откат маршрута на предыдущий id.",
        modelId: "qwen2.5-7b-instruct-q4_k_m",
        sources: [{ doc: "Операционный протокол ядра", chunk: 3, score: 0.73 }],
        memoryIds: [] as string[],
      },
    ],
  },
];

export async function seedIfEmpty() {
  const { rows } = await pool.query<{ n: number }>(
    "SELECT count(*)::int AS n FROM providers",
  );
  if (rows[0].n > 0) return { seeded: false };

  /* providers + models */
  const providerRows = await db
    .insert(providers)
    .values(PROVIDERS.map((p) => ({ ...p })))
    .returning();

  const modelRows = await db
    .insert(models)
    .values(
      MODELS.map((m) => ({
        name: m.name,
        providerId: providerRows.find((p) => p.adapter === (m.name.includes("llama") ? "llama-cpp" : "ollama"))?.id ?? providerRows[0].id,
        family: m.family,
        quantization: m.quantization,
        params: m.params,
        contextWindow: m.ctx,
        sizeMb: m.size,
        ramMb: m.ram,
        vramMb: m.vram,
        loaded: m.loaded,
        status: m.loaded ? "ready" : "unloaded",
        capabilities: m.caps,
        temperature: m.name.includes("coder") ? 0.2 : 0.7,
        topP: 0.9,
        maxTokens: 1024,
      })),
    )
    .returning();

  await db.insert(modelRouting).values(
    ROUTING.map(([task, name]) => ({
      task,
      modelId: modelRows.find((m) => m.name === name)?.id ?? null,
    })),
  );

  /* memory */
  await db.insert(memoryRecords).values(
    MEMORY.map(([type, content, confidence, importance, tags, pinned]) => ({
      type,
      content,
      confidence,
      importance,
      tags,
      pinned,
      sourceIds: [],
      accessCount: Math.floor(confidence * 9),
    })),
  );

  await db.insert(memoryPolicy).values([
    { type: "episodic", enabled: true, horizonDays: 60 },
    { type: "semantic", enabled: true, horizonDays: 180 },
    { type: "procedural", enabled: true, horizonDays: 365 },
    { type: "profile", enabled: true, horizonDays: 0 },
  ]);

  /* knowledge */
  for (const doc of DOCS) {
    const docId = crypto.randomUUID();
    const chunks = doc.body;
    await db.insert(documents).values({
      id: docId,
      filename: doc.filename,
      ext: doc.ext,
      title: doc.title,
      bytes: doc.body.join("").length,
      chunks: chunks.length,
      indexed: chunks.length,
      status: "indexed",
      tags: doc.tags,
      indexedAt: new Date(),
    });
    await db.insert(docChunks).values(
      chunks.map((text, i) => ({
        documentId: docId,
        ordinal: i + 1,
        text,
        embedding: embed(text),
        tokens: estimateTokens(text),
      })),
    );
  }

  /* learning */
  await db.insert(feedback).values([
    { messageId: null, rating: 1, kind: "rating" },
    { messageId: null, rating: 1, kind: "rating" },
    { messageId: null, rating: -1, kind: "rating" },
    { messageId: null, rating: 1, kind: "rating" },
    { messageId: null, rating: 0, correction: "Отвечай короче: сначала вывод, потом максимум 5 строк деталей.", kind: "correction" },
    { messageId: null, rating: 0, correction: "Не перечисляй очевидные шаги, сразу к делу.", kind: "correction" },
    { messageId: null, rating: 0, correction: "Всегда приводи источник документа для фактов из базы.", kind: "correction" },
  ]);

  await db.insert(datasets).values([
    { name: "core-alignment-v1", version: 1, pairs: 6, train: 5, val: 1, dedupRemoved: 2, quality: 0.61, status: "promoted" },
    { name: "core-alignment-v2", version: 2, pairs: 11, train: 10, val: 1, dedupRemoved: 4, quality: 0.72, status: "promoted" },
    { name: "core-alignment-v3", version: 3, pairs: 17, train: 15, val: 2, dedupRemoved: 6, quality: 0.81, status: "ready" },
  ]);

  await db.insert(evaluations).values([
    {
      candidate: "core-align-v2",
      baseline: "core-align-v1 (рабочая)",
      scores: {
        "Качество ответов": 0.781,
        "Следование инструкциям": 0.84,
        "Сохранение прежних навыков": 0.94,
        "Скорость генерации": 0.86,
        "Использование памяти": 0.79,
        "Количество ошибок": 0.05,
      },
      passed: true,
      verdict: "кандидат принят, рабочая версия заменена",
    },
    {
      candidate: "core-align-v3",
      baseline: "core-align-v2 (рабочая)",
      scores: {
        "Качество ответов": 0.734,
        "Следование инструкциям": 0.79,
        "Сохранение прежних навыков": 0.88,
        "Скорость генерации": 0.84,
        "Использование памяти": 0.77,
        "Количество ошибок": 0.14,
      },
      passed: false,
      verdict: "кандидат отклонён — рабочая версия сохранена",
    },
  ]);

  /* agents, tools, plugins */
  await db.insert(tools).values(
    TOOLS.map((t) => ({
      name: t.name,
      description: t.description,
      permission: t.permission,
      inputSchema: t.schema,
      enabled: true,
      calls: Math.floor(Math.random() * 180) + 12,
    })),
  );

  const toolRows = await db.select().from(tools);
  const agentRows = await db.insert(agents).values(
    AGENTS.map((a) => ({
      name: a.name,
      slug: a.slug,
      description: a.description,
      systemPrompt: a.prompt,
      tools: a.tools,
      permissions: a.permissions,
      modelId: modelRows.find((m) => m.name === a.model)?.id ?? null,
      status: a.status,
      runs: a.runs,
    })),
  ).returning();

  await db.insert(agentRuns).values([
    {
      agentId: agentRows.find((a) => a.slug === "research")!.id,
      task: "Свести ограничения RTX 3050 в один документ",
      status: "done",
      steps: ["поиск по базе: 4 фрагмента", "чтение hardware-rtx3050.txt", "сводка: 6 пунктов", "запись в knowledge"],
      tokens: 2140,
      finishedAt: new Date(Date.now() - 1000 * 60 * 42),
    },
    {
      agentId: agentRows.find((a) => a.slug === "coding")!.id,
      task: "Реализовать идемпотентный dispatch для очереди задач",
      status: "running",
      steps: ["разбор контракта TaskEnvelope", "черновик dispatch()", "проверка типов"],
      tokens: 1380,
    },
    {
      agentId: agentRows.find((a) => a.slug === "knowledge")!.id,
      task: "Извлечь факты из диалогов за сегодня",
      status: "running",
      steps: ["3 диалога в очереди", "извлечено 5 кандидатов", "проверка дубликатов"],
      tokens: 760,
    },
  ]);

  await db.insert(plugins).values(PLUGINS.map((p) => ({ ...p })));

  /* runtime */
  await db.insert(services).values(
    SERVICES.map((s) => ({
      name: s.name,
      label: s.label,
      status: s.status,
      pid: 4000 + Math.floor(Math.random() * 900),
      uptimeSec: Math.floor(3600 * 6 + Math.random() * 900),
      heartbeat: new Date(),
      queueDepth: s.queue,
    })),
  );

  await db.insert(tasks).values(
    TASKS.map(([kind, title, priority, status, service]) => ({
      kind,
      title,
      priority,
      status,
      service,
    })),
  );

  await db.insert(settings).values([
    { key: "host.bind", value: "127.0.0.1" },
    { key: "host.port", value: 3000 },
    { key: "privacy.exposeLan", value: false },
    { key: "privacy.confirmDangerous", value: true },
    { key: "privacy.redactLogs", value: true },
    { key: "runtime.autostart", value: true },
    { key: "runtime.backupCron", value: "0 4 * * *" },
    { key: "memory.blockedTypes", value: [] },
    { key: "memory.horizonDays", value: 90 },
    { key: "chat.stream", value: "sse" },
  ]);

  /* conversations — parent row first, then its messages */
  for (const conv of SAMPLE_CONVOS) {
    const convId = crypto.randomUUID();
    const ids: string[] = [];
    await db.insert(conversations).values({
      id: convId,
      title: conv.title,
      messageCount: conv.msgs.length,
      updatedAt: new Date(Date.now() - Math.random() * 1000 * 60 * 60 * 20),
    });
    for (const m of conv.msgs) {
      const id = crypto.randomUUID();
      ids.push(id);
      await db.insert(messages).values({
        id,
        conversationId: convId,
        role: m.role,
        content: m.content,
        modelId: m.role === "assistant" ? m.modelId ?? null : null,
        tokensIn: estimateTokens(m.content),
        tokensOut: m.role === "assistant" ? estimateTokens(m.content) : 0,
        latencyMs: m.role === "assistant" ? 1400 + Math.floor(Math.random() * 1800) : 0,
        sources: "sources" in m ? m.sources : [],
        memoryIds: [],
        status: "complete",
      });
    }
    void ids;
  }

  void toolRows;
  void sql;
  void eq;

  return { seeded: true };
}
