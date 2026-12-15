/**
 * Összeültetés (közös fuvar) – a szerver és a kliens által is használt típusok és szabályok.
 * Szerveroldali függőség (mongodb) nélkül, hogy kliens komponensből is importálható legyen.
 *
 * Két fajtája van:
 *  - "shared": utasok összeültetése – több foglalás utasai EGYSZERRE ülnek egy autóban.
 *  - "chain":  utak összekötése – ugyanaz a sofőr és autó EGYMÁS UTÁN viszi le a foglalásokat.
 *
 * Minden manuális: a rendszer semmit nem von össze magától, és csak figyelmeztet, nem tilt.
 */
import { tripDurationMs, tripStartMs } from "./assignment-conflicts";
import { resolvePartnerMeta } from "./partner-meta";

export type RideGroupKind = "shared" | "chain";
export type RideGroupStatus = "active" | "dissolved";

export const RIDE_GROUP_KIND_LABEL: Record<RideGroupKind, string> = {
  shared: "Utasok összeültetése",
  chain: "Utak összekötése",
};

export const RIDE_GROUP_KIND_SHORT: Record<RideGroupKind, string> = {
  shared: "Közös autó",
  chain: "Összekötött utak",
};

export const RIDE_GROUP_KIND_HINT: Record<RideGroupKind, string> = {
  shared: "A kijelölt foglalások utasai egyszerre, egy autóban utaznak.",
  chain: "Ugyanaz a sofőr és autó egymás után viszi le az utakat.",
};

export interface RideGroupMember {
  bookingId: string;
  bookingCode: string;
  addedAt: number;
  addedBy: string;
  /**
   * Külön kiosztott út: ennek az útnak saját sofőrje/autója van (nem a csoporté). A csoport összesítőjéből
   * kimarad, külön megy ki a sofőrnek, és nem számít eltérésnek a csoport kiosztásához képest.
   */
  individual?: boolean;
}

/** A külön (utanként) kiosztott tagok foglalás-azonosítói. */
export function individualMemberIds(group: Pick<RideGroup, "members">): string[] {
  return group.members.filter((m) => m.individual).map((m) => m.bookingId);
}

export interface RideGroupHistoryEntry {
  timestamp: number;
  action: string;
  actor: string;
  details?: string;
}

export interface RideGroup {
  _id?: string;
  groupCode: string;
  kind: RideGroupKind;
  status: RideGroupStatus;
  /** A legkorábbi tag felvételi napja (YYYY-MM-DD) – listázáshoz és szűréshez. */
  date: string;
  /** A tagok a felvételi sorrendben (a tömb sorrendje = a sorrend). */
  members: RideGroupMember[];
  driverId?: string;
  driverName?: string;
  vehicleId?: string;
  vehicleName?: string;
  note?: string;
  driverNotifiedAt?: number;
  driverNotifiedBy?: string;
  /** Kinek ment ki utoljára az összesítő (egyenként kiosztott utaknál a csoportnak nincs saját sofőrje). */
  driverNotifiedDriverId?: string;
  /** Az utolsó összesítő tartalmának lenyomata – csak akkor megy új e-mail, ha ez változott. */
  driverNotifiedFingerprint?: string;
  /**
   * Sofőrönkénti kiküldések (ha a fuvar útjai több sofőr között oszlanak meg): sofőr-azonosító → utolsó kiküldés.
   * Egy sofőr mindig EGY e-mailt kap a fuvarban nála lévő összes útról.
   */
  driverSends?: Record<string, RideGroupDriverSend>;
  createdBy: string;
  createdByName?: string;
  createdAt: number;
  updatedAt: number;
  dissolvedAt?: number;
  dissolvedBy?: string;
  /** Közös ár (kapcsolható): a teljes fuvar ára, szétosztva a foglalásokra. */
  sharedPrice?: RideGroupSharedPrice;
  history: RideGroupHistoryEntry[];
}

export interface RideGroupDriverSend {
  at: number;
  by: string;
  /** A kiküldött tartalom lenyomata – csak akkor megy új e-mail, ha ez változott (vagy a diszpécser kéri). */
  fingerprint: string;
  /** Hány út volt a levélben. */
  count: number;
}

