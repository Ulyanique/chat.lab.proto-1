"use client";

import { useEffect, useState, type ReactNode } from "react";
import {
  Brain,
  Bot,
  Cpu,
  Database,
  GraduationCap,
  Menu,
  MessageSquare,
  Minus,
  Plus,
  Settings as SettingsIcon,
  SquareActivity,
} from "lucide-react";
import { useCore, type View } from "@/lib/store";
import { api, fmtUptime } from "@/lib/api";
import { Led, Silk } from "@/components/ui";

const NAV: Array<{ id: View; icon: typeof MessageSquare; label: string }> = [
  { id: "chat", icon: MessageSquare, label: "Chat" },
  { id: "models", icon: Cpu, label: "Models" },
  { id: "memory", icon: Brain, label: "Memory" },
  { id: "knowledge", icon: Database, label: "Knowledge" },
  { id: "learning", icon: GraduationCap, label: "Learning" },
  { id: "agents", icon: Bot, label: "Agents" },
  { id: "system", icon: SquareActivity, label: "System" },
  { id: "settings", icon: SettingsIcon, label: "Settings" },
];

interface Status {
  online: boolean;
  demoMode: boolean;
  version: string;
  uptimeSec: number;
  primaryModel: { name: string; family: string; quantization: string } | null;
  counts: Record<string, number>;
  telemetry: {
    cpuPct: number;
    gpuPct: number;
    ramUsedMb: number;
    ramTotalMb: number;
    vramUsedMb: number;
    vramTotalMb: number;
    tokPerSec: number;
    tokensTotal: number;
    powerW: number;
    tempC: number;
    diskGb: number;
  };
  services: Array<{
    id: string;
    name: string;
    label: string;
    status: string;
    pid: number | null;
    queueDepth: number;
    heartbeat: string | null;
  }>;
  queue: Array<{
    id: string;
    kind: string;
    title: string;
    priority: number;
    status: string;
    service: string | null;
  }>;
  recentErrors: Array<{ id: string; type: string; source: string; createdAt: string }>;
}

export function useStatus(pollMs = 3000) {
  const [status, setStatus] = useState<Status | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    const load = () =>
      api<Status>("/api/system/status")
        .then((s) => {
          if (alive) {
            setStatus(s);
            setError(null);
          }
        })
        .catch((e) => alive && setError(String(e.message ?? e)));
    load();
    const t = setInterval(load, pollMs);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [pollMs]);

  return { status, error };
}

/** Contextual rail + work area, owned by the active view. */
export function WorkArea({
  rail,
  children,
  railWidth = 260,
}: {
  rail?: ReactNode;
  children: ReactNode;
  railWidth?: number;
}) {
  const railOpen = useCore((s) => s.railOpen);
  return (
    <div className="flex min-h-0 flex-1">
      {rail !== undefined && railOpen ? (
        <aside
          className="hidden min-h-0 shrink-0 flex-col border-r border-seam bg-panel/80 md:flex"
          style={{ width: railWidth }}
        >
          {rail}
        </aside>
      ) : null}
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">{children}</div>
    </div>
  );
}

function NavRail() {
  const { view, setView } = useCore();
  const { status } = useStatus(5000);

  return (
    <nav className="flex w-[46px] shrink-0 flex-col items-center border-r border-seam bg-[#0c0e10] py-2">
      <button
        onClick={() => setView("chat")}
        title="Новый диалог"
        className="t mb-2 grid h-8 w-8 place-items-center border border-seam bg-[#14171a] text-ink3 hover:border-amberdk hover:text-amber"
      >
        <Plus size={14} />
      </button>

      <div className="flex flex-1 flex-col gap-0.5">
        {NAV.map(({ id, icon: Icon, label }) => {
          const active = view === id;
          return (
            <button
              key={id}
              onClick={() => setView(id)}
              title={label}
              aria-label={label}
              aria-current={active ? "page" : undefined}
              className={`t group relative grid h-9 w-9 place-items-center ${
                active
                  ? "bg-[#171b1e] text-amber"
                  : "text-ink3 hover:bg-[#131619] hover:text-ink"
              }`}
            >
              <span
                className={`rail-ind absolute left-0 top-1/2 h-5 w-[2px] -translate-y-1/2 bg-amber ${
                  active ? "opacity-100" : "opacity-0"
                }`}
              />
              <Icon size={15} strokeWidth={1.75} />
            </button>
          );
        })}
      </div>

      <div className="mt-2 flex flex-col items-center gap-1.5 border-t border-seam pt-2.5">
        <Led state={status?.online ? "on" : "err"} pulse />
        <span className="font-mono text-[8.5px] text-ink4">
          {status ? "ON" : "··"}
        </span>
      </div>
    </nav>
  );
}

