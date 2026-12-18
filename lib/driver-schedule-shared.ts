// Beosztás naptár – közös típusok és segédfüggvények (kliens és szerver is használja).
// Három bejegyzéstípus: sofőr szabadnapja, sofőr szabadsága, illetve különjárat
// (pl. Chengtou munkásszállítás: minden reggel/este induló busz vagy több autó).

export type ScheduleKind = "day_off" | "leave" | "special_run";

export const SCHEDULE_KIND_LABEL: Record<ScheduleKind, string> = {
  day_off: "Szabadnap",
  leave: "Szabadság",
  special_run: "Különjárat",
};

export interface ScheduleDeparture {
  /** "HH:MM" */
  time: string;
  /** pl. "Reggeli műszak", "Esti visszaút" */
  label?: string;
}

export interface ScheduleEntry {
  _id: string;
  kind: ScheduleKind;
  /** Különjáratnál a járat neve (pl. "Chengtou munkásszállítás"); szabadnapnál/szabadságnál opcionális megjegyzés-cím */
  title?: string;
  driverIds: string[];
  /** Mentéskori nevek – ha a sofőrt később törlik, a naptár akkor is olvasható marad */
  driverNames: string[];
  vehicleIds: string[];
  vehicleNames: string[];
  /** Szabad szöveg a járműhöz, pl. "2 busz + 1 Transit" */
  vehicleNote?: string;
  /** "YYYY-MM-DD", első nap */
  startDate: string;
  /** "YYYY-MM-DD", utolsó nap (bezárólag). Különjáratnál üres = visszavonásig. */
  endDate?: string;
  /** Különjárat: a hét mely napjain megy (0 = vasárnap … 6 = szombat). Üres = minden nap. */
  weekdays?: number[];
  /** Különjárat indulásai egy napon belül */
  departures?: ScheduleDeparture[];
  /** Különjárat: honnan / hová */
  route?: string;
  /** Különjárat: azok a napok, amikor kivételesen nem megy */
  cancelledDates?: string[];
  note?: string;
  createdAt: number;
  createdBy: string;
  createdByName?: string;
  updatedAt: number;
  updatedBy: string;
  updatedByName?: string;
}

export type ScheduleEntryInput = Omit<
  ScheduleEntry,
  "_id" | "createdAt" | "createdBy" | "createdByName" | "updatedAt" | "updatedBy" | "updatedByName" | "driverNames" | "vehicleNames"
>;

export const WEEKDAY_SHORT = ["V", "H", "K", "Sze", "Cs", "P", "Szo"];
export const WEEKDAY_LONG = ["vasárnap", "hétfő", "kedd", "szerda", "csütörtök", "péntek", "szombat"];
/** Hétfővel kezdődő sorrend a választóhoz */
export const WEEKDAY_ORDER = [1, 2, 3, 4, 5, 6, 0];

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

export function isDateKey(v: unknown): v is string {
  return typeof v === "string" && DATE_RE.test(v);
}

export function isTimeKey(v: unknown): v is string {
  return typeof v === "string" && TIME_RE.test(v);
}

export function dateKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function parseDateKey(key: string): Date {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d);
}

/** Igaz, ha a bejegyzés az adott napon érvényes (különjáratnál a hét napját és a kivételeket is nézi). */
export function entryOccursOn(entry: ScheduleEntry, day: string): boolean {
  if (day < entry.startDate) return false;
  if (entry.endDate && day > entry.endDate) return false;
  if (entry.kind !== "special_run") return true;
  if (entry.cancelledDates?.includes(day)) return false;
  const wd = entry.weekdays || [];
  if (wd.length === 0 || wd.length === 7) return true;
  return wd.includes(parseDateKey(day).getDay());
}

/** Különjárat, ami ezen a napon kivételesen nem megy (a többi feltétel szerint menne). */
export function entryCancelledOn(entry: ScheduleEntry, day: string): boolean {
  if (entry.kind !== "special_run" || !entry.cancelledDates?.includes(day)) return false;
  return entryOccursOn({ ...entry, cancelledDates: [] }, day);
}

export function describeWeekdays(weekdays?: number[]): string {
  const wd = weekdays || [];
  if (wd.length === 0 || wd.length === 7) return "minden nap";
  const sorted = WEEKDAY_ORDER.filter((d) => wd.includes(d));
  if (sorted.join(",") === "1,2,3,4,5") return "hétköznap (H–P)";
  if (sorted.join(",") === "6,0") return "hétvégén";
  return sorted.map((d) => WEEKDAY_SHORT[d]).join(", ");
}

export function formatHuDate(key?: string): string {
  if (!key || !isDateKey(key)) return "–";
  const [y, m, d] = key.split("-");
  return `${y}. ${m}. ${d}.`;
}

export function describeEntry(e: Pick<ScheduleEntry, "kind" | "title" | "driverNames" | "startDate" | "endDate">): string {
  const who = e.driverNames.length ? e.driverNames.join(", ") : "nincs sofőr";
  const range =
    e.endDate && e.endDate !== e.startDate
      ? `${formatHuDate(e.startDate)} – ${formatHuDate(e.endDate)}`
      : e.endDate
        ? formatHuDate(e.startDate)
        : `${formatHuDate(e.startDate)}-tól`;
  if (e.kind === "special_run") return `${e.title || "Különjárat"} (${who}, ${range})`;
  return `${SCHEDULE_KIND_LABEL[e.kind]}: ${who}, ${range}`;
}