/** Egy sofőr „csomagja" a közös fuvarban: a nála lévő utak, amelyekről EGY e-mailt kap. */
export interface DriverBatch {
  driverId: string;
  driverName: string;
  vehicleNames: string[];
  bookingIds: string[];
  bookingCodes: string[];
  /** A csoport sofőrje-e (a régi, csoportos kiosztás szerinti). */
  isGroupDriver: boolean;
  lastSentAt?: number;
  lastSentBy?: string;
  /** not_sent: még nem ment ki; changed: kiküldés óta változott; sent: a sofőr a mostani állapotot ismeri. */
  state: "not_sent" | "changed" | "sent";
}

/** A közös ár szétosztásának módja. */
export type SharedPriceMode = "equal" | "travelers" | "manual";

export const SHARED_PRICE_MODE_LABEL: Record<SharedPriceMode, string> = {
  equal: "Egyenlően",
  travelers: "Utasszám szerint",
  manual: "Kézzel",
};

export interface SharedPriceShare {
  bookingId: string;
  bookingCode: string;
  /** Erre a foglalásra jutó rész. */
  amount: number;
  /** A foglalás ára a közös ár ELSŐ beírása előtt – ide lehet visszaállítani. */
  previousPrice?: number | null;
  previousCurrency?: string | null;
  /** "applied": beírva a foglalásra; "pending_approval": admin-jóváhagyásra vár (ártartományon kívül). */
  result: "applied" | "pending_approval";
}

export interface RideGroupSharedPrice {
  enabled: boolean;
  total: number;
  currency: string;
  mode: SharedPriceMode;
  shares: SharedPriceShare[];
  appliedAt: number;
  appliedBy: string;
  disabledAt?: number;
  disabledBy?: string;
}

/**
 * A közös ár szétosztása egész összegekre úgy, hogy a részek összege PONTOSAN a teljes ár legyen
 * (legnagyobb maradék módszer; döntetlennél a sorrendben előbbi kapja a maradékot).
 * Kézi módnál a megadott összegeket adja vissza (az összeg ellenőrzése a hívó dolga).
 */
export function splitSharedPrice(
  total: number,
  members: { bookingId: string; travelers?: number }[],
  mode: SharedPriceMode,
  manual?: Record<string, number>
): Record<string, number> {
  const out: Record<string, number> = {};
  if (members.length === 0) return out;
  if (mode === "manual") {
    for (const m of members) {
      const v = Number(manual?.[m.bookingId]);
      out[m.bookingId] = Number.isFinite(v) && v >= 0 ? Math.round(v) : 0;
    }
    return out;
  }
  const whole = Math.max(0, Math.round(total));
  const weights = members.map((m) => (mode === "travelers" ? Math.max(1, Math.round(Number(m.travelers) || 1)) : 1));
  const weightSum = weights.reduce((a, b) => a + b, 0);
  const raw = weights.map((w) => (whole * w) / weightSum);
  const floors = raw.map((r) => Math.floor(r));
  let remainder = whole - floors.reduce((a, b) => a + b, 0);
  const order = raw
    .map((r, i) => ({ i, frac: r - Math.floor(r) }))
    .sort((a, b) => b.frac - a.frac || a.i - b.i);
  for (const { i } of order) {
    if (remainder <= 0) break;
    floors[i] += 1;
    remainder -= 1;
  }
  members.forEach((m, i) => {
    out[m.bookingId] = floors[i];
  });
  return out;
}

/**
 * Díjazás alapja:
 *  - "per_person": fejenként fizet – CSAK az NI (National Instruments / Emerson). Közös autóban is mindenki a saját árát fizeti.
 *  - "per_car":    autónként fizet – minden más cég. Közös autóban EGY autó ára oszlik szét a foglalások között.
 */
export type BillingBasis = "per_person" | "per_car";

export interface BillingLike {
  portal?: string | null;
  companyName?: string | null;
  travelerEmail?: string | null;
  userEmail?: string | null;
}

export function billingBasisOf(b: BillingLike): BillingBasis {
  return resolvePartnerMeta(b)?.id === "ni" ? "per_person" : "per_car";
}

