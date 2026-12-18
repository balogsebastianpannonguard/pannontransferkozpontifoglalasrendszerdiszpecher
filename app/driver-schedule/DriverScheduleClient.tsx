"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  Bus,
  CalendarOff,
  CalendarRange,
  ChevronLeft,
  ChevronRight,
  Clock,
  History,
  Loader2,
  Palmtree,
  PartyPopper,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Trash2,
  Users,
  X,
} from "lucide-react";
import {
  cardClass,
  inputClass,
  labelClass,
  Modal,
  primaryBtn,
  secondaryBtn,
  Toasts,
  useToasts,
} from "../ride-groups/ui";
import {
  dateKey,
  describeWeekdays,
  entryCancelledOn,
  entryOccursOn,
  formatHuDate,
  parseDateKey,
  SCHEDULE_KIND_LABEL,
  WEEKDAY_LONG,
  WEEKDAY_ORDER,
  WEEKDAY_SHORT,
  type ScheduleDeparture,
  type ScheduleEntry,
  type ScheduleKind,
} from "@/lib/driver-schedule-shared";
import { sortVehiclesByName } from "@/lib/vehicle-sort";
import { getHuDayInfo, type HuDayInfo } from "@/lib/hu-holidays";

const HUN_MONTHS = [
  "Január", "Február", "Március", "Április", "Május", "Június",
  "Július", "Augusztus", "Szeptember", "Október", "November", "December",
];

interface DriverLite {
  _id: string;
  name: string;
  status?: string;
}
interface VehicleLite {
  _id: string;
  name: string;
  plates?: string;
  seats?: number;
}
interface ScheduleLog {
  _id: string;
  timestamp: number;
  action: string;
  actor: string;
  targetId?: string;
  details?: any;
}

const KIND_STYLE: Record<ScheduleKind, { chip: string; dot: string; cell: string; icon: typeof Bus; short: string }> = {
  day_off: {
    chip: "border-sky-200 bg-sky-50 text-sky-800",
    dot: "bg-sky-500",
    cell: "bg-sky-100 text-sky-800 border-sky-200",
    icon: CalendarOff,
    short: "SZN",
  },
  leave: {
    chip: "border-amber-200 bg-amber-50 text-amber-900",
    dot: "bg-amber-500",
    cell: "bg-amber-100 text-amber-900 border-amber-200",
    icon: Palmtree,
    short: "SZB",
  },
  special_run: {
    chip: "border-violet-200 bg-violet-50 text-violet-800",
    dot: "bg-violet-500",
    cell: "bg-violet-100 text-violet-800 border-violet-200",
    icon: Bus,
    short: "KJ",
  },
};

const ACTION_LABEL: Record<string, string> = {
  "schedule.created": "Létrehozta",
  "schedule.updated": "Módosította",
  "schedule.deleted": "Törölte",
  "schedule.occurrence_cancelled": "Egy napot kihagyott",
  "schedule.occurrence_restored": "Egy napot visszaállított",
  "schedule.override": "Felülbírálta – mégis kiosztotta",
};

const FIELD_LABEL: Record<string, string> = {
  title: "Megnevezés",
  driverNames: "Sofőr(ök)",
  vehicleNames: "Autó(k)",
  vehicleNote: "Jármű megjegyzés",
  startDate: "Első nap",
  endDate: "Utolsó nap",
  weekdays: "Napok",
  departures: "Indulások",
  route: "Útvonal",
  cancelledDates: "Kihagyott napok",
  note: "Megjegyzés",
};

/** Ünnepi színezés: munkaszüneti nap és áthelyezett pihenőnap ünnepi (piros–arany), ledolgozós nap szürke csíkos. */
function isFestive(info: HuDayInfo | null) {
  return !!info && info.kind !== "workday";
}

function HolidayBadge({ info, compact = false }: { info: HuDayInfo; compact?: boolean }) {
  if (info.kind === "workday") {
    return (
      <span className="inline-flex max-w-full items-center gap-1 truncate rounded-lg border border-slate-300 bg-slate-100 px-1.5 py-0.5 text-[10.5px] font-black text-slate-600" title={info.name}>
        <span className="truncate">{compact ? "Munkanap" : info.name}</span>
      </span>
    );
  }
  return (
    <span
      className="inline-flex max-w-full items-center gap-1 truncate rounded-lg border border-rose-200 bg-gradient-to-r from-rose-500 to-amber-500 px-1.5 py-0.5 text-[10.5px] font-black text-white shadow-sm shadow-rose-500/20"
      title={info.kind === "holiday" ? `Munkaszüneti nap: ${info.name}` : info.name}
    >
      <PartyPopper className="h-3 w-3 shrink-0" />
      <span className="truncate">{info.name}</span>
    </span>
  );
}

function monthRange(cursor: Date) {
  const first = new Date(cursor.getFullYear(), cursor.getMonth(), 1);
  const last = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 0);
  return { first, last };
}

/** A havi rács napjai (hétfőtől vasárnapig, teljes hetek). */
function gridDays(cursor: Date): Date[] {
  const { first, last } = monthRange(cursor);
  const start = new Date(first);
  start.setDate(first.getDate() - ((first.getDay() + 6) % 7));
  const end = new Date(last);
  end.setDate(last.getDate() + (6 - ((last.getDay() + 6) % 7)));
  const days: Date[] = [];
  for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) days.push(new Date(d));
  return days;
}