function Header() {
  const { status } = useStatus(5000);
  const { railOpen, toggleRail } = useCore();

  return (
    <header className="flex h-9 shrink-0 items-center justify-between border-b border-seam bg-[#0c0e10] pl-2 pr-3">
      <div className="flex items-center gap-3">
        <button
          onClick={toggleRail}
          title="Боковая панель"
          className="t grid h-6 w-6 place-items-center text-ink3 hover:text-ink"
        >
          {railOpen ? <Minus size={13} /> : <Menu size={13} />}
        </button>
        <span className="font-display text-[12px] font-semibold tracking-[0.2em] text-ink">
          LOCAL AI CORE
        </span>
        <span className="hidden font-mono text-[10px] text-ink4 sm:inline">
          v{status?.version ?? "1.0.0"}
        </span>
        {status?.demoMode && (
          <span className="border border-amberdk/50 px-1 py-0.5 font-mono text-[8px] tracking-wider text-amber">
            DEMO · НЕ ОБУЧАЕТСЯ
          </span>
        )}
      </div>

      <div className="flex items-center gap-4">
        <span className="hidden font-mono text-[10px] text-ink3 md:inline">
          UPTIME {status ? fmtUptime(status.uptimeSec) : "—"}
        </span>
        <span className="flex items-center gap-1.5">
          <Led state={status?.online ? "on" : "err"} pulse />
          <span className="silk text-ok">
            {status?.online ? "SYSTEM ONLINE" : "CONNECTING"}
          </span>
        </span>
      </div>
    </header>
  );
}

function StatusCell({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex shrink-0 items-baseline gap-1.5 border-r border-seam px-3">
      <Silk>{label}</Silk>
      <span className="font-mono text-[10.5px] tabular-nums text-ink">{children}</span>
    </div>
  );
}

function StatusStrip() {
  const { status } = useStatus(2500);
  const generating = useCore((s) => s.generating);
  const t = status?.telemetry;

  return (
    <footer className="flex h-10 shrink-0 items-stretch overflow-x-auto border-t border-seam bg-[#0c0e10]">
      <div className="flex shrink-0 items-center gap-2 border-r border-seam px-3">
        <Led state={generating ? "amber" : "on"} pulse={generating} />
        <span className={`silk ${generating ? "text-amber" : "text-ink3"}`}>
          {generating ? "GENERATION" : "IDLE"}
        </span>
      </div>

      <StatusCell label="MODEL">
        <span className="max-w-[190px] truncate">
          {status?.primaryModel?.name ?? "не загружена"}
        </span>
      </StatusCell>
      <StatusCell label="MEMORY">
        <span className="text-ok">ON</span> · {status?.counts.memory ?? 0}
      </StatusCell>
      <StatusCell label="GPU">
        <span className={t && t.gpuPct > 5 ? "text-ok" : "text-ink3"}>
          {t && t.gpuPct > 5 ? "ACTIVE" : "IDLE"}
        </span>{" "}
        {t ? Math.round(t.gpuPct) : 0}%
      </StatusCell>
      <StatusCell label="VRAM">
        {t ? (t.vramUsedMb / 1024).toFixed(1) : 0}/
        {t ? (t.vramTotalMb / 1024).toFixed(1) : 0} GB
      </StatusCell>
      <StatusCell label="QUEUE">{status?.counts.tasks ?? 0}</StatusCell>
      <StatusCell label="TOK/S">
        {t ? t.tokPerSec.toFixed(1) : "0.0"}
      </StatusCell>

      <div className="ml-auto flex shrink-0 items-center gap-3 border-l border-seam px-3">
        <span className="font-mono text-[10px] text-ink4">
          127.0.0.1:3000 · LOCAL ONLY
        </span>
        <Silk>v1.0</Silk>
      </div>
    </footer>
  );
}

export function Shell({ children }: { children: ReactNode }) {
  return (
    <div className="relative z-[2] flex h-screen flex-col overflow-hidden bg-chassis">
      <Header />
      <div className="flex min-h-0 flex-1">
        <NavRail />
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">{children}</div>
      </div>
      <StatusStrip />
    </div>
  );
}
