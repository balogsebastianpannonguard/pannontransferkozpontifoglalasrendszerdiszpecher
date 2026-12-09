/* eslint-disable @typescript-eslint/no-explicit-any -- a `bookings`/`ride_groups` dokumentumok laza Mongo dokumentumok */
/**
 * NI fejenkénti árak automatikus átvezetése (szerveroldal).
 *
 * Mikor fut: közös fuvar létrehozása / út hozzáadása / kivétele / szétbontás / típusváltás, valamint ha egy
 * közös fuvarban lévő (vagy NI) foglalás lemondásra kerül, változik az utasszáma vagy az útvonala.
 * Mit csinál: minden érintett NI standard foglalás árát a tarifa szerint újraszámolja
 * (fejenkénti ár az autóban ülő NI-s utasok száma szerint × a foglalás utasszáma).
 * Mit NEM: a VIP (fix autóár), a lezárt (befejezett/lemondott) utak, a felismerhetetlen útvonalak és a
 * diszpécser által kézzel beírt egyedi (nem tarifából jövő) árak érintetlenek maradnak.
 */
import { ObjectId } from "mongodb";
import { getMongoDb } from "./mongodb";
import { getBookingsCollection, updateBooking, type Booking } from "./bookings";
import { createAuditLog } from "./audit-logs";
import { billingBasisOf } from "./ride-groups-shared";
import {
  findNiRow,
  isNiTariffPrice,
  niPerPersonRate,
  niRouteLabel,
  niRouteOf,
  niSizeBandLabel,
  type NiPriceRow,
  type NiStandardTransferRow,
} from "./ni-pricing-shared";

export * from "./ni-pricing-shared";

export async function loadNiTariff(): Promise<NiStandardTransferRow[]> {
  const db = await getMongoDb();
  const doc: any = await db.collection("partner_pricing").findOne({ partnerKey: "ni" });
  if (!doc || doc.isActive === false) return [];
  const rows = Array.isArray(doc.meta?.standardTransfers) ? doc.meta.standardTransfers : [];
  return rows.filter(
    (r: any) =>
      r &&
      typeof r.grossOnePerson === "number" &&
      typeof r.twoPersonGrossPerPerson === "number" &&
      typeof r.threePersonGrossPerPerson === "number" &&
      typeof r.fourPlusGrossPerPerson === "number"
  );
}

function isNi(b: Booking): boolean {
  return billingBasisOf(b as any) === "per_person";
}

function isVip(b: Booking): boolean {
  return String((b as any).category || "").toLowerCase() === "vip";
}

function isClosed(b: Booking): boolean {
  return b.status === "cancelled" || b.status === "completed";
}

/** NI standard, élő foglalás – ez számít bele az autó létszámába. */
function countsForCar(b: Booking): boolean {
  return isNi(b) && !isVip(b) && b.status !== "cancelled";
}

/**
 * Az NI-foglalások árterve.
 * `carMates`: akik vele egy autóban ülnek (közös autónál a csoport tagjai, különben csak ő maga).
 */
export function planNiPrice(b: Booking, carMates: Booking[], tariff: NiStandardTransferRow[]): NiPriceRow {
  const travelers = Math.max(1, Math.round(Number(b.travelers) || 1));
  const carPax = carMates.filter(countsForCar).reduce((a, m) => a + Math.max(1, Math.round(Number(m.travelers) || 1)), 0) || travelers;
  const route = niRouteOf(b);
  const base: NiPriceRow = {
    bookingId: String(b._id),
    bookingCode: b.bookingCode,
    travelerName: b.travelerName,
    travelers,
    carPax,
    routeLabel: route ? niRouteLabel(route) : null,
    perPerson: null,
    expected: null,
    current: typeof b.price === "number" ? b.price : null,
    status: "ok",
  };
  if (isVip(b)) return { ...base, status: "vip" };
  if (isClosed(b)) return { ...base, status: "closed" };
  const row = route ? findNiRow(tariff, route) : null;
  if (!row) return { ...base, status: "unknown_route" };
  const perPerson = niPerPersonRate(row, carPax);
  const expected = perPerson * travelers;
  const currency = (b.priceCurrency || "HUF").toUpperCase();
  let status: NiPriceRow["status"] = "ok";
  if (b.price !== expected || currency !== "HUF") {
    status = currency === "HUF" && isNiTariffPrice(row, travelers, b.price) ? "update" : "manual";
  }
  return { ...base, perPerson, expected, status };
}