export const BILLING_BASIS_LABEL: Record<BillingBasis, string> = {
  per_person: "Fejenként fizet (NI)",
  per_car: "Autónként fizet",
};

/**
 * A közös árban résztvevő foglalások: a lemondottak és a fejenként fizető (NI) foglalások kimaradnak –
 * az NI utasok közös autóban is a saját árukat fizetik, a közös ár csak az autónként fizetők között oszlik szét.
 */
export function sharedPriceParticipants<T extends ({ _id?: string; status?: string } & BillingLike) | null>(bookings: T[]): NonNullable<T>[] {
  return bookings.filter((b): b is NonNullable<T> => !!b && b.status !== "cancelled" && billingBasisOf(b) === "per_car");
}

/** A fejenként fizető (NI), nem lemondott tagok – ők a közös árból kimaradnak. */
export function perPersonMembers<T extends ({ _id?: string; status?: string } & BillingLike) | null>(bookings: T[]): NonNullable<T>[] {
  return bookings.filter((b): b is NonNullable<T> => !!b && b.status !== "cancelled" && billingBasisOf(b) === "per_person");
}

/** A közös ár javasolt értéke (a szerver számolja a partner-árazásból) – a "Közös ár" kártya ezzel tölt elő. */
export interface SharedPriceSuggestion {
  total: number;
  currency: string;
  /** Rövid indoklás a diszpécsernek, pl. "1 autó: Opel/Ford (3-8 fő), 4 utas". */
  reason: string;
}

export interface SharedPriceMemberState {
  bookingId: string;
  bookingCode: string;
  share: number | null;
  currentPrice: number | null;
  currentCurrency: string;
  pendingApproval: boolean;
  /** A foglalás jelenlegi ára egyezik-e a közös árból rá jutó résszel. */
  inSync: boolean;
}

export interface SharedPriceState {
  members: SharedPriceMemberState[];
  /** A szétosztás óta változott a tagság (új/kivett/lemondott foglalás). */
  membersChanged: boolean;
  /** Valamelyik foglalás árát azóta máshol átírták. */
  pricesChanged: boolean;
}

/** A bekapcsolt közös ár és a foglalások jelenlegi árainak összevetése. */
export function computeSharedPriceState(
  sharedPrice: RideGroupSharedPrice | undefined,
  bookings: ({ _id?: string; bookingCode?: string; status?: string; price?: number; priceCurrency?: string; priceApprovalStatus?: string | null; priceApprovalRequest?: { requestedPrice?: number } | null } & BillingLike | null)[]
): SharedPriceState | null {
  if (!sharedPrice || !sharedPrice.enabled) return null;
  const participants = sharedPriceParticipants(bookings);
  const shareById = new Map(sharedPrice.shares.map((s) => [s.bookingId, s]));
  const members: SharedPriceMemberState[] = participants.map((b) => {
    const id = String(b._id);
    const share = shareById.get(id);
    const currentCurrency = b.priceCurrency || "HUF";
    const pendingApproval =
      b.priceApprovalStatus === "pending_approval" && !!share && b.priceApprovalRequest?.requestedPrice === share.amount;
    const inSync = !!share && ((b.price === share.amount && currentCurrency === sharedPrice.currency) || pendingApproval);
    return {
      bookingId: id,
      bookingCode: b.bookingCode || "",
      share: share ? share.amount : null,
      currentPrice: typeof b.price === "number" ? b.price : null,
      currentCurrency,
      pendingApproval,
      inSync,
    };
  });
  const participantIds = new Set(members.map((m) => m.bookingId));
  const membersChanged =
    members.some((m) => m.share === null) || sharedPrice.shares.some((s) => !participantIds.has(s.bookingId));
  const pricesChanged = members.some((m) => m.share !== null && !m.inSync);
  return { members, membersChanged, pricesChanged };
}

/** A foglaláson tárolt (denormalizált) csoport-adatok – a naptár, a lista és a részletező ebből dolgozik. */
export interface BookingRideGroupFields {
  rideGroupId?: string;
  rideGroupCode?: string;
  rideGroupKind?: RideGroupKind;
  /** A foglalás helye a sorrendben (1-től). */
  rideGroupOrder?: number;
  /** Hány foglalás van a csoportban. */
  rideGroupSize?: number;
}

