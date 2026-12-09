"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  BellRing,
  ChevronDown,
  Clock3,
  Download,
  FileCheck2,
  KeyRound,
  Loader2,
  LogIn,
  MapPin,
  MousePointerClick,
  Navigation,
  Radio,
  ScrollText,
  Search,
  ShieldAlert,
  Smartphone,
  TabletSmartphone,
  X,
} from "lucide-react";

/* ------------------------------------------------------------------ */
/*  Típusok                                                            */
/* ------------------------------------------------------------------ */

export interface LogsDriverOption {
  id: string;
  name: string;
  email: string;
  /** A sofőr párosított készülékei (készülékkulcs azonosító → megnevezés). */
  devices?: { id: string; label: string }[];
}

interface LogRow {
  id: string;
  at: number;
  category: string;
  action: string;
  label: string;
  detail: string;
  source: string;
  userAgent: string;
  driverId: string;
  driverName: string;
  driverEmail: string;
  ip: string;
  deviceKeyId: string;
}

interface Summary {
  lastActivityAt: number | null;
  today: number;
  logins7: number;
  failed7: number;
  trips7: number;
  waybills7: number;
  total: number;
}

interface DisplayRow {
  key: string;
  first: LogRow; // legújabb az összevont sorok közül
  count: number;
  oldestAt: number;
}

interface Visit {
  key: string;
  driverKey: string;
  driverName: string;
  startAt: number;
  endAt: number;
  device: string;
  /** A látogatás eseményeiben szereplő készülékkulcs azonosító (ha volt). */
  deviceKeyId: string;
  ip: string;
  rows: LogRow[]; // legújabb elöl
}

/* ------------------------------------------------------------------ */
/*  Megjelenítési segédek                                              */
/* ------------------------------------------------------------------ */

const CATEGORIES: { id: string; label: string }[] = [
  { id: "auth", label: "Belépés" },
  { id: "device", label: "Készülék" },
  { id: "trip", label: "Fuvarok" },
  { id: "waybill", label: "Menetlevél" },
  { id: "alarm", label: "Jelzések" },
  { id: "navigation", label: "Oldalváltás" },
  { id: "click", label: "Kattintások" },
  { id: "session", label: "App megnyitás" },
];

/** A „Lényeg” nézetben csak ezek látszanak (kattintások, oldalváltások nélkül). */
const KEY_CATEGORIES = new Set(["auth", "device", "trip", "waybill", "alarm"]);

const VISIT_GAP_MS = 10 * 60 * 1000;
const LIVE_INTERVAL_MS = 8000;
const VISIT_PREVIEW_ROWS = 30;

function isFailedAuth(row: LogRow) {
  return (
    (row.category === "auth" || row.category === "device") &&
    /unknown|wrong|denied|disabled|blocked|revoked|pair_failed/.test(row.action) &&
    row.source !== "admin"
  );
}

function metaOf(row: LogRow) {
  if (row.category === "device") {
    if (isFailedAuth(row)) {
      return { icon: ShieldAlert, dot: "bg-rose-500", chip: "bg-rose-100 text-rose-700", tint: "border-rose-200 bg-rose-50/80", name: "Készülék" };
    }
    return { icon: TabletSmartphone, dot: "bg-violet-500", chip: "bg-violet-100 text-violet-700", tint: "border-violet-200 bg-violet-50/70", name: "Készülék" };
  }
  if (row.category === "auth") {
    if (isFailedAuth(row)) {
      return { icon: ShieldAlert, dot: "bg-rose-500", chip: "bg-rose-100 text-rose-700", tint: "border-rose-200 bg-rose-50/80", name: "Belépés" };
    }
    return { icon: KeyRound, dot: "bg-emerald-500", chip: "bg-emerald-100 text-emerald-700", tint: "border-emerald-200 bg-emerald-50/70", name: "Belépés" };
  }
  switch (row.category) {
    case "trip":
      return { icon: MapPin, dot: "bg-blue-500", chip: "bg-blue-100 text-blue-700", tint: "border-blue-200 bg-blue-50/70", name: "Fuvar" };
    case "waybill":
      return { icon: FileCheck2, dot: "bg-amber-500", chip: "bg-amber-100 text-amber-700", tint: "border-amber-200 bg-amber-50/70", name: "Menetlevél" };
    case "alarm":
      return { icon: BellRing, dot: "bg-orange-500", chip: "bg-orange-100 text-orange-700", tint: "border-orange-200 bg-orange-50/70", name: "Jelzés" };
    case "navigation":
      return { icon: Navigation, dot: "bg-indigo-400", chip: "bg-indigo-100 text-indigo-700", tint: "", name: "Oldalváltás" };
    case "session":
      return { icon: Smartphone, dot: "bg-slate-400", chip: "bg-slate-200 text-slate-700", tint: "", name: "App" };
    default:
      return { icon: MousePointerClick, dot: "bg-slate-300", chip: "bg-slate-100 text-slate-600", tint: "", name: "Kattintás" };
  }
}

