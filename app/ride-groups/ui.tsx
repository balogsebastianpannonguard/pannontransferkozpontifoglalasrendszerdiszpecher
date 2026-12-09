"use client";

import { useCallback, useRef, useState } from "react";
import { AlertTriangle, Info, Link2, Route, Users2 } from "lucide-react";
import type { GroupWarning, RideGroupKind } from "@/lib/ride-groups-shared";
import { RIDE_GROUP_KIND_SHORT } from "@/lib/ride-groups-shared";
import { formatPrice } from "@/lib/currency";

export const HUN_MONTHS = [
  "január", "február", "március", "április", "május", "június",
  "július", "augusztus", "szeptember", "október", "november", "december",
];
const HUN_WEEKDAYS = ["vasárnap", "hétfő", "kedd", "szerda", "csütörtök", "péntek", "szombat"];

export function formatHuDay(date: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(date || "");
  if (!m) return date || "–";
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return `${m[1]}. ${HUN_MONTHS[d.getMonth()]} ${d.getDate()}., ${HUN_WEEKDAYS[d.getDay()]}`;
}

export function todayKey(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function shiftDay(date: string, days: number): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(date || "");
  const base = m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : new Date();
  base.setDate(base.getDate() + days);
  return `${base.getFullYear()}-${String(base.getMonth() + 1).padStart(2, "0")}-${String(base.getDate()).padStart(2, "0")}`;
}

export function formatTs(ts?: number): string {
  if (!ts) return "–";
  const d = new Date(ts);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}. ${p(d.getMonth() + 1)}. ${p(d.getDate())}. ${p(d.getHours())}:${p(d.getMinutes())}`;
}

export function formatPriceTotals(totals: Record<string, number>): string {
  const entries = Object.entries(totals);
  if (entries.length === 0) return "–";
  return entries.map(([cur, amount]) => formatPrice(amount, cur)).join(" + ");
}

export function KindBadge({ kind, size = "md" }: { kind: RideGroupKind; size?: "sm" | "md" }) {
  const Icon = kind === "chain" ? Route : Users2;
  const tone =
    kind === "chain"
      ? "border-sky-200 bg-sky-50 text-sky-700"
      : "border-violet-200 bg-violet-50 text-violet-700";
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border font-black uppercase tracking-wider ${tone} ${
        size === "sm" ? "px-2 py-0.5 text-[9.5px]" : "px-2.5 py-1 text-[10.5px]"
      }`}
    >
      <Icon className={size === "sm" ? "h-3 w-3" : "h-3.5 w-3.5"} />
      {RIDE_GROUP_KIND_SHORT[kind]}
    </span>
  );
}

export function GroupCodeChip({ code }: { code: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-2.5 py-1 font-mono text-[11px] font-black tracking-wider text-indigo-700">
      <Link2 className="h-3.5 w-3.5" />
      {code}
    </span>
  );
}

export function WarningList({
  warnings,
  emptyText,
  compact = false,
}: {
  warnings: GroupWarning[];
  emptyText?: string;
  compact?: boolean;
}) {
  if (warnings.length === 0) {
    return emptyText ? (
      <div className="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-800">{emptyText}</div>
    ) : null;
  }
  const sorted = [...warnings].sort((a, b) => (a.level === b.level ? 0 : a.level === "warning" ? -1 : 1));
  return (
    <ul className={compact ? "space-y-1.5" : "space-y-2"}>
      {sorted.map((w) => (
        <li
          key={`${w.code}-${w.message}`}
          className={`flex items-start gap-2.5 rounded-2xl border ${compact ? "px-3 py-2 text-[12.5px]" : "px-4 py-3 text-sm"} font-semibold leading-snug ${
            w.level === "warning" ? "border-amber-200 bg-amber-50 text-amber-900" : "border-slate-200 bg-slate-50 text-slate-600"
          }`}
        >
          {w.level === "warning" ? (
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
          ) : (
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
          )}
          <span>{w.message}</span>
        </li>
      ))}
    </ul>
  );
}

