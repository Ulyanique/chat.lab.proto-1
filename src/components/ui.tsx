"use client";

import type { ReactNode } from "react";

/* ── silkscreen label ─────────────────────────────────────────────── */
export function Silk({
  children,
  className = "",
  tone = "dim",
}: {
  children: ReactNode;
  className?: string;
  tone?: "dim" | "amber" | "ink";
}) {
  const color =
    tone === "amber" ? "text-amberdk" : tone === "ink" ? "text-ink2" : "text-ink3";
  return <span className={`silk ${color} ${className}`}>{children}</span>;
}

/* ── LED ──────────────────────────────────────────────────────────── */
export function Led({
  state = "on",
  pulse = false,
}: {
  state?: "on" | "amber" | "off" | "err";
  pulse?: boolean;
}) {
  const cls =
    state === "on"
      ? "led-on"
      : state === "amber"
        ? "led-amber"
        : state === "err"
          ? "led-err"
          : "led-off";
  return <span className={`led ${cls} ${pulse ? "led-pulse" : ""}`} aria-hidden />;
}

/* ── segmented bargraph (the console's signature readout) ─────────── */
export function SegBar({
  value,
  max = 100,
  segments = 22,
  tone = "amber",
  className = "",
}: {
  value: number;
  max?: number;
  segments?: number;
  tone?: "amber" | "ok" | "err" | "ink";
  className?: string;
}) {
  const ratio = Math.max(0, Math.min(1, value / max));
  const lit = Math.round(ratio * segments);
  const color =
    tone === "ok"
      ? "bg-ok shadow-[0_0_5px_rgba(79,208,138,.55)]"
      : tone === "err"
        ? "bg-err shadow-[0_0_5px_rgba(229,72,77,.55)]"
        : tone === "ink"
          ? "bg-ink2"
          : "bg-amber shadow-[0_0_5px_rgba(240,169,59,.5)]";

  return (
    <div
      className={`flex h-[7px] gap-[2px] ${className}`}
      role="meter"
      aria-valuenow={Math.round(value)}
      aria-valuemin={0}
      aria-valuemax={max}
    >
      {Array.from({ length: segments }, (_, i) => (
        <span
          key={i}
          className={`h-full flex-1 rounded-[1px] transition-all duration-[400ms] ease-[cubic-bezier(.2,0,0,1)] ${
            i < lit ? color : "bg-[#1e2226]"
          }`}
          style={{ transitionDelay: `${i * 8}ms` }}
        />
      ))}
    </div>
  );
}

/* ── numeric readout ──────────────────────────────────────────────── */
export function Readout({
  label,
  value,
  unit,
  tone = "ink",
}: {
  label: string;
  value: string | number;
  unit?: string;
  tone?: "ink" | "amber" | "ok" | "err";
}) {
  const c =
    tone === "amber"
      ? "text-amber"
      : tone === "ok"
        ? "text-ok"
        : tone === "err"
          ? "text-err"
          : "text-ink";
  return (
    <div className="min-w-0">
      <Silk>{label}</Silk>
      <div className={`mt-1 font-mono text-[15px] leading-none tabular-nums ${c}`}>
        {value}
        {unit ? <span className="ml-[3px] text-[10px] text-ink3">{unit}</span> : null}
      </div>
    </div>
  );
}

/* ── panel: flush-mounted faceplate, never a floating card ────────── */
export function Panel({
  title,
  right,
  children,
  className = "",
  bodyClass = "",
}: {
  title?: ReactNode;
  right?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClass?: string;
}) {
  return (
    <section
      className={`border border-seam bg-face/70 backdrop-blur-[1px] ${className}`}
    >
      {title ? (
        <header className="flex h-8 items-center justify-between gap-3 border-b border-seam bg-[#131619] px-3">
          <Silk tone="ink">{title}</Silk>
          {right}
        </header>
      ) : null}
      <div className={bodyClass}>{children}</div>
    </section>
  );
}

/* ── buttons ──────────────────────────────────────────────────────── */
export function Btn({
  children,
  onClick,
  variant = "ghost",
  active = false,
  disabled = false,
  title,
  className = "",
  type = "button",
}: {
  children: ReactNode;
  onClick?: () => void;
  variant?: "ghost" | "solid" | "danger";
  active?: boolean;
  disabled?: boolean;
  title?: string;
  className?: string;
  type?: "button" | "submit";
}) {
  const base =
    "t inline-flex h-7 items-center justify-center gap-1.5 border px-2.5 text-[11px] font-medium select-none disabled:opacity-40 disabled:pointer-events-none";
  const styles =
    variant === "solid"
      ? "border-amberdk bg-amberdk/90 text-[#14100a] hover:bg-amber"
      : variant === "danger"
        ? "border-[#4a2427] bg-[#241315] text-err hover:border-err"
        : active
          ? "border-amberdk/70 bg-amberdk/12 text-amber"
          : "border-seam bg-[#14171a] text-ink2 hover:border-seam-2 hover:text-ink";
  return (
    <button
      type={type}
      title={title}
      onClick={onClick}
      disabled={disabled}
      className={`${base} ${styles} ${className}`}
    >
      {children}
    </button>
  );
}

/* ── chip ─────────────────────────────────────────────────────────── */
export function Chip({
  children,
  tone = "dim",
}: {
  children: ReactNode;
  tone?: "dim" | "amber" | "ok" | "err";
}) {
  const map = {
    dim: "border-seam text-ink3",
    amber: "border-amberdk/50 text-amber bg-amberdk/8",
    ok: "border-ok/40 text-ok bg-ok/8",
    err: "border-err/40 text-err bg-err/8",
  } as const;
  return (
    <span
      className={`inline-flex h-[17px] items-center border px-1.5 font-mono text-[9.5px] tracking-wide uppercase ${map[tone]}`}
    >
      {children}
    </span>
  );
}

/* ── table primitives ─────────────────────────────────────────────── */
export function Th({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <th
      className={`silk border-b border-seam px-3 py-1.5 text-left font-medium text-ink3 ${className}`}
    >
      {children}
    </th>
  );
}

export function Td({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return <td className={`px-3 py-2 align-middle ${className}`}>{children}</td>;
}

export function Bar({
  label,
  value,
  max,
  display,
  tone = "amber",
}: {
  label: string;
  value: number;
  max: number;
  display: string;
  tone?: "amber" | "ok" | "err" | "ink";
}) {
  return (
    <div>
      <div className="mb-1.5 flex items-baseline justify-between">
        <Silk>{label}</Silk>
        <span className="font-mono text-[11px] tabular-nums text-ink2">{display}</span>
      </div>
      <SegBar value={value} max={max} tone={tone} segments={26} />
    </div>
  );
}
