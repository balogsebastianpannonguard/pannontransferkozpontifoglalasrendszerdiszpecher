/**
 * NI (National Instruments / Emerson) fejenkénti tarifa – a szerver és a kliens által is használt szabályok.
 *
 * Az NI standard transzfere fejenként fizet, és a fejenkénti ár attól függ, HÁNY NI-s utas ül egy autóban
 * (1 fő / 2 fő / 3 fő / 4+ fő sáv), valamint az útvonaltól (Debrecen / Nyíregyháza / Miskolc ↔ Budapest
 * reptér vagy belváros). A foglalás ára = fejenkénti ár × a foglalás utasszáma.
 *
 * Közös autóban ("shared" közös fuvar) az autóban ülő összes NI-s utas száma adja a sávot – így ha valaki
 * csatlakozik vagy lemond, minden NI-foglalás ára változik. Ezt a rendszer automatikusan átvezeti.
 * A VIP (V/S osztály) fix autóár, azt nem érinti.
 */

export type NiRegion = "debrecen" | "nyiregyhaza" | "miskolc";
export type NiBudapestEnd = "airport" | "city";

export interface NiStandardTransferRow {
  origin: string;
  destination: string;
  grossOnePerson: number;
  twoPersonGrossPerPerson: number;
  threePersonGrossPerPerson: number;
  fourPlusGrossPerPerson: number;
}

export const NI_REGION_LABEL: Record<NiRegion, string> = {
  debrecen: "Debrecen",
  nyiregyhaza: "Nyíregyháza",
  miskolc: "Miskolc",
};

export const NI_END_LABEL: Record<NiBudapestEnd, string> = {
  airport: "Budapest reptér",
  city: "Budapest belváros",
};

function norm(value?: string | null): string {
  return String(value || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "");
}

export function niRegionOf(address?: string | null): NiRegion | null {
  const a = norm(address);
  if (/debrecen/.test(a)) return "debrecen";
  if (/nyiregyhaz/.test(a)) return "nyiregyhaza";
  if (/miskolc/.test(a)) return "miskolc";
  return null;
}

/** Budapesti végpont: reptér vagy belváros (a "Budapest Airport", "Tribe Budapest Airport", "BUD" stb. reptér). */
export function niBudapestEndOf(address?: string | null): NiBudapestEnd | null {
  const a = norm(address);
  const airport = /repul|airport|repter|\bbud\b|liszt\s*ferenc|ferihegy/.test(a);
  const budapest = /budapest|\bbp\b|\b1\d{3}\s*bp|\b1\d{3}\s+budapest/.test(a);
  if (airport && (budapest || /\bbud\b|liszt\s*ferenc|ferihegy/.test(a))) return "airport";
  if (budapest) return "city";
  return null;
}

export interface NiRoute {
  region: NiRegion;
  end: NiBudapestEnd;
}

/** Az útvonal (bármelyik irányban): egyik vége vidéki régió, a másik budapesti reptér/belváros. */
export function niRouteOf(b: { fromAddress?: string | null; toAddress?: string | null }): NiRoute | null {
  const fromRegion = niRegionOf(b.fromAddress);
  const toRegion = niRegionOf(b.toAddress);
  const fromEnd = niBudapestEndOf(b.fromAddress);
  const toEnd = niBudapestEndOf(b.toAddress);
  if (fromRegion && !fromEnd && toEnd && !toRegion) return { region: fromRegion, end: toEnd };
  if (toRegion && !toEnd && fromEnd && !fromRegion) return { region: toRegion, end: fromEnd };
  return null;
}

export function niRouteLabel(r: NiRoute): string {
  return `${NI_REGION_LABEL[r.region]} ↔ ${NI_END_LABEL[r.end]}`;
}

/** A tarifa-sor kikeresése (az árlista "origin"/"destination" szövegéből). */
export function findNiRow(rows: NiStandardTransferRow[], route: NiRoute): NiStandardTransferRow | null {
  return (
    rows.find((r) => niRegionOf(r.origin) === route.region && (norm(r.destination).includes("belvaros") ? "city" : "airport") === route.end) ||
    null
  );
}

/** Fejenkénti bruttó ár annyi NI-s utasnál, ahányan egy autóban ülnek. */
export function niPerPersonRate(row: NiStandardTransferRow, carPax: number): number {
  const n = Math.max(1, Math.round(carPax || 1));
  if (n === 1) return row.grossOnePerson;
  if (n === 2) return row.twoPersonGrossPerPerson;
  if (n === 3) return row.threePersonGrossPerPerson;
  return row.fourPlusGrossPerPerson;
}

export function niSizeBandLabel(carPax: number): string {
  const n = Math.max(1, Math.round(carPax || 1));
  return n >= 4 ? "4+ fő" : `${n} fő`;
}

/**
 * Tarifából származó-e a foglalás mostani ára (bármelyik sávval) – csak ilyenkor írja át a rendszer magától.
 * A diszpécser által kézzel beírt egyedi árat nem bántjuk.
 */
export function isNiTariffPrice(row: NiStandardTransferRow, travelers: number, price: number | null | undefined): boolean {
  if (typeof price !== "number" || !Number.isFinite(price) || price <= 0) return true;
  const t = Math.max(1, Math.round(travelers || 1));
  return [1, 2, 3, 4].some((n) => niPerPersonRate(row, n) * t === price);
}

export type NiPriceStatus = "ok" | "update" | "manual" | "unknown_route" | "vip" | "closed";

export interface NiPriceRow {
  bookingId: string;
  bookingCode: string;
  travelerName?: string;
  travelers: number;
  /** Ennyi NI-s utas ül az autóban (ez adja a sávot). */
  carPax: number;
  routeLabel: string | null;
  perPerson: number | null;
  expected: number | null;
  current: number | null;
  status: NiPriceStatus;
}

export const NI_PRICE_STATUS_HINT: Record<NiPriceStatus, string> = {
  ok: "rendben",
  update: "frissítendő",
  manual: "kézi ár – nem írom át",
  unknown_route: "ismeretlen útvonal – kézi ár",
  vip: "VIP – fix autóár",
  closed: "lezárt út",
};