async function loadBookings(ids: string[]): Promise<Booking[]> {
  const valid = ids.filter((id) => ObjectId.isValid(id));
  if (valid.length === 0) return [];
  const col = await getBookingsCollection();
  const docs = await col
    .find({ _id: { $in: valid.map((id) => new ObjectId(id)) } } as any, { projection: { auditTrail: 0, viewedBy: 0 } })
    .toArray();
  return docs.map((d: any) => ({ ...d, _id: d._id.toString() }) as Booking);
}

/** A csoport NI-sorai (megjelenítéshez): közös autóban a csoport élő tagjai egy autónak számítanak. */
export function planNiForGroup(
  group: { kind: string; status: string },
  bookings: (Booking | null)[],
  tariff: NiStandardTransferRow[]
): NiPriceRow[] {
  const members = bookings.filter((b): b is Booking => !!b);
  const shared = group.kind === "shared" && group.status === "active";
  return members.filter(isNi).map((b) => planNiPrice(b, shared ? members : [b], tariff));
}

async function applyRows(rows: NiPriceRow[], actorEmail: string, reason: string): Promise<NiPriceRow[]> {
  const changed: NiPriceRow[] = [];
  for (const r of rows) {
    if (r.status !== "update" || r.expected === null) continue;
    const message = `NI tarifa: ${r.routeLabel}, ${niSizeBandLabel(r.carPax)} az autóban → ${r.perPerson} Ft/fő × ${r.travelers} fő (${reason})`;
    await updateBooking(
      r.bookingId,
      { price: r.expected, priceCurrency: "HUF" } as any,
      actorEmail,
      JSON.stringify({ message, changes: [{ field: "Ár", oldValue: r.current, newValue: r.expected }] })
    );
    await createAuditLog({
      timestamp: Date.now(),
      action: "booking.modified",
      actor: actorEmail,
      targetType: "booking",
      targetId: r.bookingId,
      details: JSON.stringify({ price: r.expected, priceCurrency: "HUF", niTariff: true, carPax: r.carPax, perPerson: r.perPerson, reason }),
    }).catch((err) => console.error("[ni-pricing] audit log failed", err));
    changed.push(r);
  }
  return changed;
}

/**
 * Az érintett foglalások NI-árainak átvezetése. Elég bármelyik érintett foglalás azonosítóját átadni:
 * ha aktív közös autóban van, az egész autó NI-utasait újraszámolja; ha önálló, csak őt.
 * Hibánál nem dob – az ár-átvezetés nem akaszthatja meg a fő műveletet –, csak naplóz.
 */
export async function syncNiPrices(bookingIds: string[], actorEmail: string, reason: string): Promise<NiPriceRow[]> {
  try {
    const unique = Array.from(new Set(bookingIds.filter((id) => id && ObjectId.isValid(id))));
    if (unique.length === 0) return [];
    const bookings = await loadBookings(unique);
    if (bookings.length === 0) return [];

    const db = await getMongoDb();
    const groupIds = Array.from(new Set(bookings.map((b: any) => String(b.rideGroupId || "")).filter((id) => ObjectId.isValid(id))));
    const groups: any[] = groupIds.length
      ? await db
          .collection("ride_groups")
          .find({ _id: { $in: groupIds.map((id) => new ObjectId(id)) }, status: "active" }, { projection: { history: 0 } })
          .toArray()
      : [];
    const groupById = new Map(groups.map((g) => [g._id.toString(), g]));

    // Csak akkor kell a tarifa, ha van NI-érintett.
    const groupMemberIds = groups.flatMap((g) => (g.members || []).map((m: any) => String(m.bookingId)));
    const allIds = Array.from(new Set([...unique, ...groupMemberIds]));
    const all = allIds.length > unique.length ? await loadBookings(allIds) : bookings;
    if (!all.some(isNi)) return [];
    const tariff = await loadNiTariff();
    if (tariff.length === 0) return [];
    const byId = new Map(all.map((b) => [String(b._id), b]));

    const rows: NiPriceRow[] = [];
    const done = new Set<string>();
    for (const g of groups) {
      const members = (g.members || []).map((m: any) => byId.get(String(m.bookingId))).filter(Boolean) as Booking[];
      for (const r of planNiForGroup({ kind: g.kind, status: g.status }, members, tariff)) {
        rows.push(r);
        done.add(r.bookingId);
      }
      members.forEach((m) => done.add(String(m._id)));
    }
    for (const b of bookings) {
      const id = String(b._id);
      if (done.has(id) || !isNi(b)) continue;
      const gid = String((b as any).rideGroupId || "");
      if (gid && groupById.has(gid)) continue;
      rows.push(planNiPrice(b, [b], tariff));
    }
    return await applyRows(rows, actorEmail, reason);
  } catch (err) {
    console.error("[ni-pricing] sync failed", err);
    return [];
  }
}
