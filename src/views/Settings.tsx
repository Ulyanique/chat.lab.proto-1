"use client";

import { useEffect, useState } from "react";
import { HardDriveDownload, ShieldCheck } from "lucide-react";
import { WorkArea } from "@/components/Shell";
import { Btn, Chip, Led, Panel, Silk } from "@/components/ui";
import { api } from "@/lib/api";

interface Setting {
  key: string;
  value: unknown;
}
interface Plugin {
  id: string;
  slug: string;
  name: string;
  version: string;
  description: string;
  permissions: string[];
  entrypoint: string;
  status: string;
}

const GROUPS: Array<{ id: string; label: string; hint: string }> = [
  { id: "host", label: "Сеть и хост", hint: "привязка API и доступ" },
  { id: "privacy", label: "Приватность", hint: "контроль данных и подтверждения" },
  { id: "runtime", label: "Автономность", hint: "автозапуск и резервные копии" },
  { id: "memory", label: "Память", hint: "горизонт и ограничения" },
  { id: "plugins", label: "Плагины", hint: "модули расширения" },
];

export function SettingsView() {
  const [settings, setSettings] = useState<Setting[]>([]);
  const [plugins, setPlugins] = useState<Plugin[]>([]);
  const [group, setGroup] = useState("host");
  const [saved, setSaved] = useState<string | null>(null);

  async function load() {
    const [s, t] = await Promise.all([
      api<{ settings: Setting[] }>("/api/settings"),
      api<{ plugins: Plugin[] }>("/api/tools"),
    ]);
    setSettings(s.settings);
    setPlugins(t.plugins);
  }

  useEffect(() => {
    void load();
  }, []);

  async function put(key: string, value: unknown) {
    await api("/api/settings", { method: "PATCH", body: JSON.stringify({ key, value }) });
    await load();
    setSaved(key);
    setTimeout(() => setSaved(null), 1600);
  }

  const get = (key: string) => settings.find((s) => s.key === key)?.value;
  const bool = (key: string, fallback = false) => {
    const v = get(key);
    return typeof v === "boolean" ? v : fallback;
  };

  const rail = (
    <>
      <div className="border-b border-seam px-3 py-2">
        <Silk tone="ink">Configuration</Silk>
      </div>
      <div>
        {GROUPS.map((g) => (
          <button
            key={g.id}
            onClick={() => setGroup(g.id)}
            className={`t block w-full border-l-2 px-3 py-2 text-left ${
              group === g.id ? "border-amber bg-[#15191c]" : "border-transparent hover:bg-[#121517]"
            }`}
          >
            <span className="block text-[12.5px] text-ink">{g.label}</span>
            <span className="block text-[10.5px] text-ink4">{g.hint}</span>
          </button>
        ))}
      </div>
      <div className="mt-auto border-t border-seam px-3 py-2">
        <Silk>Конфигурация</Silk>
        <div className="mt-1 font-mono text-[10px] text-ink2">.env · production</div>
        <p className="mt-1.5 text-[10.5px] leading-[1.5] text-ink4">
          Секреты хранятся в переменных окружения и не попадают в исходный код.
        </p>
      </div>
    </>
  );

  return (
    <WorkArea rail={rail}>
      <div className="flex h-9 shrink-0 items-center gap-2.5 border-b border-seam bg-panel/70 px-4">
        <Silk tone="amber">SETTINGS</Silk>
        <span className="font-mono text-[10px] text-ink4">
          {settings.length} параметров · {plugins.length} плагинов
        </span>
        {saved && <Chip tone="ok">СОХРАНЕНО · {saved}</Chip>}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-4">
        <div className="grid gap-4 xl:grid-cols-2">
          {group === "plugins" ? (
            <Panel title="Plugin architecture" className="xl:col-span-2">
              <ul>
                {plugins.map((p) => (
                  <li key={p.id} className="border-b border-seam/60 px-3 py-2.5 last:border-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <Led
                        state={p.status === "installed" ? "on" : p.status === "disabled" ? "off" : "err"}
                      />
                      <span className="text-[13.5px] text-ink">{p.name}</span>
                      <span className="font-mono text-[11px] text-amberdk">{p.slug}</span>
                      <Chip>v{p.version}</Chip>
                      <Chip
                        tone={p.status === "installed" ? "ok" : p.status === "incompatible" ? "err" : "dim"}
                      >
                        {p.status}
                      </Chip>
                      <span className="ml-auto font-mono text-[10px] text-ink4">{p.entrypoint}</span>
                    </div>
                    <p className="mt-1 text-[12.5px] text-ink2">{p.description}</p>
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {p.permissions.map((perm) => (
                        <Chip key={perm} tone={perm === "network" ? "err" : "dim"}>
                          {perm}
                        </Chip>
                      ))}
                      {p.status === "incompatible" && (
                        <span className="text-[11px] text-err">
                          несовместим с контрактом v1 — обновление отклонено
                        </span>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
              <div className="border-t border-seam px-3 py-2.5 text-[11.5px] leading-[1.6] text-ink3">
                Каждый плагин содержит manifest.json, config.schema.json и точку входа.
                Подключение, отключение, версионирование и проверка совместимости —
                независимы от AI Core.
              </div>
            </Panel>
          ) : (
            <>
              <Panel title={GROUPS.find((g) => g.id === group)?.label ?? ""}>
                <div className="divide-y divide-seam">
                  {group === "host" && (
                    <>
                      <ToggleRow
                        label="bind"
                        hint="Привязка API к localhost по умолчанию"
                        value="127.0.0.1:3000"
                        locked
                      />
                      <ToggleRow
                        label="exposeLan"
                        hint="Открыть доступ из локальной сети (требует явного включения)"
                        value={bool("privacy.exposeLan")}
                        onChange={(v) => void put("privacy.exposeLan", v)}
                      />
                      <ToggleRow
                        label="stream"
                        hint="Транспорт потоковой генерации"
                        value={String(get("chat.stream") ?? "sse")}
                        locked
                      />
                    </>
                  )}

                  {group === "privacy" && (
                    <>
                      <ToggleRow
                        label="confirmDangerous"
                        hint="Подтверждать опасные операции файловой системы и запуска команд"
                        value={bool("privacy.confirmDangerous", true)}
                        onChange={(v) => void put("privacy.confirmDangerous", v)}
                      />
                      <ToggleRow
                        label="redactLogs"
                        hint="Обезличивать содержимое диалогов в журнале"
                        value={bool("privacy.redactLogs", true)}
                        onChange={(v) => void put("privacy.redactLogs", v)}
                      />
                      <ToggleRow
                        label="offline"
                        hint="Интернет не требуется для чата, памяти, RAG, агентов и мониторинга"
                        value="always on"
                        locked
                      />
                    </>
                  )}

                  {group === "runtime" && (
                    <>
                      <ToggleRow
                        label="autostart"
                        hint="Запускать ядро вместе с Windows"
                        value={bool("runtime.autostart", true)}
                        onChange={(v) => void put("runtime.autostart", v)}
                      />
                      <ToggleRow
                        label="backupCron"
                        hint="Расписание резервного копирования базы"
                        value={String(get("runtime.backupCron") ?? "0 4 * * *")}
                        locked
                      />
                      <ToggleRow
                        label="recovery"
                        hint="Автовосстановление служб после аварийного завершения"
                        value="enabled"
                        locked
                      />
                    </>
                  )}

                  {group === "memory" && (
                    <>
                      <ToggleRow
                        label="horizonDays"
                        hint="Горизонт устаревания записей без закрепления"
                        value={`${Number(get("memory.horizonDays") ?? 90)} дней`}
                        locked
                      />
                      <ToggleRow
                        label="blockedTypes"
                        hint="Типы памяти, запрещённые к сохранению"
                        value={
                          Array.isArray(get("memory.blockedTypes")) &&
                          (get("memory.blockedTypes") as string[]).length
                            ? (get("memory.blockedTypes") as string[]).join(", ")
                            : "нет ограничений"
                        }
                        locked
                      />
                    </>
                  )}
                </div>
              </Panel>

              <Panel title="Данные и безопасность">
                <div className="space-y-3 p-3">
                  <div className="flex items-start gap-2.5 border border-ok/30 bg-ok/6 p-2.5">
                    <ShieldCheck size={14} className="mt-0.5 shrink-0 text-ok" />
                    <p className="text-[12.5px] leading-[1.6] text-ink2">
                      Все данные — история, память, документы, датасеты — хранятся на этом
                      компьютере. Внешние сервисы не используются.
                    </p>
                  </div>

                  <div className="border border-seam p-2.5">
                    <Silk>Структура хранилища</Silk>
                    <pre className="mt-1.5 font-mono text-[11px] leading-[1.7] text-ink3">
{`data/
├── database/   postgres · drizzle
├── memory/     memory_records
├── knowledge/  documents + chunks
├── datasets/   версии датасетов
├── logs/       event bus + journal
└── models/     GGUF / safetensors`}
                    </pre>
                  </div>

                  <div className="flex gap-2">
                    <Btn variant="solid">
                      <HardDriveDownload size={11} /> СОЗДАТЬ РЕЗЕРВНУЮ КОПИЮ
                    </Btn>
                    <Btn>ПРОВЕРИТЬ ЦЕЛОСТНОСТЬ</Btn>
                  </div>
                </div>
              </Panel>
            </>
          )}
        </div>
      </div>
    </WorkArea>
  );
}

function ToggleRow({
  label,
  hint,
  value,
  onChange,
  locked = false,
}: {
  label: string;
  hint: string;
  value: boolean | string;
  onChange?: (v: boolean) => void;
  locked?: boolean;
}) {
  const isBool = typeof value === "boolean";
  return (
    <div className="flex items-center gap-4 px-3 py-3">
      <div className="min-w-0 flex-1">
        <div className="font-mono text-[12px] text-ink">{label}</div>
        <div className="mt-0.5 text-[11.5px] leading-[1.5] text-ink3">{hint}</div>
      </div>

      {isBool && onChange ? (
        <button
          onClick={() => onChange(!value)}
          className={`t h-[20px] w-10 shrink-0 border ${
            value ? "border-ok/60 bg-ok/20" : "border-seam bg-[#14171a]"
          }`}
          aria-pressed={value}
          aria-label={label}
        >
          <span
            className={`t block h-[16px] w-[16px] ${value ? "ml-[20px] bg-ok" : "ml-[1px] bg-ink4"}`}
          />
        </button>
      ) : (
        <span className="shrink-0 font-mono text-[11.5px] text-amber">
          {String(value)}
          {locked ? <span className="silk ml-2 text-ink4">FIXED</span> : null}
        </span>
      )}
    </div>
  );
}