export const cardClass = "rounded-3xl border border-slate-200/80 bg-white shadow-xl shadow-slate-900/[0.04]";
export const labelClass = "text-[10px] font-black uppercase tracking-[0.18em] text-slate-400";
export const inputClass =
  "w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-semibold text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-indigo-400 focus:ring-4 focus:ring-indigo-100";
export const primaryBtn =
  "inline-flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-indigo-600 to-violet-600 px-4 py-2.5 text-xs font-black uppercase tracking-wider text-white shadow-lg shadow-indigo-600/25 transition hover:-translate-y-0.5 hover:shadow-xl disabled:pointer-events-none disabled:opacity-50";
export const secondaryBtn =
  "inline-flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-black uppercase tracking-wider text-slate-700 shadow-sm transition hover:bg-slate-50 hover:shadow-md disabled:pointer-events-none disabled:opacity-50";
export const dangerBtn =
  "inline-flex items-center justify-center gap-2 rounded-2xl border border-rose-200 bg-white px-4 py-2.5 text-xs font-black uppercase tracking-wider text-rose-600 shadow-sm transition hover:bg-rose-50 disabled:pointer-events-none disabled:opacity-50";

export function PageShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-dvh bg-gradient-to-br from-slate-50 via-indigo-50/30 to-violet-50/40 text-slate-900 antialiased">
      <div className="mx-auto w-full max-w-6xl px-4 pb-24 pt-[max(1.25rem,env(safe-area-inset-top))] sm:px-6">{children}</div>
    </div>
  );
}

export function Modal({
  open,
  onClose,
  title,
  children,
  wide = false,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  wide?: boolean;
}) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[300] flex items-end justify-center bg-slate-900/40 p-0 backdrop-blur-sm sm:items-center sm:p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
        className={`max-h-[92dvh] w-full overflow-y-auto rounded-t-3xl border border-slate-200 bg-white p-5 shadow-2xl sm:rounded-3xl sm:p-6 ${wide ? "sm:max-w-3xl" : "sm:max-w-lg"}`}
      >
        <h2 className="mb-4 font-serif text-xl font-bold tracking-tight text-slate-900">{title}</h2>
        {children}
      </div>
    </div>
  );
}

export interface ToastItem {
  id: number;
  kind: "success" | "error" | "info";
  title: string;
  text?: string;
}

export function Toasts({ items, onDismiss }: { items: ToastItem[]; onDismiss: (id: number) => void }) {
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-4 z-[400] flex flex-col items-center gap-2 px-4">
      {items.map((t) => (
        <button
          key={t.id}
          onClick={() => onDismiss(t.id)}
          className={`pointer-events-auto w-full max-w-md rounded-2xl border px-4 py-3 text-left shadow-xl ${
            t.kind === "success"
              ? "border-emerald-200 bg-emerald-50 text-emerald-900"
              : t.kind === "error"
                ? "border-rose-200 bg-rose-50 text-rose-900"
                : "border-indigo-200 bg-indigo-50 text-indigo-900"
          }`}
        >
          <div className="text-sm font-black">{t.title}</div>
          {t.text && <div className="mt-0.5 text-[13px] font-medium leading-snug opacity-90">{t.text}</div>}
        </button>
      ))}
    </div>
  );
}

export function useToasts() {
  const [items, setItems] = useState<ToastItem[]>([]);
  const counter = useRef(0);
  const dismiss = useCallback((id: number) => setItems((prev) => prev.filter((t) => t.id !== id)), []);
  const push = useCallback(
    (kind: ToastItem["kind"], title: string, text?: string) => {
      const id = ++counter.current;
      setItems((prev) => [...prev.slice(-3), { id, kind, title, text }]);
      window.setTimeout(() => dismiss(id), kind === "error" ? 9000 : 5000);
    },
    [dismiss]
  );
  return { items, push, dismiss };
}
