"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  BellRing,
  FileCheck2,
  KeyRound,
  Loader2,
  MapPin,
  MousePointerClick,
  Navigation,
  RefreshCw,
  ScrollText,
  Smartphone,
  X,
} from "lucide-react";
import { secondaryBtn } from "../ride-groups/ui";

interface LogRow {
  id: string;
  at: number;
  category: string;
  action: string;
  label: string;
  detail: string;
  source: string;
  userAgent: string;
}

const CATEGORIES: { id: string; label: string }[] = [
  { id: "", label: "Minden" },
  { id: "auth", label: "Belépés" },
  { id: "trip", label: "Fuvarok" },
  { id: "waybill", label: "Menetlevél" },
  { id: "navigation", label: "Oldalváltás" },
  { id: "click", label: "Kattintások" },
  { id: "alarm", label: "Jelzések" },
  { id: "session", label: "App megnyitás" },
];

function categoryMeta(category: string, action: string) {
  const failed = /unknown|wrong|denied|disabled|blocked/.test(action);
  switch (category) {
    case "auth":
      return { icon: KeyRound, tone: failed ? "bg-rose-100 text-rose-700" : "bg-emerald-100 text-emerald-700", name: "Belépés" };
    case "trip":
      return { icon: MapPin, tone: "bg-blue-100 text-blue-700", name: "Fuvar" };
    case "waybill":
      return { icon: FileCheck2, tone: "bg-amber-100 text-amber-700", name: "Menetlevél" };
    case "navigation":
      return { icon: Navigation, tone: "bg-indigo-100 text-indigo-700", name: "Oldalváltás" };
    case "alarm":
      return { icon: BellRing, tone: "bg-orange-100 text-orange-700", name: "Jelzés" };
    case "session":
      return { icon: Smartphone, tone: "bg-slate-200 text-slate-700", name: "App" };
    default:
      return { icon: MousePointerClick, tone: "bg-slate-100 text-slate-600", name: "Kattintás" };
  }
}

/** Böngésző / eszköz rövid, olvasható neve a user-agentből. */
function deviceOf(ua: string): string {
  if (!ua) return "";
  const os = /iPhone/.test(ua) ? "iPhone" : /iPad/.test(ua) ? "iPad" : /Android/.test(ua) ? "Android" : /Mac OS X/.test(ua) ? "Mac" : /Windows/.test(ua) ? "Windows" : "";
  const browser = /Edg\//.test(ua) ? "Edge" : /CriOS|Chrome\//.test(ua) ? "Chrome" : /FxiOS|Firefox\//.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : "";
  return [os, browser].filter(Boolean).join(" · ");
}

const dayFmt = new Intl.DateTimeFormat("hu-HU", { year: "numeric", month: "long", day: "numeric", weekday: "long" });
const timeFmt = new Intl.DateTimeFormat("hu-HU", { hour: "2-digit", minute: "2-digit", second: "2-digit" });