/** A figyelmeztetésekhez szükséges foglalás-adatok. */
export interface GroupBookingLike {
  _id?: string;
  bookingCode?: string;
  travelerName?: string;
  companyName?: string;
  pickupDate?: string;
  pickupTime?: string;
  fromAddress?: string;
  toAddress?: string;
  category?: string;
  status?: string;
  travelers?: number;
  luggage?: number;
  assignedDriverId?: string;
  assignedVehicleId?: string;
  rideGroupId?: string;
}

export interface GroupVehicleLike {
  name?: string;
  seats?: number;
  condition?: string;
}

export interface GroupDriverLike {
  name?: string;
  status?: string;
}

export interface ExternalConflict {
  bookingId: string;
  bookingCode: string;
  pickupDate?: string;
  pickupTime?: string;
  resource: "driver" | "vehicle" | "both";
  /** Melyik csoporttaggal ütközik. */
  memberCode: string;
}

export type WarningLevel = "warning" | "info";

export interface GroupWarning {
  code: string;
  level: WarningLevel;
  message: string;
}

/** Az ennél nagyobb felvételi időkülönbség egy közös autóban már szokatlan. */
export const SHARED_MAX_SPREAD_MIN = 60;

function minutesOf(time?: string): number | null {
  const m = /^([01]?\d|2[0-3]):([0-5]\d)/.exec((time || "").trim());
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

function normalizePlace(value?: string): string {
  return (value || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function codeOf(b: GroupBookingLike): string {
  return b.bookingCode ? `#${b.bookingCode}` : "Ismeretlen foglalás";
}

/**
 * A csoport figyelmeztetései. A `bookings` a tagok a SORREND szerint (hiányzó/törölt foglalás: null).
 * A `driver`/`vehicle` a csoportra kiválasztott (vagy kiosztott) erőforrás, ha van.
 * Semmi nem tilt: a diszpécser a figyelmeztetések tudomásulvételével bármit megtehet.
 */
export function computeGroupWarnings(input: {
  kind: RideGroupKind;
  bookings: (GroupBookingLike | null)[];
  vehicle?: GroupVehicleLike | null;
  driver?: GroupDriverLike | null;
  driverId?: string;
  vehicleId?: string;
  /**
   * Amihez az egyedi eltérést mérjük: a csoport JELENLEGI kiosztása (ha van). Így egy új sofőr/autó
   * előnézeténél a csoport eddigi kiosztásán lévő tagok nem számítanak eltérőnek.
   */
  referenceDriverId?: string;
  referenceVehicleId?: string;
  externalConflicts?: ExternalConflict[];
  /** A külön (utanként) kiosztott utak – ezeknél a csoporttól eltérő sofőr/autó szándékos, nem figyelmeztetünk rá. */
  individualIds?: string[];
}): GroupWarning[] {
  const { kind, vehicle, driver } = input;
  const refDriverId = input.referenceDriverId || input.driverId;
  const refVehicleId = input.referenceVehicleId || input.vehicleId;
  const out: GroupWarning[] = [];
  const missing = input.bookings.filter((b) => !b).length;
  const bookings = input.bookings.filter((b): b is GroupBookingLike => !!b);

  if (missing > 0) {
    out.push({
      code: "missing_booking",
      level: "warning",
      message: `${missing} foglalás már nem létezik (törölték). Vedd ki a csoportból.`,
    });
  }

  if (bookings.length < 2) {
    out.push({
      code: "too_few",
      level: "warning",
      message: "A közös fuvarban kevesebb mint 2 foglalás van. Adj hozzá utat, vagy bontsd szét a csoportot.",
    });
  }

  const cancelled = bookings.filter((b) => b.status === "cancelled");
  if (cancelled.length > 0) {
    out.push({
      code: "cancelled_member",
      level: "warning",
      message: `Lemondott foglalás van a csoportban: ${cancelled.map(codeOf).join(", ")}.`,
    });
  }
  const completed = bookings.filter((b) => b.status === "completed");
  if (completed.length > 0) {
    out.push({
      code: "completed_member",
      level: "info",
      message: `Már befejezett foglalás van a csoportban: ${completed.map(codeOf).join(", ")}.`,
    });
  }

  const dates = Array.from(new Set(bookings.map((b) => (b.pickupDate || "").trim()).filter(Boolean)));
  if (dates.length > 1) {
    out.push({
      code: "different_dates",
      level: "warning",
      message: `A foglalások különböző napokra esnek (${dates.sort().join(", ")}).`,
    });
  }

  const missingTime = bookings.filter((b) => minutesOf(b.pickupTime) === null);
  if (missingTime.length > 0) {
    out.push({
      code: "missing_time",
      level: "warning",
      message: `Nincs érvényes felvételi idő: ${missingTime.map(codeOf).join(", ")}.`,
    });
  }

  // Sorrend vs. időpontok: a sorrendben később következő út ne induljon korábban.
  const live = bookings.filter((b) => b.status !== "cancelled");
  for (let i = 1; i < live.length; i++) {
    const prev = tripStartMs(live[i - 1]);
    const cur = tripStartMs(live[i]);
    if (prev !== null && cur !== null && cur < prev) {
      out.push({
        code: "order_not_chronological",
        level: "warning",
        message: `A sorrend nem időrendi: ${codeOf(live[i])} korábban indul, mint az előtte lévő ${codeOf(live[i - 1])}.`,
      });
      break;
    }
  }

  const totalPax = live.reduce((s, b) => s + (Number(b.travelers) || 0), 0);
  const totalLuggage = live.reduce((s, b) => s + (Number(b.luggage) || 0), 0);

  if (kind === "shared") {
    const mins = live.map((b) => minutesOf(b.pickupTime)).filter((m): m is number => m !== null);
    if (mins.length > 1) {
      const spread = Math.max(...mins) - Math.min(...mins);
      if (spread > SHARED_MAX_SPREAD_MIN) {
        out.push({
          code: "time_spread",
          level: "warning",
          message: `A felvételi időpontok között ${Math.floor(spread / 60)} óra ${spread % 60} perc a különbség – közös autónál ez sok.`,
        });
      }
    }
    const companies = Array.from(new Set(live.map((b) => (b.companyName || "").trim()).filter(Boolean)));
    if (companies.length > 1) {
      out.push({
        code: "mixed_companies",
        level: "warning",
        message: `Különböző cégek utasai ülnek egy autóban (${companies.join(", ")}).`,
      });
    }
    const destinations = new Set(live.map((b) => normalizePlace(b.toAddress)).filter(Boolean));
    if (destinations.size > 1) {
      out.push({
        code: "different_destinations",
        level: "info",
        message: `${destinations.size} különböző úti cél – a sofőr több helyen tesz ki utast.`,
      });
    }
    const origins = new Set(live.map((b) => normalizePlace(b.fromAddress)).filter(Boolean));
    if (origins.size > 1) {
      out.push({
        code: "different_origins",
        level: "info",
        message: `${origins.size} különböző felvételi hely – a sofőr több helyen vesz fel utast.`,
      });
    }
    if (vehicle && typeof vehicle.seats === "number" && vehicle.seats > 0 && totalPax > vehicle.seats) {
      out.push({
        code: "capacity",
        level: "warning",
        message: `Összesen ${totalPax} utas, de a(z) ${vehicle.name || "jármű"} csak ${vehicle.seats} férőhelyes.`,
      });
    }
  } else {
    // Összekötött utak: az egymást követő utak ne fedjék egymást (becsült menetidővel).
    for (let i = 1; i < live.length; i++) {
      const prevStart = tripStartMs(live[i - 1]);
      const curStart = tripStartMs(live[i]);
      if (prevStart === null || curStart === null || curStart < prevStart) continue;
      const prevEnd = prevStart + tripDurationMs(live[i - 1]);
      if (curStart < prevEnd) {
        const gapMin = Math.round((curStart - prevStart) / 60000);
        out.push({
          code: "chain_tight",
          level: "warning",
          message: `${codeOf(live[i])} csak ${gapMin} perccel ${codeOf(live[i - 1])} után indul – a becsült menetidő alapján a sofőr nem biztos, hogy odaér.`,
        });
      }
    }
    if (vehicle && typeof vehicle.seats === "number" && vehicle.seats > 0) {
      const over = live.filter((b) => (Number(b.travelers) || 0) > vehicle.seats!);
      if (over.length > 0) {
        out.push({
          code: "capacity",
          level: "warning",
          message: `Több utas, mint férőhely (${vehicle.seats}): ${over.map(codeOf).join(", ")}.`,
        });
      }
    }
  }

  if (vehicle && (typeof vehicle.seats !== "number" || vehicle.seats <= 0)) {
    out.push({
      code: "seats_unknown",
      level: "info",
      message: `A(z) ${vehicle.name || "jármű"} férőhelyszáma nincs megadva, ezért a kapacitást nem tudom ellenőrizni (${totalPax} utas, ${totalLuggage} csomag).`,
    });
  }
  if (vehicle?.condition === "not_working") {
    out.push({ code: "vehicle_not_working", level: "warning", message: `A(z) ${vehicle.name || "jármű"} szervizben van / nem használható.` });
  } else if (vehicle?.condition === "debrecen_only") {
    out.push({ code: "vehicle_debrecen_only", level: "info", message: `A(z) ${vehicle.name || "jármű"} csak Debrecenben használható.` });
  }
  if (driver && (driver.status === "inactive" || driver.status === "on_leave")) {
    out.push({
      code: "driver_unavailable",
      level: "warning",
      message: `${driver.name || "A sofőr"} jelenleg ${driver.status === "on_leave" ? "szabadságon van" : "inaktív"}.`,
    });
  }

  // Eltérő egyedi hozzárendelés: a tagok egy része más sofőrnél/autónál van, mint a csoport.
  if (refDriverId || refVehicleId) {
    const individual = new Set(input.individualIds || []);
    const off = live.filter(
      (b) =>
        b.status !== "completed" &&
        !individual.has(String(b._id || "")) &&
        ((b.assignedDriverId && refDriverId && b.assignedDriverId !== refDriverId) ||
          (b.assignedVehicleId && refVehicleId && b.assignedVehicleId !== refVehicleId))
    );
    if (off.length > 0) {
      out.push({
        code: "assignment_mismatch",
        level: "warning",
        message: `Más sofőrhöz/autóhoz van kiosztva: ${off.map(codeOf).join(", ")}. A csoport kiosztása felülírja.`,
      });
    }
  }

  const conflicts = input.externalConflicts || [];
  if (conflicts.length > 0) {
    const list = conflicts
      .slice(0, 4)
      .map((c) => {
        const who = c.resource === "both" ? "sofőr és autó" : c.resource === "driver" ? "sofőr" : "autó";
        return `#${c.bookingCode} (${[c.pickupDate, c.pickupTime].filter(Boolean).join(" ")}, ${who})`;
      })
      .join(", ");
    out.push({
      code: "resource_conflict",
      level: "warning",
      message: `A sofőrnek vagy az autónak ugyanekkor másik, csoporton kívüli útja is van: ${list}${conflicts.length > 4 ? ` és még ${conflicts.length - 4}` : ""}.`,
    });
  }

  return out;
}

export function hasBlockingWarnings(warnings: GroupWarning[]): boolean {
  return warnings.some((w) => w.level === "warning");
}

/** Összes ár pénznemenként (a számlázás foglalásonként marad, ez csak tájékoztató összesítés). */
export function sumPricesByCurrency(bookings: { price?: number; priceCurrency?: string; status?: string }[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const b of bookings) {
    if (b.status === "cancelled") continue;
    if (typeof b.price !== "number" || !Number.isFinite(b.price) || b.price <= 0) continue;
    const cur = b.priceCurrency || "HUF";
    out[cur] = (out[cur] || 0) + b.price;
  }
  return out;
}

export function rideGroupBadgeText(b: BookingRideGroupFields): string | null {
  if (!b.rideGroupId || !b.rideGroupCode) return null;
  const kind = b.rideGroupKind === "chain" ? "Összekötve" : "Közös autó";
  const pos = b.rideGroupOrder && b.rideGroupSize ? ` ${b.rideGroupOrder}/${b.rideGroupSize}` : "";
  return `${kind}${pos}`;
}