/** Böngésző / eszköz rövid, olvasható neve a user-agentből. */
function deviceOf(ua: string): string {
  if (!ua) return "";
  const os = /iPhone/.test(ua) ? "iPhone" : /iPad/.test(ua) ? "iPad" : /Android/.test(ua) ? "Android" : /Mac OS X/.test(ua) ? "Mac" : /Windows/.test(ua) ? "Windows" : "";
  const browser = /Edg\//.test(ua) ? "Edge" : /CriOS|Chrome\//.test(ua) ? "Chrome" : /FxiOS|Firefox\//.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : "";
  return [os, browser].filter(Boolean).join(" · ");
}

function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  return (parts[0][0] + (parts[1]?.[0] || "")).toUpperCase();
}

const dayFmt = new Intl.DateTimeFormat("hu-HU", { year: "numeric", month: "long", day: "numeric", weekday: "long" });
const timeFmt = new Intl.DateTimeFormat("hu-HU", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
const shortTimeFmt = new Intl.DateTimeFormat("hu-HU", { hour: "2-digit", minute: "2-digit" });
const fullFmt = new Intl.DateTimeFormat("hu-HU", { year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" });

function dayKeyOf(ts: number): string {
  const d = new Date(ts);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

function dayTitle(ts: number, now: number): string {
  const key = dayKeyOf(ts);
  const text = dayFmt.format(new Date(ts));
  if (key === dayKeyOf(now)) return `Ma · ${text}`;
  if (key === dayKeyOf(now - 86_400_000)) return `Tegnap · ${text}`;
  return text;
}

/** Rövid időpont a csempékhez: „ma 02:02”, „tegnap 14:30”, „12. 07. 09:15”. */
function shortStamp(ts: number, now: number): string {
  const time = shortTimeFmt.format(new Date(ts));
  if (dayKeyOf(ts) === dayKeyOf(now)) return `ma ${time}`;
  if (dayKeyOf(ts) === dayKeyOf(now - 86_400_000)) return `tegnap ${time}`;
  const d = new Date(ts);
  return `${String(d.getMonth() + 1).padStart(2, "0")}. ${String(d.getDate()).padStart(2, "0")}. ${time}`;
}

function relativeOf(ts: number, now: number): string {
  const diff = Math.max(0, now - ts);
  const sec = Math.floor(diff / 1000);
  if (sec < 45) return "most";
  const min = Math.floor(sec / 60);
  if (min < 1) return "1 perce";
  if (min < 60) return `${min} perce`;
  const hours = Math.floor(min / 60);
  if (hours < 24) return `${hours} órája`;
  const days = Math.floor(hours / 24);
  if (days === 1) return "tegnap";
  return `${days} napja`;
}

function durationOf(ms: number): string {
  const sec = Math.round(ms / 1000);
  if (sec < 60) return "1 percnél rövidebb";
  const min = Math.round(sec / 60);
  if (min < 60) return `${min} perc`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h} óra ${m} perc` : `${h} óra`;
}

/** „Gomb: „X”” → { verb: "Kattintott", text: "X" } – olvashatóbb megjelenítéshez. */
function splitLabel(row: LogRow): { prefix: string; text: string } {
  const m = /^(Gomb|Link): „([\s\S]*)”$/.exec(row.label);
  if (m) return { prefix: m[1] === "Link" ? "Megnyitotta" : "Rákattintott", text: m[2] };
  return { prefix: "", text: row.label };
}

/** A részlet darabjai: fuvarkód külön címkeként, linkek olvasható formában. */
function detailParts(detail: string): { code: string; parts: string[] } {
  let code = "";
  const parts: string[] = [];
  for (const raw of detail.split(" · ")) {
    const part = raw.trim();
    if (!part) continue;
    if (!code && /^#\S+$/.test(part)) {
      code = part;
    } else if (/^tel:/i.test(part)) {
      parts.push(`Telefonhívás: ${part.replace(/^tel:/i, "")}`);
    } else if (/^mailto:/i.test(part)) {
      parts.push(`E-mail: ${part.replace(/^mailto:/i, "")}`);
    } else if (/^https?:\/\//i.test(part)) {
      try {
        const url = new URL(part);
        parts.push(/maps|waze/i.test(url.hostname + url.pathname) ? "Térkép / navigáció megnyitása" : `Hivatkozás: ${url.hostname}`);
      } catch {
        parts.push(part);
      }
    } else {
      parts.push(part);
    }
  }
  return { code, parts };
}

function driverKeyOf(row: LogRow): string {
  return row.driverId || row.driverEmail || "ismeretlen";
}

function buildVisits(rows: LogRow[], nameOf: (row: LogRow) => string): Visit[] {
  // Időrendben (régi → új), sofőrönként: 10 percnél nagyobb szünet = új látogatás.
  const asc = [...rows].sort((a, b) => a.at - b.at);
  const open = new Map<string, Visit>();
  const visits: Visit[] = [];
  for (const row of asc) {
    const dk = driverKeyOf(row);
    let visit = open.get(dk);
    if (!visit || row.at - visit.endAt > VISIT_GAP_MS) {
      visit = { key: `${dk}-${row.id}`, driverKey: dk, driverName: nameOf(row), startAt: row.at, endAt: row.at, device: "", deviceKeyId: "", ip: "", rows: [] };
      open.set(dk, visit);
      visits.push(visit);
    }
    visit.endAt = row.at;
    visit.rows.unshift(row);
    if (!visit.device) visit.device = deviceOf(row.userAgent);
    if (!visit.deviceKeyId && row.deviceKeyId) visit.deviceKeyId = row.deviceKeyId;
    if (!visit.ip && row.ip) visit.ip = row.ip;
  }
  return visits.sort((a, b) => b.endAt - a.endAt);
}

/** Egymás utáni azonos események összevonása („×3”). */
function collapseRows(rows: LogRow[]): DisplayRow[] {
  const out: DisplayRow[] = [];
  for (const row of rows) {
    const last = out[out.length - 1];
    if (last && last.first.label === row.label && last.first.detail === row.detail && last.first.category === row.category) {
      last.count += 1;
      last.oldestAt = row.at;
    } else {
      out.push({ key: row.id, first: row, count: 1, oldestAt: row.at });
    }
  }
  return out;
}

function csvCell(value: string): string {
  return `"${value.replace(/"/g, '""')}"`;
}

/* ------------------------------------------------------------------ */
/*  Kisebb elemek                                                      */
/* ------------------------------------------------------------------ */

function StatTile({
  label,
  value,
  hint,
  tone = "slate",
  icon: Icon,
  title,
}: {
  label: string;
  value: string;
  hint?: string;
  title?: string;
  tone?: "slate" | "rose" | "emerald" | "blue" | "amber";
  icon: typeof Activity;
}) {
  const tones: Record<string, string> = {
    slate: "bg-slate-100 text-slate-600",
    rose: "bg-rose-100 text-rose-700",
    emerald: "bg-emerald-100 text-emerald-700",
    blue: "bg-blue-100 text-blue-700",
    amber: "bg-amber-100 text-amber-700",
  };
  return (
    <div title={title} className="flex min-w-0 items-center gap-2.5 rounded-2xl border border-slate-200/80 bg-white px-3 py-3">
      <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${tones[tone]}`}>
        <Icon className="h-[18px] w-[18px]" />
      </span>
      <div className="min-w-0">
        <div className="truncate text-[10px] font-black uppercase tracking-[0.06em] text-slate-400">{label}</div>
        <div className="truncate text-[17px] font-black leading-tight tabular-nums text-slate-900">{value}</div>
        {hint && <div className="truncate text-[10.5px] font-medium text-slate-500">{hint}</div>}
      </div>
    </div>
  );
}

function EventRow({
  item,
  isNew,
  isLast,
  deviceLabelOf,
}: {
  item: DisplayRow;
  isNew: boolean;
  isLast: boolean;
  deviceLabelOf: (row: { driverId: string; deviceKeyId: string }) => string;
}) {
  const row = item.first;
  const trustedLabel = deviceLabelOf(row);
  const meta = metaOf(row);
  const Icon = meta.icon;
  const important = KEY_CATEGORIES.has(row.category);
  const { prefix, text } = splitLabel(row);
  const { code, parts } = detailParts(row.detail);
  return (
    <li className="relative flex gap-3 pl-1">
      {/* idővonal */}
      <div className="relative flex w-7 shrink-0 justify-center">
        {!isLast && <span className="absolute bottom-[-10px] top-7 w-px bg-slate-200" />}
        {important ? (
          <span className={`relative z-[1] mt-1 flex h-7 w-7 items-center justify-center rounded-full ${meta.chip} ring-4 ring-white`}>
            <Icon className="h-3.5 w-3.5" />
          </span>
        ) : (
          <span className={`relative z-[1] mt-[11px] h-2.5 w-2.5 rounded-full ${meta.dot} ring-4 ring-white`} />
        )}
      </div>
      <div
        className={`mb-2 min-w-0 flex-1 rounded-xl border px-3 py-2 transition-colors duration-1000 ${
          isNew ? "border-indigo-300 bg-indigo-50" : important ? meta.tint : "border-transparent bg-transparent py-1.5"
        }`}
      >
        <div className="flex items-start justify-between gap-3">
          <p className={`min-w-0 leading-snug [overflow-wrap:anywhere] ${important ? "text-[13.5px] font-bold text-slate-900" : "text-[13px] font-medium text-slate-700"}`}>
            {prefix && <span className="font-medium text-slate-400">{prefix}: </span>}
            {text}
            {item.count > 1 && (
              <span className="ml-2 inline-flex items-center rounded-full bg-slate-900 px-1.5 py-px align-middle text-[10px] font-black text-white">
                ×{item.count}
              </span>
            )}
          </p>
          <time
            className="shrink-0 pt-px text-[11.5px] font-bold tabular-nums text-slate-500"
            title={fullFmt.format(new Date(row.at))}
          >
            {item.count > 1 ? `${timeFmt.format(new Date(item.oldestAt))} – ` : ""}
            {timeFmt.format(new Date(row.at))}
          </time>
        </div>
        {row.source === "admin" && (
          <span className="mt-1 inline-flex rounded-md bg-slate-200 px-1.5 py-px text-[10px] font-black uppercase tracking-wider text-slate-600">
            Admin művelet
          </span>
        )}
        {(code || parts.length > 0) && (
          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] font-medium leading-snug text-slate-500">
            {code && (
              <span className="inline-flex items-center rounded-md bg-slate-900 px-1.5 py-px font-mono text-[10.5px] font-bold text-white">
                {code}
              </span>
            )}
            {parts.length > 0 && <span className="[overflow-wrap:anywhere]">{parts.join(" · ")}</span>}
          </div>
        )}
        {(row.category === "auth" || row.category === "device") && row.source !== "admin" && (row.ip || row.userAgent) && (
          <div className="mt-1 text-[11px] font-medium text-slate-400 [overflow-wrap:anywhere]">
            {[deviceOf(row.userAgent), row.ip ? `IP: ${row.ip}` : "", trustedLabel ? `Készülékkulcs: ${trustedLabel}` : row.deviceKeyId ? "Készülékkulcs: nem ehhez a fiókhoz párosított" : "Készülékkulcs: nincs"]
              .filter(Boolean)
              .join(" · ")}
          </div>
        )}
      </div>
    </li>
  );
}

function VisitCard({
  visit,
  showDriver,
  newIds,
  now,
  deviceLabelOf,
}: {
  visit: Visit;
  showDriver: boolean;
  newIds: Set<string>;
  now: number;
  deviceLabelOf: (row: { driverId: string; deviceKeyId: string }) => string;
}) {
  const pairedLabel = visit.deviceKeyId ? deviceLabelOf({ driverId: visit.rows[0]?.driverId || "", deviceKeyId: visit.deviceKeyId }) : "";
  const [open, setOpen] = useState(true);
  const [showAll, setShowAll] = useState(false);
  const display = useMemo(() => collapseRows(visit.rows), [visit.rows]);
  const visible = showAll ? display : display.slice(0, VISIT_PREVIEW_ROWS);

  const highlights = useMemo(() => {
    const count = (fn: (r: LogRow) => boolean) => visit.rows.filter(fn).length;
    const list: { text: string; cls: string }[] = [];
    const failed = count(isFailedAuth);
    if (count((r) => r.action === "login.success") > 0) list.push({ text: "Belépett", cls: "bg-emerald-100 text-emerald-700" });
    if (failed > 0) list.push({ text: `${failed} elutasított kísérlet`, cls: "bg-rose-100 text-rose-700" });
    if (count((r) => r.action === "device.paired") > 0) list.push({ text: "Készülék párosítva", cls: "bg-violet-100 text-violet-700" });
    const ack = count((r) => r.action === "trip.acknowledged");
    const started = count((r) => r.action === "trip.started");
    const done = count((r) => r.action === "trip.completed");
    if (ack > 0) list.push({ text: `${ack} fuvar visszaigazolva`, cls: "bg-blue-100 text-blue-700" });
    if (started > 0) list.push({ text: `${started} fuvar elindítva`, cls: "bg-blue-100 text-blue-700" });
    if (done > 0) list.push({ text: `${done} fuvar lezárva`, cls: "bg-blue-100 text-blue-700" });
    const wb = count((r) => r.action === "waybill.saved");
    if (wb > 0) list.push({ text: `${wb} menetlevél`, cls: "bg-amber-100 text-amber-700" });
    if (count((r) => r.action === "logout") > 0) list.push({ text: "Kijelentkezett", cls: "bg-slate-200 text-slate-700" });
    return list;
  }, [visit.rows]);

  const stillActive = now - visit.endAt < 2 * 60 * 1000;
  const sameMinute = shortTimeFmt.format(new Date(visit.startAt)) === shortTimeFmt.format(new Date(visit.endAt));

  return (
    <section className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-sm">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex w-full items-center gap-3 px-4 py-3 text-left transition hover:bg-slate-50"
      >
        {showDriver ? (
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-slate-800 to-slate-950 text-[12px] font-black text-white">
            {initialsOf(visit.driverName)}
          </span>
        ) : (
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
            <Clock3 className="h-5 w-5" />
          </span>
        )}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
            {showDriver && <span className="text-[14px] font-black text-slate-900">{visit.driverName}</span>}
            <span className={`tabular-nums ${showDriver ? "text-[12.5px] font-bold text-slate-500" : "text-[15px] font-black text-slate-900"}`}>
              {shortTimeFmt.format(new Date(visit.startAt))}
              {!sameMinute && ` – ${shortTimeFmt.format(new Date(visit.endAt))}`}
            </span>
            {stillActive && (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-px text-[10px] font-black uppercase tracking-wider text-emerald-700">
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-500" /> Most aktív
              </span>
            )}
          </div>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11.5px] font-medium text-slate-500">
            <span>{durationOf(visit.endAt - visit.startAt)}</span>
            <span className="text-slate-300">•</span>
            <span>{visit.rows.length} esemény</span>
            {visit.device && (
              <>
                <span className="text-slate-300">•</span>
                <span>{visit.device}</span>
              </>
            )}
            {visit.ip && (
              <>
                <span className="text-slate-300">•</span>
                <span>IP: {visit.ip}</span>
              </>
            )}
          </div>
          {pairedLabel && (
            <div className="mt-1.5">
              <span className="inline-flex items-center gap-1 rounded-full bg-violet-100 px-2 py-px text-[10.5px] font-bold text-violet-700">
                <TabletSmartphone className="h-3 w-3" /> Párosított készülék: {pairedLabel}
              </span>
            </div>
          )}
          {highlights.length > 0 && (
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {highlights.map((h) => (
                <span key={h.text} className={`rounded-full px-2 py-px text-[10.5px] font-bold ${h.cls}`}>
                  {h.text}
                </span>
              ))}
            </div>
          )}
        </div>
        <ChevronDown className={`h-5 w-5 shrink-0 text-slate-400 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <div className="border-t border-slate-100 px-3 pb-2 pt-3 sm:px-4">
          <ol>
            {visible.map((item, i) => (
              <EventRow key={item.key} item={item} isNew={newIds.has(item.first.id)} isLast={i === visible.length - 1} deviceLabelOf={deviceLabelOf} />
            ))}
          </ol>
          {display.length > VISIT_PREVIEW_ROWS && (
            <button
              type="button"
              onClick={() => setShowAll((v) => !v)}
              className="mb-2 ml-11 rounded-full border border-slate-200 bg-white px-3 py-1 text-[11px] font-bold text-slate-600 transition hover:border-slate-300"
            >
              {showAll ? "Kevesebb mutatása" : `További ${display.length - VISIT_PREVIEW_ROWS} esemény mutatása`}
            </button>
          )}
        </div>
      )}
    </section>
  );
}

