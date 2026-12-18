// Magyarországi munkaszüneti napok (Mt. 102. §) – a beosztás naptár ünnepi színezéséhez.
// 2027: december 24. is munkaszüneti nap (Mt.-módosítás, Országgyűlés 2026. 11. 03.).
// Húsvét 2027: március 28., pünkösd: május 16.

export type HuDayKind = "holiday" | "rest_day" | "workday";

export interface HuDayInfo {
  kind: HuDayKind;
  name: string;
}

const HOLIDAYS: Record<string, string> = {
  "2027-01-01": "Újév",
  "2027-03-15": "Nemzeti ünnep (1848)",
  "2027-03-26": "Nagypéntek",
  "2027-03-28": "Húsvétvasárnap",
  "2027-03-29": "Húsvéthétfő",
  "2027-05-01": "A munka ünnepe",
  "2027-05-16": "Pünkösdvasárnap",
  "2027-05-17": "Pünkösdhétfő",
  "2027-08-20": "Államalapítás ünnepe",
  "2027-10-23": "Nemzeti ünnep (1956)",
  "2027-11-01": "Mindenszentek",
  "2027-12-24": "Szenteste",
  "2027-12-25": "Karácsony",
  "2027-12-26": "Karácsony másnapja",
};

// A munkarendről szóló miniszteri rendelet szerinti áthelyezések.
// 2027-re a rendelet 2026. december 18-ig nem jelent meg (és várhatóan nem is lesz áthelyezés,
// mert egyik ünnep sem esik keddre vagy csütörtökre). Ha megjelenik, ide kell beírni:
//   pihenőnap:  "2027-MM-DD": "Áthelyezett pihenőnap"
//   munkanap:   "2027-MM-DD": "Ledolgozós szombat (… helyett)"
const MOVED_REST_DAYS: Record<string, string> = {};
const MOVED_WORKDAYS: Record<string, string> = {};

/** Ünnep / áthelyezett pihenőnap / ledolgozós szombat az adott napon ("YYYY-MM-DD"), vagy null. */
export function getHuDayInfo(day: string): HuDayInfo | null {
  if (HOLIDAYS[day]) return { kind: "holiday", name: HOLIDAYS[day] };
  if (MOVED_REST_DAYS[day]) return { kind: "rest_day", name: MOVED_REST_DAYS[day] };
  if (MOVED_WORKDAYS[day]) return { kind: "workday", name: MOVED_WORKDAYS[day] };
  return null;
}