function formatTs(ts: number) {
  const d = new Date(ts);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}. ${p(d.getMonth() + 1)}. ${p(d.getDate())}. ${p(d.getHours())}:${p(d.getMinutes())}`;
}

function formatFieldValue(key: string, v: any): string {
  if (v === undefined || v === null || v === "" || (Array.isArray(v) && v.length === 0)) return "–";
  if (key === "weekdays") return describeWeekdays(v);
  if (key === "departures") return (v as ScheduleDeparture[]).map((d) => `${d.time}${d.label ? ` (${d.label})` : ""}`).join(", ");
  if (key === "startDate" || key === "endDate") return formatHuDate(v);
  if (Array.isArray(v)) return v.join(", ");
  return String(v);
}

function entryHasDriver(e: ScheduleEntry, driverId: string) {
  return e.driverIds.includes(driverId);
}

/** Ugyanaz a sofőr egy napon különjáraton ÉS szabadnapon/szabadságon. */
function conflictsForDay(entries: ScheduleEntry[], day: string): Map<string, string> {
  const active = entries.filter((e) => entryOccursOn(e, day));
  const off = new Map<string, ScheduleKind>();
  for (const e of active) if (e.kind !== "special_run") for (const id of e.driverIds) off.set(id, e.kind);
  const result = new Map<string, string>();
  for (const e of active) {
    if (e.kind !== "special_run") continue;
    e.driverIds.forEach((id, i) => {
      const k = off.get(id);
      if (k) result.set(id, `${e.driverNames[i] || "Sofőr"}: ${SCHEDULE_KIND_LABEL[k].toLowerCase()}on van, de be van osztva ide: ${e.title}`);
    });
  }
  return result;
}

type ViewMode = "month" | "drivers";

export default function DriverScheduleClient() {
  const [cursor, setCursor] = useState(() => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });
  const [view, setView] = useState<ViewMode>("month");
  const [entries, setEntries] = useState<ScheduleEntry[]>([]);
  const [drivers, setDrivers] = useState<DriverLite[]>([]);
  const [vehicles, setVehicles] = useState<VehicleLite[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);
  const [kindFilter, setKindFilter] = useState<Record<ScheduleKind, boolean>>({ day_off: true, leave: true, special_run: true });
  const [driverFilter, setDriverFilter] = useState("");
  const [openDay, setOpenDay] = useState<string | null>(null);
  const [editing, setEditing] = useState<{ entry?: ScheduleEntry; kind: ScheduleKind; date?: string; driverId?: string } | null>(null);
  const [logsFor, setLogsFor] = useState<{ entryId?: string; title: string } | null>(null);
  const toasts = useToasts();

  const today = dateKey(new Date());
  const days = useMemo(() => gridDays(cursor), [cursor]);
  const rangeFrom = dateKey(days[0]);
  const rangeTo = dateKey(days[days.length - 1]);

  useEffect(() => {
    let ignore = false;
    (async () => {
      try {
        const [dRes, vRes] = await Promise.all([
          fetch("/api/drivers", { credentials: "include", cache: "no-store" }),
          fetch("/api/vehicles", { credentials: "include", cache: "no-store" }),
        ]);
        const dData = await dRes.json().catch(() => ({}));
        const vData = await vRes.json().catch(() => ({}));
        if (ignore) return;
        setDrivers(
          ((dData.drivers || []) as any[])
            .map((d) => ({ _id: String(d._id), name: d.name, status: d.status }))
            .sort((a, b) => a.name.localeCompare(b.name, "hu"))
        );
        setVehicles(sortVehiclesByName(((vData.vehicles || []) as any[]).map((v) => ({ _id: String(v._id), name: v.name, plates: v.plates, seats: v.seats }))));
      } catch {
        // a lista nélkül is használható marad a naptár
      }
    })();
    return () => {
      ignore = true;
    };
  }, []);

  useEffect(() => {
    let ignore = false;
    (async () => {
      setLoading(true);
      try {
        const res = await fetch(`/api/driver-schedule?from=${rangeFrom}&to=${rangeTo}`, { credentials: "include", cache: "no-store" });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data?.error || "Nem sikerült betölteni a beosztást.");
        if (ignore) return;
        setEntries(data.entries || []);
        setError(null);
      } catch (err) {
        if (!ignore) setError(err instanceof Error ? err.message : "Hiba történt.");
      } finally {
        if (!ignore) setLoading(false);
      }
    })();
    return () => {
      ignore = true;
    };
  }, [rangeFrom, rangeTo, refreshTick]);

  const reload = useCallback(() => setRefreshTick((t) => t + 1), []);

  const visibleEntries = useMemo(
    () => entries.filter((e) => kindFilter[e.kind] && (!driverFilter || entryHasDriver(e, driverFilter))),
    [entries, kindFilter, driverFilter]
  );

  const entriesByDay = useMemo(() => {
    const map = new Map<string, ScheduleEntry[]>();
    for (const d of days) {
      const key = dateKey(d);
      const list = visibleEntries.filter((e) => entryOccursOn(e, key));
      // különjáratok elöl, azon belül első indulás szerint
      list.sort((a, b) => {
        if (a.kind !== b.kind) return a.kind === "special_run" ? -1 : b.kind === "special_run" ? 1 : a.kind.localeCompare(b.kind);
        return (a.departures?.[0]?.time || "").localeCompare(b.departures?.[0]?.time || "");
      });
      map.set(key, list);
    }
    return map;
  }, [days, visibleEntries]);

  const conflictsByDay = useMemo(() => {
    const map = new Map<string, Map<string, string>>();
    for (const d of days) {
      const key = dateKey(d);
      const c = conflictsForDay(entries, key);
      if (c.size) map.set(key, c);
    }
    return map;
  }, [days, entries]);

  const monthStats = useMemo(() => {
    const { first, last } = monthRange(cursor);
    const from = dateKey(first);
    const to = dateKey(last);
    let offDays = 0;
    let leaveDays = 0;
    let runs = 0;
    for (const d of days) {
      const key = dateKey(d);
      if (key < from || key > to) continue;
      for (const e of entriesByDay.get(key) || []) {
        if (e.kind === "day_off") offDays += e.driverIds.length;
        else if (e.kind === "leave") leaveDays += e.driverIds.length;
        else runs += Math.max(1, e.departures?.length || 0);
      }
    }
    return { offDays, leaveDays, runs };
  }, [cursor, days, entriesByDay]);

  function shiftMonth(delta: number) {
    setCursor((c) => new Date(c.getFullYear(), c.getMonth() + delta, 1));
  }

  async function removeEntry(e: ScheduleEntry) {
    const what = e.kind === "special_run" ? `a(z) „${e.title}” különjáratot (minden napját)` : `ezt a ${SCHEDULE_KIND_LABEL[e.kind].toLowerCase()}ot`;
    if (!window.confirm(`Biztosan törlöd ${what}? A naplóban megmarad.`)) return;
    const res = await fetch(`/api/driver-schedule?id=${e._id}`, { method: "DELETE", credentials: "include" });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return toasts.push("error", "Nem sikerült törölni", data?.error);
    toasts.push("success", "Törölve", "A változás a naplóba került.");
    reload();
  }

  async function toggleOccurrence(e: ScheduleEntry, day: string, cancel: boolean) {
    const res = await fetch("/api/driver-schedule", {
      method: "PATCH",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(cancel ? { id: e._id, cancelDay: day } : { id: e._id, restoreDay: day }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return toasts.push("error", "Nem sikerült menteni", data?.error);
    toasts.push("success", cancel ? "Ezen a napon nem megy" : "Ezen a napon újra megy");
    reload();
  }

  const monthTitle = (
    <h2 className="font-serif text-[26px] font-bold leading-tight tracking-tight text-slate-900">
      {HUN_MONTHS[cursor.getMonth()]} <span className="text-slate-400">{cursor.getFullYear()}</span>
    </h2>
  );

  return (
    <div className="min-h-dvh bg-gradient-to-br from-slate-50 via-indigo-50/30 to-violet-50/40 text-slate-900 antialiased">
      <div className="mx-auto w-full max-w-[1500px] px-4 pb-24 pt-[max(1.25rem,env(safe-area-inset-top))] sm:px-6">
        <header className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <Link
            href="/"
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-600 shadow-sm transition active:scale-95"
          >
            <ArrowLeft className="h-4 w-4" /> Központi naptár
          </Link>
          <div className="flex flex-wrap items-center gap-2">
            <button onClick={reload} className={secondaryBtn}>
              <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} /> Frissítés
            </button>
            <button onClick={() => setLogsFor({ title: "minden változás" })} className={secondaryBtn}>
              <History className="h-4 w-4" /> Napló
            </button>
            <button onClick={() => setEditing({ kind: "day_off", date: today })} className={secondaryBtn}>
              <CalendarOff className="h-4 w-4 text-sky-600" /> Szabadnap
            </button>
            <button onClick={() => setEditing({ kind: "leave", date: today })} className={secondaryBtn}>
              <Palmtree className="h-4 w-4 text-amber-600" /> Szabadság
            </button>
            <button onClick={() => setEditing({ kind: "special_run", date: today })} className={primaryBtn}>
              <Plus className="h-4 w-4" /> Különjárat
            </button>
          </div>
        </header>

        <div className="mb-6">
          <div className="mb-1 flex items-center gap-2 text-[10px] font-black uppercase tracking-[0.22em] text-slate-400">
            <CalendarRange className="h-3.5 w-3.5 text-indigo-600" /> Pannon Transfer · Diszpécser Központ
          </div>
          <h1 className="font-serif text-[30px] font-bold leading-tight tracking-tight sm:text-[36px]">Beosztás naptár</h1>
          <p className="mt-2 max-w-3xl text-sm leading-relaxed text-slate-500">
            Sofőrök szabadnapjai és szabadságai, valamint az állandó különjáratok (pl. Chengtou munkásszállítás reggel és este). Minden
            diszpécser látja és szerkesztheti, minden változás bekerül a naplóba.
          </p>
        </div>

        {/* Eszköztár */}
        <div className={`${cardClass} mb-5 flex flex-wrap items-center justify-between gap-4 px-5 py-4`}>
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-1 rounded-2xl border border-slate-200 bg-slate-100/80 p-1">
              <button onClick={() => shiftMonth(-1)} className="rounded-xl p-2 text-slate-600 transition hover:bg-white" aria-label="Előző hónap">
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                onClick={() => setCursor(new Date(new Date().getFullYear(), new Date().getMonth(), 1))}
                className="rounded-xl px-3 py-1.5 text-xs font-black uppercase tracking-wider text-slate-600 transition hover:bg-white"
              >
                Ma
              </button>
              <button onClick={() => shiftMonth(1)} className="rounded-xl p-2 text-slate-600 transition hover:bg-white" aria-label="Következő hónap">
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
            {monthTitle}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 rounded-2xl border border-slate-200 bg-slate-100/80 p-1">
              {(
                [
                  ["month", "Havi naptár", CalendarRange],
                  ["drivers", "Sofőrönként", Users],
                ] as const
              ).map(([id, label, Icon]) => (
                <button
                  key={id}
                  onClick={() => setView(id)}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-black uppercase tracking-wider transition ${
                    view === id ? "bg-white text-indigo-700 shadow-sm" : "text-slate-500 hover:text-slate-700"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" /> {label}
                </button>
              ))}
            </div>
            {(Object.keys(SCHEDULE_KIND_LABEL) as ScheduleKind[]).map((k) => (
              <button
                key={k}
                onClick={() => setKindFilter((f) => ({ ...f, [k]: !f[k] }))}
                className={`inline-flex items-center gap-1.5 rounded-2xl border px-3 py-2 text-xs font-bold transition ${
                  kindFilter[k] ? KIND_STYLE[k].chip : "border-slate-200 bg-white text-slate-400 line-through"
                }`}
              >
                <span className={`h-2 w-2 rounded-full ${kindFilter[k] ? KIND_STYLE[k].dot : "bg-slate-300"}`} />
                {SCHEDULE_KIND_LABEL[k]}
              </button>
            ))}
            <select
              value={driverFilter}
              onChange={(e) => setDriverFilter(e.target.value)}
              className="rounded-2xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 outline-none focus:border-indigo-400"
            >
              <option value="">Minden sofőr</option>
              {drivers.map((d) => (
                <option key={d._id} value={d._id}>
                  {d.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <StatCard label="Szabadnap a hónapban" value={monthStats.offDays} unit="sofőrnap" tone="sky" icon={CalendarOff} />
          <StatCard label="Szabadság a hónapban" value={monthStats.leaveDays} unit="sofőrnap" tone="amber" icon={Palmtree} />
          <StatCard label="Különjárat indulás" value={monthStats.runs} unit="indulás" tone="violet" icon={Bus} />
        </div>

        {error && <div className="mb-5 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-700">{error}</div>}

        {view === "month" ? (
          <MonthGrid
            days={days}
            cursor={cursor}
            today={today}
            entriesByDay={entriesByDay}
            conflictsByDay={conflictsByDay}
            loading={loading}
            onOpenDay={setOpenDay}
          />
        ) : (
          <DriverGrid
            cursor={cursor}
            today={today}
            drivers={driverFilter ? drivers.filter((d) => d._id === driverFilter) : drivers}
            entries={visibleEntries}
            conflictsByDay={conflictsByDay}
            onOpenDay={setOpenDay}
            onQuickAdd={(driverId, date) => setEditing({ kind: "day_off", date, driverId })}
          />
        )}
      </div>

      {openDay && (
        <DayModal
          day={openDay}
          entries={entries.filter((e) => entryOccursOn(e, openDay) || entryCancelledOn(e, openDay))}
          conflicts={conflictsByDay.get(openDay)}
          onClose={() => setOpenDay(null)}
          onAdd={(kind) => setEditing({ kind, date: openDay })}
          onEdit={(entry) => setEditing({ entry, kind: entry.kind })}
          onDelete={removeEntry}
          onToggleOccurrence={toggleOccurrence}
          onLogs={(entry) => setLogsFor({ entryId: entry._id, title: entry.kind === "special_run" ? entry.title || "Különjárat" : SCHEDULE_KIND_LABEL[entry.kind] })}
        />
      )}

      {editing && (
        <EntryForm
          key={editing.entry?._id || `${editing.kind}-${editing.date}-${editing.driverId}`}
          initial={editing}
          drivers={drivers}
          vehicles={vehicles}
          onClose={() => setEditing(null)}
          onSaved={(msg) => {
            setEditing(null);
            toasts.push("success", msg, "A változás a naplóba került.");
            reload();
          }}
          onError={(msg) => toasts.push("error", "Nem sikerült menteni", msg)}
        />
      )}

      {logsFor && <LogsModal entryId={logsFor.entryId} title={logsFor.title} onClose={() => setLogsFor(null)} />}

      <Toasts items={toasts.items} onDismiss={toasts.dismiss} />
    </div>
  );
}

function StatCard({
  label,
  value,
  unit,
  tone,
  icon: Icon,
}: {
  label: string;
  value: number;
  unit: string;
  tone: "sky" | "amber" | "violet";
  icon: typeof Bus;
}) {
  const toneCls = { sky: "bg-sky-50 text-sky-600 border-sky-100", amber: "bg-amber-50 text-amber-600 border-amber-100", violet: "bg-violet-50 text-violet-600 border-violet-100" }[tone];
  return (
    <div className={`${cardClass} flex items-center gap-4 px-5 py-4`}>
      <div className={`flex h-11 w-11 items-center justify-center rounded-2xl border ${toneCls}`}>
        <Icon className="h-5 w-5" />
      </div>
      <div>
        <div className={labelClass}>{label}</div>
        <div className="text-2xl font-black tracking-tight text-slate-900">
          {value} <span className="text-xs font-bold text-slate-400">{unit}</span>
        </div>
      </div>
    </div>
  );
}

function EntryChip({ entry, conflict }: { entry: ScheduleEntry; conflict?: boolean }) {
  const st = KIND_STYLE[entry.kind];
  const Icon = st.icon;
  const text =
    entry.kind === "special_run"
      ? `${entry.departures?.length ? entry.departures.map((d) => d.time).join(" · ") + " " : ""}${entry.title}`
      : entry.driverNames.join(", ");
  return (
    <div
      className={`flex items-center gap-1 truncate rounded-lg border px-1.5 py-0.5 text-[11px] font-bold leading-tight ${st.chip} ${
        conflict ? "ring-2 ring-rose-400" : ""
      }`}
      title={text}
    >
      <Icon className="h-3 w-3 shrink-0" />
      <span className="truncate">{text}</span>
    </div>
  );
}

function MonthGrid({
  days,
  cursor,
  today,
  entriesByDay,
  conflictsByDay,
  loading,
  onOpenDay,
}: {
  days: Date[];
  cursor: Date;
  today: string;
  entriesByDay: Map<string, ScheduleEntry[]>;
  conflictsByDay: Map<string, Map<string, string>>;
  loading: boolean;
  onOpenDay: (d: string) => void;
}) {
  return (
    <div className={`${cardClass} overflow-hidden`}>
      <div className="grid grid-cols-7 border-b border-slate-200 bg-slate-50/80">
        {WEEKDAY_ORDER.map((d) => (
          <div key={d} className="px-3 py-2.5 text-[10px] font-black uppercase tracking-[0.18em] text-slate-400">
            {WEEKDAY_LONG[d]}
          </div>
        ))}
      </div>
      <div className="relative grid grid-cols-7">
        {loading && (
          <div className="absolute inset-0 z-10 flex items-center justify-center bg-white/50">
            <Loader2 className="h-6 w-6 animate-spin text-indigo-500" />
          </div>
        )}
        {days.map((d) => {
          const key = dateKey(d);
          const inMonth = d.getMonth() === cursor.getMonth();
          const list = entriesByDay.get(key) || [];
          const conflicts = conflictsByDay.get(key);
          const weekend = d.getDay() === 0 || d.getDay() === 6;
          const holiday = getHuDayInfo(key);
          const festive = isFestive(holiday);
          return (
            <button
              key={key}
              onClick={() => onOpenDay(key)}
              className={`group flex min-h-[128px] flex-col gap-1 border-b border-r border-slate-100 p-2 text-left transition hover:bg-indigo-50/40 ${
                festive
                  ? `bg-gradient-to-br from-rose-50 via-amber-50/70 to-rose-100/60 ${inMonth ? "" : "opacity-60"}`
                  : holiday?.kind === "workday"
                    ? `bg-[repeating-linear-gradient(135deg,#f8fafc_0,#f8fafc_8px,#eef2f7_8px,#eef2f7_16px)] ${inMonth ? "" : "opacity-60"}`
                    : inMonth ? (weekend ? "bg-slate-50/50" : "bg-white") : "bg-slate-50/80 opacity-60"
              }`}
            >
              <div className="mb-0.5 flex items-center justify-between">
                <span
                  className={`flex h-7 w-7 items-center justify-center rounded-full text-[13px] font-black ${
                    key === today
                      ? "bg-indigo-600 text-white shadow-md shadow-indigo-600/30"
                      : festive
                        ? "bg-rose-600 text-white shadow-md shadow-rose-600/30"
                        : "text-slate-700"
                  }`}
                >
                  {d.getDate()}
                </span>
                {conflicts && (
                  <span title={Array.from(conflicts.values()).join("\n")}>
                    <AlertTriangle className="h-4 w-4 text-rose-500" />
                  </span>
                )}
              </div>
              {holiday && <HolidayBadge info={holiday} />}
              {list.slice(0, 4).map((e) => (
                <EntryChip key={e._id} entry={e} conflict={!!conflicts && e.driverIds.some((id) => conflicts.has(id))} />
              ))}
              {list.length > 4 && <span className="px-1 text-[11px] font-bold text-slate-400">+{list.length - 4} további</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function DriverGrid({
  cursor,
  today,
  drivers,
  entries,
  conflictsByDay,
  onOpenDay,
  onQuickAdd,
}: {
  cursor: Date;
  today: string;
  drivers: DriverLite[];
  entries: ScheduleEntry[];
  conflictsByDay: Map<string, Map<string, string>>;
  onOpenDay: (d: string) => void;
  onQuickAdd: (driverId: string, date: string) => void;
}) {
  const { first, last } = monthRange(cursor);
  const monthDays: Date[] = [];
  for (let d = new Date(first); d <= last; d.setDate(d.getDate() + 1)) monthDays.push(new Date(d));

  // Különjáratok sofőr nélkül is külön sorban látszanak
  const unassignedRuns = entries.filter((e) => e.kind === "special_run" && e.driverIds.length === 0);

  return (
    <div className={`${cardClass} overflow-hidden`}>
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-[11px]">
          <thead>
            <tr className="bg-slate-50/80">
              <th className="sticky left-0 z-10 min-w-[170px] border-b border-r border-slate-200 bg-slate-50 px-3 py-2 text-left text-[10px] font-black uppercase tracking-[0.18em] text-slate-400">
                Sofőr
              </th>
              {monthDays.map((d) => {
                const key = dateKey(d);
                const weekend = d.getDay() === 0 || d.getDay() === 6;
                const holiday = getHuDayInfo(key);
                return (
                  <th
                    key={key}
                    onClick={() => onOpenDay(key)}
                    title={holiday ? holiday.name : undefined}
                    className={`min-w-[38px] cursor-pointer border-b border-slate-200 px-1 py-1.5 text-center font-black ${
                      key === today
                        ? "bg-indigo-600 text-white"
                        : isFestive(holiday)
                          ? "bg-gradient-to-b from-rose-500 to-amber-500 text-white"
                          : holiday?.kind === "workday"
                            ? "bg-slate-200 text-slate-600"
                            : weekend ? "text-rose-400" : "text-slate-500"
                    }`}
                  >
                    <div className="text-[9px] uppercase opacity-80">{WEEKDAY_SHORT[d.getDay()]}</div>
                    <div className="text-[12px]">{d.getDate()}</div>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {drivers.length === 0 && (
              <tr>
                <td colSpan={monthDays.length + 1} className="px-4 py-10 text-center text-sm font-semibold text-slate-400">
                  Nincs sofőr a listában.
                </td>
              </tr>
            )}
            {drivers.map((drv) => (
              <tr key={drv._id} className="hover:bg-slate-50/60">
                <td className="sticky left-0 z-10 border-b border-r border-slate-100 bg-white px-3 py-1.5 text-[12.5px] font-bold text-slate-800">
                  {drv.name}
                </td>
                {monthDays.map((d) => {
                  const key = dateKey(d);
                  const mine = entries.filter((e) => entryHasDriver(e, drv._id) && entryOccursOn(e, key));
                  const conflict = conflictsByDay.get(key)?.get(drv._id);
                  const weekend = d.getDay() === 0 || d.getDay() === 6;
                  const festive = isFestive(getHuDayInfo(key));
                  return (
                    <td
                      key={key}
                      onClick={() => (mine.length ? onOpenDay(key) : onQuickAdd(drv._id, key))}
                      title={
                        conflict ||
                        (mine.length
                          ? mine.map((e) => (e.kind === "special_run" ? e.title : SCHEDULE_KIND_LABEL[e.kind])).join(", ")
                          : "Kattints szabadnap felvételéhez")
                      }
                      className={`cursor-pointer border-b border-slate-100 p-0.5 text-center ${festive ? "bg-rose-50/80" : weekend ? "bg-slate-50/70" : ""}`}
                    >
                      <div className="flex flex-col gap-0.5">
                        {mine.map((e) => (
                          <span
                            key={e._id}
                            className={`rounded-md border px-0.5 py-0.5 text-[9.5px] font-black ${KIND_STYLE[e.kind].cell} ${conflict ? "ring-2 ring-rose-400" : ""}`}
                          >
                            {KIND_STYLE[e.kind].short}
                          </span>
                        ))}
                        {mine.length === 0 && <span className="block h-5 rounded-md transition hover:bg-indigo-50" />}
                      </div>
                    </td>
                  );
                })}
              </tr>
            ))}
            {unassignedRuns.map((e) => (
              <tr key={e._id} className="bg-violet-50/30">
                <td className="sticky left-0 z-10 border-b border-r border-slate-100 bg-violet-50 px-3 py-1.5 text-[12px] font-bold text-violet-800">
                  {e.title} <span className="font-semibold text-violet-500">(nincs sofőr)</span>
                </td>
                {monthDays.map((d) => {
                  const key = dateKey(d);
                  const on = entryOccursOn(e, key);
                  return (
                    <td key={key} onClick={() => onOpenDay(key)} className="cursor-pointer border-b border-slate-100 p-0.5 text-center">
                      {on && <span className={`block rounded-md border px-0.5 py-0.5 text-[9.5px] font-black ${KIND_STYLE.special_run.cell}`}>KJ</span>}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap gap-4 border-t border-slate-100 px-5 py-3 text-[11px] font-bold text-slate-500">
        {(Object.keys(KIND_STYLE) as ScheduleKind[]).map((k) => (
          <span key={k} className="inline-flex items-center gap-1.5">
            <span className={`rounded-md border px-1 text-[9.5px] font-black ${KIND_STYLE[k].cell}`}>{KIND_STYLE[k].short}</span>
            {SCHEDULE_KIND_LABEL[k]}
          </span>
        ))}
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3 w-3 rounded ring-2 ring-rose-400" /> Ütközés (szabad, de be van osztva)
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3 w-5 rounded bg-gradient-to-r from-rose-500 to-amber-500" /> Munkaszüneti nap / ünnep
        </span>
        <span className="text-slate-400">Üres cellára kattintva szabadnap vehető fel.</span>
      </div>
    </div>
  );
}

function DayModal({
  day,
  entries,
  conflicts,
  onClose,
  onAdd,
  onEdit,
  onDelete,
  onToggleOccurrence,
  onLogs,
}: {
  day: string;
  entries: ScheduleEntry[];
  conflicts?: Map<string, string>;
  onClose: () => void;
  onAdd: (k: ScheduleKind) => void;
  onEdit: (e: ScheduleEntry) => void;
  onDelete: (e: ScheduleEntry) => void;
  onToggleOccurrence: (e: ScheduleEntry, day: string, cancel: boolean) => void;
  onLogs: (e: ScheduleEntry) => void;
}) {
  const d = parseDateKey(day);
  const runs = entries.filter((e) => e.kind === "special_run");
  const off = entries.filter((e) => e.kind !== "special_run");
  return (
    <Modal open onClose={onClose} title={`${formatHuDate(day)} · ${WEEKDAY_LONG[d.getDay()]}`} wide>
      {(() => {
        const holiday = getHuDayInfo(day);
        if (!holiday) return null;
        return (
          <div
            className={`mb-4 flex items-center gap-2.5 rounded-2xl px-4 py-3 text-sm font-black ${
              holiday.kind === "workday"
                ? "border border-slate-200 bg-slate-100 text-slate-700"
                : "bg-gradient-to-r from-rose-500 to-amber-500 text-white shadow-lg shadow-rose-500/20"
            }`}
          >
            <PartyPopper className="h-5 w-5 shrink-0" />
            <span>
              {holiday.kind === "holiday" ? "Munkaszüneti nap" : holiday.kind === "rest_day" ? "Áthelyezett pihenőnap" : "Áthelyezett munkanap"} · {holiday.name}
            </span>
          </div>
        );
      })()}
      {conflicts && conflicts.size > 0 && (
        <div className="mb-4 space-y-1.5">
          {Array.from(conflicts.values()).map((msg) => (
            <div key={msg} className="flex items-start gap-2 rounded-2xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-[13px] font-semibold text-rose-800">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> {msg}
            </div>
          ))}
        </div>
      )}

      <section className="mb-5">
        <div className={`${labelClass} mb-2`}>Különjáratok</div>
        {runs.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-200 px-4 py-3 text-sm text-slate-400">Ezen a napon nincs különjárat.</div>
        ) : (
          <ul className="space-y-2">
            {runs.map((e) => {
              const cancelled = entryCancelledOn(e, day);
              return (
                <li key={e._id} className={`rounded-2xl border px-4 py-3 ${cancelled ? "border-slate-200 bg-slate-50 opacity-70" : "border-violet-200 bg-violet-50/60"}`}>
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className={`flex items-center gap-2 text-[15px] font-black ${cancelled ? "text-slate-500 line-through" : "text-violet-900"}`}>
                        <Bus className="h-4 w-4" /> {e.title}
                      </div>
                      {cancelled && <div className="mt-0.5 text-xs font-bold text-rose-600">Ezen a napon kivételesen nem megy</div>}
                      {e.route && <div className="mt-0.5 text-[13px] font-semibold text-slate-600">{e.route}</div>}
                    </div>
                    <EntryActions entry={e} onEdit={onEdit} onDelete={onDelete} onLogs={onLogs} />
                  </div>
                  {!!e.departures?.length && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {e.departures.map((dep) => (
                        <span key={dep.time + dep.label} className="inline-flex items-center gap-1 rounded-xl border border-violet-200 bg-white px-2 py-1 text-xs font-bold text-violet-800">
                          <Clock className="h-3 w-3" /> {dep.time}
                          {dep.label ? ` · ${dep.label}` : ""}
                        </span>
                      ))}
                    </div>
                  )}
                  <div className="mt-2 grid gap-1 text-[13px] text-slate-600 sm:grid-cols-2">
                    <div>
                      <span className="font-bold text-slate-500">Sofőr: </span>
                      {e.driverNames.length ? e.driverNames.join(", ") : <span className="text-rose-600">nincs kiosztva</span>}
                    </div>
                    <div>
                      <span className="font-bold text-slate-500">Jármű: </span>
                      {[e.vehicleNames.join(", "), e.vehicleNote].filter(Boolean).join(" · ") || "–"}
                    </div>
                    <div className="sm:col-span-2 text-xs text-slate-500">
                      {describeWeekdays(e.weekdays)}, {formatHuDate(e.startDate)} – {e.endDate ? formatHuDate(e.endDate) : "visszavonásig"}
                    </div>
                    {e.note && <div className="sm:col-span-2 whitespace-pre-wrap text-xs text-slate-500">{e.note}</div>}
                  </div>
                  <button
                    onClick={() => onToggleOccurrence(e, day, !cancelled)}
                    className="mt-2 inline-flex items-center gap-1.5 text-xs font-bold text-slate-500 underline-offset-2 hover:text-slate-800 hover:underline"
                  >
                    {cancelled ? (
                      <>
                        <RotateCcw className="h-3.5 w-3.5" /> Ezen a napon mégis megy
                      </>
                    ) : (
                      <>
                        <X className="h-3.5 w-3.5" /> Csak ezen a napon nem megy
                      </>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className="mb-5">
        <div className={`${labelClass} mb-2`}>Szabadnap · szabadság</div>
        {off.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-200 px-4 py-3 text-sm text-slate-400">Ezen a napon mindenki dolgozik.</div>
        ) : (
          <ul className="space-y-2">
            {off.map((e) => {
              const Icon = KIND_STYLE[e.kind].icon;
              return (
                <li key={e._id} className={`flex flex-wrap items-start justify-between gap-2 rounded-2xl border px-4 py-3 ${KIND_STYLE[e.kind].chip}`}>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-[14px] font-black">
                      <Icon className="h-4 w-4" /> {e.driverNames.join(", ")}
                    </div>
                    <div className="mt-0.5 text-xs font-semibold opacity-80">
                      {SCHEDULE_KIND_LABEL[e.kind]} · {formatHuDate(e.startDate)}
                      {e.endDate && e.endDate !== e.startDate ? ` – ${formatHuDate(e.endDate)}` : ""}
                      {e.title ? ` · ${e.title}` : ""}
                    </div>
                    {e.note && <div className="mt-1 whitespace-pre-wrap text-xs opacity-80">{e.note}</div>}
                  </div>
                  <EntryActions entry={e} onEdit={onEdit} onDelete={onDelete} onLogs={onLogs} />
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <div className="flex flex-wrap justify-between gap-2 border-t border-slate-100 pt-4">
        <div className="flex flex-wrap gap-2">
          <button onClick={() => onAdd("day_off")} className={secondaryBtn}>
            <CalendarOff className="h-4 w-4 text-sky-600" /> Szabadnap
          </button>
          <button onClick={() => onAdd("leave")} className={secondaryBtn}>
            <Palmtree className="h-4 w-4 text-amber-600" /> Szabadság
          </button>
          <button onClick={() => onAdd("special_run")} className={primaryBtn}>
            <Plus className="h-4 w-4" /> Különjárat
          </button>
        </div>
        <button onClick={onClose} className={secondaryBtn}>
          Bezárás
        </button>
      </div>
    </Modal>
  );
}

function EntryActions({
  entry,
  onEdit,
  onDelete,
  onLogs,
}: {
  entry: ScheduleEntry;
  onEdit: (e: ScheduleEntry) => void;
  onDelete: (e: ScheduleEntry) => void;
  onLogs: (e: ScheduleEntry) => void;
}) {
  const btn = "rounded-xl border border-slate-200 bg-white p-1.5 text-slate-500 shadow-sm transition hover:text-slate-900";
  return (
    <div className="flex shrink-0 items-center gap-1.5">
      <button onClick={() => onLogs(entry)} className={btn} title="Napló">
        <History className="h-4 w-4" />
      </button>
      <button onClick={() => onEdit(entry)} className={btn} title="Szerkesztés">
        <Pencil className="h-4 w-4" />
      </button>
      <button onClick={() => onDelete(entry)} className={`${btn} hover:text-rose-600`} title="Törlés">
        <Trash2 className="h-4 w-4" />
      </button>
    </div>
  );
}

function EntryForm({
  initial,
  drivers,
  vehicles,
  onClose,
  onSaved,
  onError,
}: {
  initial: { entry?: ScheduleEntry; kind: ScheduleKind; date?: string; driverId?: string };
  drivers: DriverLite[];
  vehicles: VehicleLite[];
  onClose: () => void;
  onSaved: (msg: string) => void;
  onError: (msg: string) => void;
}) {
  const e = initial.entry;
  const kind = initial.kind;
  const isRun = kind === "special_run";
  const [title, setTitle] = useState(e?.title || "");
  const [driverIds, setDriverIds] = useState<string[]>(e?.driverIds || (initial.driverId ? [initial.driverId] : []));
  const [vehicleIds, setVehicleIds] = useState<string[]>(e?.vehicleIds || []);
  const [vehicleNote, setVehicleNote] = useState(e?.vehicleNote || "");
  const [startDate, setStartDate] = useState(e?.startDate || initial.date || dateKey(new Date()));
  const [endDate, setEndDate] = useState(e?.endDate || (isRun ? "" : initial.date || dateKey(new Date())));
  const [weekdays, setWeekdays] = useState<number[]>(e?.weekdays?.length ? e.weekdays : isRun ? [1, 2, 3, 4, 5] : []);
  const [departures, setDepartures] = useState<ScheduleDeparture[]>(
    e?.departures?.length ? e.departures : isRun ? [{ time: "06:00", label: "Reggel" }, { time: "18:00", label: "Este" }] : []
  );
  const [route, setRoute] = useState(e?.route || "");
  const [note, setNote] = useState(e?.note || "");
  const [saving, setSaving] = useState(false);

  // Szabadnapnál/szabadságnál egyetlen sofőr a megszokott, de több is választható
  function toggle(list: string[], id: string, set: (v: string[]) => void) {
    set(list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
  }

  async function save() {
    setSaving(true);
    try {
      const body = {
        ...(e ? { id: e._id } : {}),
        kind,
        title,
        driverIds,
        vehicleIds,
        vehicleNote,
        startDate,
        endDate: endDate || undefined,
        weekdays,
        departures: departures.filter((d) => d.time),
        route,
        note,
      };
      const res = await fetch("/api/driver-schedule", {
        method: e ? "PATCH" : "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || "Ismeretlen hiba");
      onSaved(e ? "Módosítás mentve" : `${SCHEDULE_KIND_LABEL[kind]} felvéve`);
    } catch (err) {
      onError(err instanceof Error ? err.message : "Ismeretlen hiba");
    } finally {
      setSaving(false);
    }
  }

  const heading = `${e ? "Szerkesztés" : "Új"} · ${SCHEDULE_KIND_LABEL[kind]}`;

  return (
    <Modal open onClose={onClose} title={heading} wide={isRun}>
      <div className="space-y-4">
        {isRun ? (
          <>
            <Field label="Járat neve">
              <input className={inputClass} value={title} onChange={(ev) => setTitle(ev.target.value)} placeholder="pl. Chengtou munkásszállítás" autoFocus />
            </Field>
            <Field label="Útvonal (opcionális)">
              <input className={inputClass} value={route} onChange={(ev) => setRoute(ev.target.value)} placeholder="pl. Debrecen, Nagyállomás → Chengtou gyár" />
            </Field>
          </>
        ) : null}

        <Field label={isRun ? "Sofőr(ök) – opcionális" : "Sofőr"}>
          <div className="flex max-h-44 flex-wrap gap-1.5 overflow-y-auto rounded-2xl border border-slate-200 p-2">
            {drivers.length === 0 && <span className="px-1 text-sm text-slate-400">Sofőrök betöltése…</span>}
            {drivers.map((d) => {
              const on = driverIds.includes(d._id);
              return (
                <button
                  type="button"
                  key={d._id}
                  onClick={() => toggle(driverIds, d._id, setDriverIds)}
                  className={`rounded-xl border px-2.5 py-1.5 text-xs font-bold transition ${
                    on ? "border-indigo-600 bg-indigo-600 text-white" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                  }`}
                >
                  {d.name}
                </button>
              );
            })}
          </div>
          {e && e.driverNames.some((n, i) => !drivers.find((d) => d._id === e.driverIds[i])) && (
            <p className="mt-1 text-xs text-amber-700">Mentéskor: {e.driverNames.join(", ")}</p>
          )}
        </Field>

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={isRun ? "Első nap" : "Első nap"}>
            <input type="date" className={inputClass} value={startDate} onChange={(ev) => {
              setStartDate(ev.target.value);
              if (!isRun && (!endDate || endDate < ev.target.value)) setEndDate(ev.target.value);
            }} />
          </Field>
          <Field label={isRun ? "Utolsó nap (üres = visszavonásig)" : "Utolsó nap"}>
            <input type="date" className={inputClass} value={endDate} min={startDate} onChange={(ev) => setEndDate(ev.target.value)} />
          </Field>
        </div>

        {isRun && (
          <>
            <Field label="Mely napokon megy">
              <div className="flex flex-wrap gap-1.5">
                {WEEKDAY_ORDER.map((d) => {
                  const on = weekdays.includes(d);
                  return (
                    <button
                      type="button"
                      key={d}
                      onClick={() => setWeekdays(on ? weekdays.filter((x) => x !== d) : [...weekdays, d])}
                      className={`w-12 rounded-xl border py-1.5 text-xs font-black transition ${
                        on ? "border-violet-600 bg-violet-600 text-white" : "border-slate-200 bg-white text-slate-500"
                      }`}
                    >
                      {WEEKDAY_SHORT[d]}
                    </button>
                  );
                })}
                <button type="button" onClick={() => setWeekdays([1, 2, 3, 4, 5])} className="rounded-xl px-2 text-xs font-bold text-slate-500 hover:text-slate-800">
                  H–P
                </button>
                <button type="button" onClick={() => setWeekdays([0, 1, 2, 3, 4, 5, 6])} className="rounded-xl px-2 text-xs font-bold text-slate-500 hover:text-slate-800">
                  Minden nap
                </button>
              </div>
              {weekdays.length === 0 && <p className="mt-1 text-xs text-slate-500">Ha egy napot sem jelölsz, minden nap megy.</p>}
            </Field>

            <Field label="Indulások egy napon">
              <div className="space-y-2">
                {departures.map((dep, i) => (
                  <div key={i} className="flex items-center gap-2">
                    <input
                      type="time"
                      className={`${inputClass} w-32`}
                      value={dep.time}
                      onChange={(ev) => setDepartures(departures.map((x, j) => (j === i ? { ...x, time: ev.target.value } : x)))}
                    />
                    <input
                      className={inputClass}
                      value={dep.label || ""}
                      placeholder="pl. Reggeli műszak"
                      onChange={(ev) => setDepartures(departures.map((x, j) => (j === i ? { ...x, label: ev.target.value } : x)))}
                    />
                    <button type="button" onClick={() => setDepartures(departures.filter((_, j) => j !== i))} className="rounded-xl p-2 text-slate-400 hover:text-rose-600" aria-label="Indulás törlése">
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                ))}
                <button type="button" onClick={() => setDepartures([...departures, { time: "", label: "" }])} className="inline-flex items-center gap-1.5 text-xs font-bold text-indigo-600">
                  <Plus className="h-3.5 w-3.5" /> Indulás hozzáadása
                </button>
              </div>
            </Field>

            <Field label="Autó(k) / busz(ok)">
              <div className="flex max-h-40 flex-wrap gap-1.5 overflow-y-auto rounded-2xl border border-slate-200 p-2">
                {vehicles.length === 0 && <span className="px-1 text-sm text-slate-400">Nincs jármű a listában.</span>}
                {vehicles.map((v) => {
                  const on = vehicleIds.includes(v._id);
                  return (
                    <button
                      type="button"
                      key={v._id}
                      onClick={() => toggle(vehicleIds, v._id, setVehicleIds)}
                      className={`rounded-xl border px-2.5 py-1.5 text-xs font-bold transition ${
                        on ? "border-violet-600 bg-violet-600 text-white" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                      }`}
                    >
                      {v.name}
                      {v.plates ? ` · ${v.plates}` : ""}
                    </button>
                  );
                })}
              </div>
              <input
                className={`${inputClass} mt-2`}
                value={vehicleNote}
                onChange={(ev) => setVehicleNote(ev.target.value)}
                placeholder="Szabad szöveg, pl. 2 busz + 1 Transit, vagy bérelt busz"
              />
            </Field>
          </>
        )}

        {!isRun && (
          <Field label="Rövid ok (opcionális)">
            <input className={inputClass} value={title} onChange={(ev) => setTitle(ev.target.value)} placeholder={kind === "leave" ? "pl. nyári szabadság" : "pl. pihenőnap"} />
          </Field>
        )}

        <Field label="Megjegyzés">
          <textarea className={`${inputClass} min-h-[70px]`} value={note} onChange={(ev) => setNote(ev.target.value)} />
        </Field>

        <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
          <button onClick={onClose} className={secondaryBtn}>
            Mégse
          </button>
          <button onClick={save} disabled={saving} className={primaryBtn}>
            {saving && <Loader2 className="h-4 w-4 animate-spin" />} Mentés
          </button>
        </div>
      </div>
    </Modal>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className={`${labelClass} mb-1.5 block`}>{label}</span>
      {children}
    </label>
  );
}

function LogsModal({ entryId, title, onClose }: { entryId?: string; title: string; onClose: () => void }) {
  const [logs, setLogs] = useState<ScheduleLog[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let ignore = false;
    (async () => {
      try {
        const qs = new URLSearchParams({ limit: "200" });
        if (entryId) qs.set("entryId", entryId);
        const res = await fetch(`/api/driver-schedule/logs?${qs}`, { credentials: "include", cache: "no-store" });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data?.error || "Nem sikerült betölteni a naplót.");
        if (!ignore) setLogs(data.logs || []);
      } catch (err) {
        if (!ignore) setError(err instanceof Error ? err.message : "Hiba");
      }
    })();
    return () => {
      ignore = true;
    };
  }, [entryId]);

  return (
    <Modal open onClose={onClose} title={`Napló · ${title}`} wide>
      {error && <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-700">{error}</div>}
      {!logs && !error && (
        <div className="flex items-center justify-center gap-2 py-10 text-sm text-slate-500">
          <Loader2 className="h-5 w-5 animate-spin" /> Betöltés…
        </div>
      )}
      {logs && logs.length === 0 && <div className="py-8 text-center text-sm text-slate-400">Még nincs bejegyzés a naplóban.</div>}
      {logs && logs.length > 0 && (
        <ol className="space-y-2">
          {logs.map((l) => (
            <LogRow key={l._id} log={l} />
          ))}
        </ol>
      )}
      <div className="mt-4 flex justify-end">
        <button onClick={onClose} className={secondaryBtn}>
          Bezárás
        </button>
      </div>
    </Modal>
  );
}

function LogRow({ log }: { log: ScheduleLog }) {
  const det = typeof log.details === "object" && log.details ? log.details : {};
  const tone =
    log.action === "schedule.deleted"
      ? "border-rose-200 bg-rose-50/60"
      : log.action === "schedule.override"
        ? "border-amber-200 bg-amber-50/70"
      : log.action === "schedule.created"
        ? "border-emerald-200 bg-emerald-50/60"
        : "border-slate-200 bg-white";
  const changes: { key: string; from: string; to: string }[] = [];
  if (det.before && det.after) {
    for (const key of Object.keys(FIELD_LABEL)) {
      const a = formatFieldValue(key, det.before[key]);
      const b = formatFieldValue(key, det.after[key]);
      if (a !== b) changes.push({ key, from: a, to: b });
    }
  }
  return (
    <li className={`rounded-2xl border px-4 py-3 ${tone}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div className="text-[13.5px] font-bold text-slate-800">
          {det.actorName || log.actor} <span className="font-semibold text-slate-500">· {ACTION_LABEL[log.action] || log.action}</span>
        </div>
        <div className="text-xs font-semibold text-slate-400">{formatTs(log.timestamp)}</div>
      </div>
      {det.summary && <div className="mt-0.5 text-[13px] text-slate-600">{det.summary}</div>}
      {det.note && <div className="mt-1 text-xs font-semibold text-amber-800">Indok: {det.note}</div>}
      {changes.length > 0 && (
        <ul className="mt-2 space-y-0.5 text-xs">
          {changes.map((c) => (
            <li key={c.key} className="text-slate-600">
              <span className="font-bold text-slate-500">{FIELD_LABEL[c.key]}:</span>{" "}
              <span className="text-rose-600 line-through">{c.from}</span> → <span className="font-semibold text-emerald-700">{c.to}</span>
            </li>
          ))}
        </ul>
      )}
      {log.actor && det.actorName && det.actorName !== log.actor && <div className="mt-1 text-[11px] text-slate-400">{log.actor}</div>}
    </li>
  );
}