export default function DriverLogsModal({
  driver,
  onClose,
}: {
  driver: { id: string; name: string; email: string };
  onClose: () => void;
}) {
  const [logs, setLogs] = useState<LogRow[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [category, setCategory] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const requestSeq = useRef(0);

  const fetchLogs = useCallback(
    async (after?: LogRow) => {
      const seq = ++requestSeq.current;
      try {
        const qs = new URLSearchParams({ driverId: driver.id, limit: "200" });
        if (category) qs.set("category", category);
        if (after) {
          qs.set("before", String(after.at));
          qs.set("beforeId", after.id);
        }
        const res = await fetch(`/api/driver-app/logs?${qs.toString()}`, { cache: "no-store" });
        const json = await res.json().catch(() => ({}));
        if (seq !== requestSeq.current) return; // közben másik szűrőre váltott
        if (!res.ok) throw new Error(json?.error || "Hiba történt");
        setLogs((prev) => (after ? [...prev, ...(json.logs as LogRow[])] : (json.logs as LogRow[])));
        setHasMore(json.hasMore === true);
        setError(null);
      } catch (e) {
        if (seq !== requestSeq.current) return;
        setError(e instanceof Error ? e.message : "Hiba történt");
      } finally {
        if (seq === requestSeq.current) setLoading(false);
      }
    },
    [driver.id, category]
  );

  useEffect(() => {
    const t = setTimeout(() => void fetchLogs(), 0);
    return () => clearTimeout(t);
  }, [fetchLogs]);

  const grouped = useMemo(() => {
    const map = new Map<string, LogRow[]>();
    for (const row of logs) {
      const key = dayFmt.format(new Date(row.at));
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(row);
    }
    return [...map.entries()];
  }, [logs]);

  return (
    <div className="fixed inset-0 z-[300] flex items-end justify-center bg-slate-900/50 p-0 backdrop-blur-sm sm:items-center sm:p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`${driver.name} – Sofőr app napló`}
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[94dvh] w-full flex-col overflow-hidden rounded-t-3xl border border-slate-200 bg-white shadow-2xl sm:max-w-3xl sm:rounded-3xl"
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-5 py-4">
          <div className="min-w-0">
            <h2 className="flex items-center gap-2 font-serif text-xl font-bold tracking-tight text-slate-900">
              <ScrollText className="h-5 w-5 text-indigo-600" /> {driver.name} – napló
            </h2>
            <p className="truncate text-xs font-medium text-slate-500">
              Minden, amit a Sofőr appban csinált · {driver.email}
            </p>
          </div>
          <div className="flex shrink-0 gap-2">
            <button
              type="button"
              className={secondaryBtn}
              onClick={() => {
                setLoading(true);
                void fetchLogs();
              }}
              aria-label="Frissítés"
            >
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
            </button>
            <button type="button" className={secondaryBtn} onClick={onClose} aria-label="Bezárás">
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex gap-2 overflow-x-auto border-b border-slate-100 px-5 py-3">
          {CATEGORIES.map((c) => (
            <button
              key={c.id || "all"}
              type="button"
              onClick={() => {
                if (c.id === category) return;
                setLoading(true);
                setLogs([]);
                setCategory(c.id);
              }}
              className={`shrink-0 rounded-full border px-3 py-1.5 text-[11px] font-black uppercase tracking-wider transition ${
                category === c.id
                  ? "border-slate-900 bg-slate-900 text-white"
                  : "border-slate-200 bg-white text-slate-600 hover:border-slate-300"
              }`}
            >
              {c.label}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4">
          {error && <div className="mb-3 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-bold text-rose-700">{error}</div>}
          {loading && logs.length === 0 ? (
            <div className="flex justify-center py-16">
              <Loader2 className="h-7 w-7 animate-spin text-slate-400" />
            </div>
          ) : logs.length === 0 ? (
            <div className="py-16 text-center text-sm font-medium text-slate-500">
              Még nincs naplózott tevékenység ennél a sofőrnél.
            </div>
          ) : (
            <div className="space-y-6">
              {grouped.map(([day, rows]) => (
                <div key={day}>
                  <div className="sticky top-0 z-10 -mx-1 mb-2 bg-white/95 px-1 py-1 text-[11px] font-black uppercase tracking-[0.18em] text-slate-400 backdrop-blur">
                    {day} · {rows.length} esemény
                  </div>
                  <ol className="space-y-1.5">
                    {rows.map((row) => {
                      const meta = categoryMeta(row.category, row.action);
                      const Icon = meta.icon;
                      const device = deviceOf(row.userAgent);
                      return (
                        <li key={row.id} className="flex items-start gap-3 rounded-2xl border border-slate-100 bg-slate-50/60 px-3 py-2.5">
                          <span className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${meta.tone}`}>
                            <Icon className="h-4 w-4" />
                          </span>
                          <div className="min-w-0 flex-1">
                            <p className="text-[13.5px] font-bold leading-snug text-slate-900 [overflow-wrap:anywhere]">{row.label}</p>
                            {row.detail && (
                              <p className="mt-0.5 text-[12px] font-medium leading-snug text-slate-500 [overflow-wrap:anywhere]">{row.detail}</p>
                            )}
                            <p className="mt-1 text-[10.5px] font-bold uppercase tracking-wider text-slate-400">
                              {meta.name}
                              {device ? ` · ${device}` : ""}
                            </p>
                          </div>
                          <time className="shrink-0 pt-0.5 text-[12px] font-black tabular-nums text-slate-600">
                            {timeFmt.format(new Date(row.at))}
                          </time>
                        </li>
                      );
                    })}
                  </ol>
                </div>
              ))}
              {hasMore && (
                <div className="flex justify-center pb-2">
                  <button type="button" className={secondaryBtn} onClick={() => void fetchLogs(logs[logs.length - 1])}>
                    Régebbi események betöltése
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