/* ------------------------------------------------------------------ */
/*  A napló ablak                                                      */
/* ------------------------------------------------------------------ */

export default function DriverLogsModal({
  drivers,
  initialDriverId,
  initialCategory = "",
  onClose,
}: {
  drivers: LogsDriverOption[];
  /** Sofőr azonosító, vagy "all" = minden sofőr együtt. */
  initialDriverId: string;
  /** Előre kiválasztott fajta (pl. "device" = készülék események). */
  initialCategory?: string;
  onClose: () => void;
}) {
  const [driverId, setDriverId] = useState(initialDriverId);
  const [logs, setLogs] = useState<LogRow[]>([]);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [live, setLive] = useState(true);
  const [mode, setMode] = useState<"all" | "key">("all");
  const [category, setCategory] = useState(initialCategory);
  const [search, setSearch] = useState("");
  const [newIds, setNewIds] = useState<Set<string>>(new Set());
  const [now, setNow] = useState(0);

  const requestSeq = useRef(0);
  const logsRef = useRef<LogRow[]>([]);
  const clockOffset = useRef(0); // szerveridő − helyi idő

  const allDrivers = driverId === "all";
  const selectedDriver = drivers.find((d) => d.id === driverId) || null;

  const nameOf = useCallback(
    (row: LogRow) => {
      const known = drivers.find((d) => d.id === row.driverId || (!!row.driverEmail && d.email.toLowerCase() === row.driverEmail));
      return known?.name || row.driverName || row.driverEmail || "Ismeretlen";
    },
    [drivers]
  );

  /** A sorhoz tartozó készülékkulcs megnevezése, ha a sofőr egyik párosított készüléke. */
  const deviceLabelOf = useCallback(
    (row: { driverId: string; deviceKeyId: string }) => {
      if (!row.deviceKeyId) return "";
      const owner = drivers.find((d) => d.id === row.driverId);
      return owner?.devices?.find((dev) => dev.id === row.deviceKeyId)?.label || "";
    },
    [drivers]
  );

  const baseParams = useCallback(() => {
    const qs = new URLSearchParams({ limit: "300" });
    if (driverId !== "all") qs.set("driverId", driverId);
    const midnight = new Date();
    midnight.setHours(0, 0, 0, 0);
    qs.set("todayStart", String(midnight.getTime() + clockOffset.current));
    return qs;
  }, [driverId]);

  const applyServerMeta = useCallback((json: { summary?: Summary; serverNow?: number }) => {
    if (json.summary) setSummary(json.summary);
    if (typeof json.serverNow === "number") {
      clockOffset.current = json.serverNow - Date.now();
      setNow(json.serverNow);
    }
  }, []);

  /** Teljes (újra)töltés vagy régebbi oldal betöltése. */
  const fetchLogs = useCallback(
    async (older?: LogRow) => {
      const seq = ++requestSeq.current;
      try {
        const qs = baseParams();
        if (older) {
          qs.set("before", String(older.at));
          qs.set("beforeId", older.id);
        }
        const res = await fetch(`/api/driver-app/logs?${qs.toString()}`, { cache: "no-store" });
        const json = await res.json().catch(() => ({}));
        if (seq !== requestSeq.current) return;
        if (!res.ok) throw new Error(json?.error || "Hiba történt");
        const incoming = (json.logs as LogRow[]) || [];
        const next = older ? [...logsRef.current, ...incoming] : incoming;
        logsRef.current = next;
        setLogs(next);
        setHasMore(json.hasMore === true);
        applyServerMeta(json);
        setError(null);
      } catch (e) {
        if (seq !== requestSeq.current) return;
        setError(e instanceof Error ? e.message : "Hiba történt");
      } finally {
        if (seq === requestSeq.current) {
          setLoading(false);
          setLoadingMore(false);
        }
      }
    },
    [baseParams, applyServerMeta]
  );

  /** Élő frissítés: csak a legfrissebb sor utáni új események. */
  const fetchNewer = useCallback(async () => {
    const seq = requestSeq.current;
    const newest = logsRef.current[0];
    try {
      const qs = baseParams();
      if (newest) {
        qs.set("after", String(newest.at));
        qs.set("afterId", newest.id);
      }
      const res = await fetch(`/api/driver-app/logs?${qs.toString()}`, { cache: "no-store" });
      const json = await res.json().catch(() => ({}));
      if (seq !== requestSeq.current || !res.ok) return;
      applyServerMeta(json);
      const incoming = ((json.logs as LogRow[]) || []).filter((r) => !logsRef.current.some((x) => x.id === r.id));
      if (incoming.length === 0) return;
      const next = [...incoming, ...logsRef.current].sort((a, b) => b.at - a.at || (a.id < b.id ? 1 : -1));
      logsRef.current = next;
      setLogs(next);
      if (newest) {
        const ids = new Set(incoming.map((r) => r.id));
        setNewIds(ids);
        window.setTimeout(() => setNewIds((cur) => (cur === ids ? new Set() : cur)), 4000);
      }
    } catch {
      // csendben: a következő körben újra próbáljuk
    }
  }, [baseParams, applyServerMeta]);

  // Első betöltés és sofőrváltás.
  useEffect(() => {
    const t = window.setTimeout(() => void fetchLogs(), 0);
    return () => window.clearTimeout(t);
  }, [fetchLogs]);

  // Élő frissítés (csak ha az ablak látszik).
  useEffect(() => {
    if (!live) return;
    const t = window.setInterval(() => {
      if (document.visibilityState === "visible") void fetchNewer();
    }, LIVE_INTERVAL_MS);
    return () => window.clearInterval(t);
  }, [live, fetchNewer]);

  // „x perce” feliratok frissítése.
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now() + clockOffset.current), 20_000);
    return () => window.clearInterval(t);
  }, []);

  // Esc = bezárás, háttér görgetésének tiltása.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose]);

  const changeDriver = (id: string) => {
    if (id === driverId) return;
    requestSeq.current += 1;
    logsRef.current = [];
    setLogs([]);
    setSummary(null);
    setHasMore(false);
    setLoading(true);
    setError(null);
    setDriverId(id);
  };

  /* ---------- szűrés ---------- */

  const modeRows = useMemo(() => (mode === "key" ? logs.filter((r) => KEY_CATEGORIES.has(r.category)) : logs), [logs, mode]);

  const categoryCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const r of modeRows) map.set(r.category, (map.get(r.category) || 0) + 1);
    return map;
  }, [modeRows]);

  const filtered = useMemo(() => {
    const q = search.trim().toLocaleLowerCase("hu");
    return modeRows.filter((r) => {
      if (category && r.category !== category) return false;
      if (!q) return true;
      return `${r.label} ${r.detail} ${nameOf(r)} ${deviceOf(r.userAgent)} ${r.ip}`.toLocaleLowerCase("hu").includes(q);
    });
  }, [modeRows, category, search, nameOf]);

  const days = useMemo(() => {
    const visits = buildVisits(filtered, nameOf);
    const map = new Map<string, { ts: number; visits: Visit[]; events: number }>();
    for (const v of visits) {
      const key = dayKeyOf(v.endAt);
      if (!map.has(key)) map.set(key, { ts: v.endAt, visits: [], events: 0 });
      const day = map.get(key)!;
      day.visits.push(v);
      day.events += v.rows.length;
    }
    return [...map.entries()].map(([key, v]) => ({ key, ...v }));
  }, [filtered, nameOf]);

  const exportCsv = () => {
    const header = ["Időpont", "Sofőr", "Fajta", "Esemény", "Részlet", "Eszköz", "IP-cím", "Párosított készülék"];
    const lines = filtered.map((r) =>
      [fullFmt.format(new Date(r.at)), nameOf(r), metaOf(r).name, r.label, r.detail, deviceOf(r.userAgent), r.ip, deviceLabelOf(r)].map(csvCell).join(";")
    );
    const blob = new Blob(["﻿" + [header.map(csvCell).join(";"), ...lines].join("\r\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `sofor-app-naplo-${(selectedDriver?.name || "minden-sofor").replace(/\s+/g, "-").toLowerCase()}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const visibleCategories = CATEGORIES.filter((c) => mode === "all" || KEY_CATEGORIES.has(c.id));
  const filtersActive = !!category || !!search.trim() || mode === "key";

  return (
    <div
      className="fixed inset-0 z-[300] flex items-end justify-center bg-slate-900/55 backdrop-blur-sm sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Sofőr app napló"
        onClick={(e) => e.stopPropagation()}
        className="flex h-[96dvh] w-full flex-col overflow-hidden rounded-t-3xl bg-slate-50 shadow-2xl sm:h-[92dvh] sm:max-w-5xl sm:rounded-3xl"
      >
        {/* ---------- Fejléc ---------- */}
        <div className="border-b border-slate-200 bg-white px-4 py-3.5 sm:px-6">
          <div className="flex flex-wrap items-center gap-3">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-500 to-indigo-700 text-white shadow-md shadow-indigo-600/25">
              <ScrollText className="h-5 w-5" />
            </span>
            <div className="min-w-0 flex-1">
              <h2 className="truncate font-serif text-lg font-bold tracking-tight text-slate-900 sm:text-xl">Sofőr app napló</h2>
              <p className="truncate text-xs font-medium text-slate-500">
                {allDrivers ? "Minden sofőr minden lépése a Sofőr appban" : `${selectedDriver?.name || "Sofőr"} minden lépése a Sofőr appban`}
                {" · csak adminok látják"}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
              <button
                type="button"
                onClick={() => setLive((v) => !v)}
                aria-pressed={live}
                title={live ? "Élő frissítés bekapcsolva – kattints a szüneteltetéshez" : "Élő frissítés szünetel – kattints a folytatáshoz"}
                className={`inline-flex h-10 items-center gap-2 rounded-xl border px-3 text-[11px] font-black uppercase tracking-wider transition ${
                  live ? "border-emerald-200 bg-emerald-50 text-emerald-700" : "border-slate-200 bg-white text-slate-500"
                }`}
              >
                {live ? (
                  <span className="relative flex h-2.5 w-2.5">
                    <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-70" />
                    <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-emerald-500" />
                  </span>
                ) : (
                  <Radio className="h-3.5 w-3.5" />
                )}
                <span className="hidden sm:inline">{live ? "Élő" : "Szünet"}</span>
              </button>
              <button
                type="button"
                onClick={exportCsv}
                disabled={filtered.length === 0}
                title="A most látható események letöltése (Excelben megnyitható)"
                className="inline-flex h-10 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 text-[11px] font-black uppercase tracking-wider text-slate-600 transition hover:border-slate-300 disabled:opacity-40"
              >
                <Download className="h-4 w-4" /> <span className="hidden sm:inline">Letöltés</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                aria-label="Bezárás"
                className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-500 transition hover:border-slate-300 hover:text-slate-900"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Sofőrválasztó */}
          <div className="-mx-1 mt-3 flex gap-1.5 overflow-x-auto px-1 pb-0.5">
            {[{ id: "all", name: "Minden sofőr", email: "" }, ...drivers].map((d) => {
              const active = d.id === driverId;
              return (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => changeDriver(d.id)}
                  className={`inline-flex shrink-0 items-center gap-2 rounded-full border py-1 pl-1 pr-3 text-[12px] font-bold transition ${
                    active ? "border-slate-900 bg-slate-900 text-white" : "border-slate-200 bg-white text-slate-600 hover:border-slate-300"
                  }`}
                >
                  <span
                    className={`flex h-6 w-6 items-center justify-center rounded-full text-[9.5px] font-black ${
                      active ? "bg-white/15 text-white" : "bg-slate-100 text-slate-600"
                    }`}
                  >
                    {d.id === "all" ? "∑" : initialsOf(d.name)}
                  </span>
                  {d.name}
                </button>
              );
            })}
          </div>
        </div>

        {/* ---------- Görgethető tartalom ---------- */}
        <div className="flex-1 overflow-y-auto">
          {/* Összesítő */}
          <div className="grid grid-cols-2 gap-2.5 px-4 pt-4 sm:grid-cols-3 sm:px-6 lg:grid-cols-6">
            <StatTile
              icon={Activity}
              label="Utoljára"
              value={summary?.lastActivityAt ? relativeOf(summary.lastActivityAt, now) : "–"}
              hint={summary?.lastActivityAt ? shortStamp(summary.lastActivityAt, now) : "még nem volt"}
              title={summary?.lastActivityAt ? `Utolsó aktivitás: ${fullFmt.format(new Date(summary.lastActivityAt))}` : undefined}
              tone={summary?.lastActivityAt && now - summary.lastActivityAt < 5 * 60 * 1000 ? "emerald" : "slate"}
            />
            <StatTile icon={MousePointerClick} label="Ma" value={summary ? String(summary.today) : "–"} hint="esemény" title="A mai nap összes eseménye" />
            <StatTile icon={LogIn} label="Belépés" value={summary ? String(summary.logins7) : "–"} hint="sikeres · 7 nap" tone="emerald" title="Sikeres belépések az elmúlt 7 napban" />
            <StatTile
              icon={ShieldAlert}
              label="Sikertelen"
              value={summary ? String(summary.failed7) : "–"}
              hint="kísérlet · 7 nap"
              title="Sikertelen vagy elutasított belépési és párosítási kísérletek (más készülékről is) az elmúlt 7 napban"
              tone={summary && summary.failed7 > 0 ? "rose" : "slate"}
            />
            <StatTile icon={MapPin} label="Fuvar" value={summary ? String(summary.trips7) : "–"} hint="művelet · 7 nap" tone="blue" title="Fuvar visszaigazolások, indítások és lezárások az elmúlt 7 napban" />
            <StatTile icon={FileCheck2} label="Menetlevél" value={summary ? String(summary.waybills7) : "–"} hint="mentve · 7 nap" tone="amber" title="Mentett menetlevelek az elmúlt 7 napban" />
          </div>

          {/* Szűrők */}
          <div className="sticky top-0 z-20 mt-4 border-y border-slate-200 bg-slate-50/95 px-4 py-2.5 backdrop-blur sm:px-6">
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex rounded-xl border border-slate-200 bg-white p-0.5">
                {(
                  [
                    ["all", "Minden részlet"],
                    ["key", "Csak a lényeg"],
                  ] as const
                ).map(([id, text]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => {
                      setMode(id);
                      if (id === "key" && category && !KEY_CATEGORIES.has(category)) setCategory("");
                    }}
                    title={id === "key" ? "Belépések, fuvarok, menetlevelek, jelzések – kattintások nélkül" : "Minden kattintás és oldalváltás is"}
                    className={`rounded-[10px] px-3 py-1.5 text-[11.5px] font-black transition ${
                      mode === id ? "bg-slate-900 text-white shadow-sm" : "text-slate-500 hover:text-slate-800"
                    }`}
                  >
                    {text}
                  </button>
                ))}
              </div>
              <label className="relative min-w-[180px] flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Keresés: fuvarkód, gomb neve, sofőr…"
                  className="h-9 w-full rounded-xl border border-slate-200 bg-white pl-9 pr-8 text-[13px] font-medium text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-indigo-300 focus:ring-2 focus:ring-indigo-100"
                />
                {search && (
                  <button
                    type="button"
                    onClick={() => setSearch("")}
                    aria-label="Keresés törlése"
                    className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-0.5 text-slate-400 hover:text-slate-700"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </label>
            </div>
            <div className="-mx-1 mt-2 flex gap-1.5 overflow-x-auto px-1">
              <button
                type="button"
                onClick={() => setCategory("")}
                className={`shrink-0 rounded-full border px-2.5 py-1 text-[11px] font-bold transition ${
                  category === "" ? "border-indigo-600 bg-indigo-600 text-white" : "border-slate-200 bg-white text-slate-600 hover:border-slate-300"
                }`}
              >
                Mind <span className="ml-0.5 opacity-70">{modeRows.length}</span>
              </button>
              {visibleCategories.map((c) => {
                const n = categoryCounts.get(c.id) || 0;
                const active = category === c.id;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setCategory(active ? "" : c.id)}
                    className={`shrink-0 rounded-full border px-2.5 py-1 text-[11px] font-bold transition ${
                      active
                        ? "border-indigo-600 bg-indigo-600 text-white"
                        : n === 0
                          ? "border-slate-200 bg-white text-slate-300"
                          : "border-slate-200 bg-white text-slate-600 hover:border-slate-300"
                    }`}
                  >
                    {c.label} <span className="ml-0.5 opacity-70">{n}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Idővonal */}
          <div className="px-4 pb-6 pt-4 sm:px-6">
            {error && (
              <div className="mb-3 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-bold text-rose-700">{error}</div>
            )}
            {loading && logs.length === 0 ? (
              <div className="flex justify-center py-20">
                <Loader2 className="h-7 w-7 animate-spin text-slate-400" />
              </div>
            ) : logs.length === 0 ? (
              <div className="rounded-3xl border border-dashed border-slate-300 bg-white px-6 py-14 text-center">
                <ScrollText className="mx-auto h-8 w-8 text-slate-300" />
                <p className="mt-3 text-sm font-bold text-slate-700">Még nincs naplózott tevékenység</p>
                <p className="mx-auto mt-1 max-w-sm text-[13px] font-medium text-slate-500">
                  Amint {allDrivers ? "valamelyik sofőr" : "a sofőr"} belép a Sofőr appba vagy megpróbál belépni, itt azonnal megjelenik.
                </p>
              </div>
            ) : filtered.length === 0 ? (
              <div className="rounded-3xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
                <p className="text-sm font-bold text-slate-700">Nincs a szűrésnek megfelelő esemény</p>
                <button
                  type="button"
                  onClick={() => {
                    setCategory("");
                    setSearch("");
                    setMode("all");
                  }}
                  className="mt-3 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-[12px] font-bold text-slate-700 hover:border-slate-300"
                >
                  Szűrők törlése
                </button>
              </div>
            ) : (
              <div className="space-y-6">
                {days.map((day) => (
                  <div key={day.key}>
                    <div className="mb-2 flex items-baseline justify-between gap-3 px-1">
                      <h3 className="text-[12px] font-black uppercase tracking-[0.14em] text-slate-500">{dayTitle(day.ts, now)}</h3>
                      <span className="shrink-0 text-[11px] font-bold text-slate-400">
                        {day.visits.length} látogatás · {day.events} esemény
                      </span>
                    </div>
                    <div className="space-y-3">
                      {day.visits.map((visit) => (
                        <VisitCard key={visit.key} visit={visit} showDriver={allDrivers} newIds={newIds} now={now} deviceLabelOf={deviceLabelOf} />
                      ))}
                    </div>
                  </div>
                ))}

                <div className="flex flex-col items-center gap-2 pt-1">
                  {hasMore ? (
                    <button
                      type="button"
                      disabled={loadingMore}
                      onClick={() => {
                        setLoadingMore(true);
                        void fetchLogs(logs[logs.length - 1]);
                      }}
                      className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-4 py-2 text-[12px] font-black text-slate-700 shadow-sm transition hover:border-slate-300 disabled:opacity-60"
                    >
                      {loadingMore && <Loader2 className="h-3.5 w-3.5 animate-spin" />} Régebbi események betöltése
                    </button>
                  ) : (
                    <p className="text-[11.5px] font-medium text-slate-400">Ez a napló eleje – ennél régebbi esemény nincs.</p>
                  )}
                  <p className="text-[11px] font-medium text-slate-400">
                    {logs.length} esemény betöltve{summary ? ` · összesen ${summary.total}` : ""}
                    {filtersActive ? ` · ${filtered.length} látszik a szűrés után` : ""}
                  </p>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
