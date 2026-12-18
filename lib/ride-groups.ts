/* eslint-disable @typescript-eslint/no-explicit-any -- a `bookings`/`users`/`vehicles` dokumentumok sémája a partner- és sofőrappal közös, laza Mongo dokumentumok */
/**
 * Összeültetés (közös fuvar) – szerveroldali műveletek.
 *
 * Adatmodell:
 *  - `ride_groups` kollekció: a csoport (tagok sorrendben, sofőr/jármű, megjegyzés, napló).
 *  - A tag foglalásokon denormalizált mezők (rideGroupId, rideGroupCode, rideGroupKind, rideGroupOrder, rideGroupSize),
 *    hogy a naptár, a lista, a részletező és a többi alkalmazás (sofőr, partner) külön lekérés nélkül lássa.
 *  - A kiosztás továbbra is foglalásonként történik (assignedDriverId/assignedVehicleId), így a sofőri
 *    alkalmazás és minden meglévő folyamat változatlanul működik.
 *
 * Egy foglalás egyszerre legfeljebb egy aktív csoportban lehet (atomikus "lefoglalással" biztosítva).
 */
import { ObjectId, type Collection } from "mongodb";
import { getMongoDb } from "./mongodb";
import { once } from "./once";
import {
  assignBooking,
  getBookingsCollection,
  markBookingTouchedByDispatcher,
  updateBooking,
  type Booking,
} from "./bookings";
import { releaseBookingAssignment } from "./booking-release";
import { createAuditLog } from "./audit-logs";
import { getDriversCollection } from "./drivers";
import { getVehicleCollection } from "./vehicles";
import { tripsOverlap } from "./assignment-conflicts";
import { sendEmail } from "./nodemailer";
import { buildDriverAssignmentEmail, buildDriverRideGroupEmail } from "./email-templates";
import { driverEmailPartner } from "./driver-email";
import { normalizePickupTime, readAdditionalPassengers, readExtraPickups, type AdditionalPassenger } from "./passengers";
import { checkDispatcherPriceRange, requestPriceApproval, withdrawPriceApproval, type PriceRange } from "./booking-price";
import { formatPrice, normalizeCurrency } from "./currency";
import { findDriverScheduleConflicts, logScheduleOverrides, type DriverScheduleConflict } from "./driver-schedule";
import { getPartnerPricingByKey, type PricingVehicle } from "./partner-pricing";
import { resolvePartnerMeta } from "./partner-meta";
import { loadNiTariff, planNiForGroup, syncNiPrices } from "./ni-pricing";
import {
  billingBasisOf,
  computeGroupWarnings,
  computeSharedPriceState,
  hasBlockingWarnings,
  individualMemberIds,
  RIDE_GROUP_KIND_LABEL,
  SHARED_PRICE_MODE_LABEL,
  sharedPriceParticipants,
  splitSharedPrice,
  type RideGroupSharedPrice,
  type SharedPriceMode,
  type SharedPriceSuggestion,
  type SharedPriceShare,
  type DriverBatch,
  type ExternalConflict,
  type GroupWarning,
  type RideGroup,
  type RideGroupKind,
  type RideGroupMember,
} from "./ride-groups-shared";

export * from "./ride-groups-shared";

const COLLECTION_NAME = "ride_groups";

export class RideGroupError extends Error {
  status: number;
  extra?: Record<string, unknown>;
  constructor(status: number, message: string, extra?: Record<string, unknown>) {
    super(message);
    this.status = status;
    this.extra = extra;
  }
}

export interface Actor {
  email: string;
  name?: string;
  /** "dispatcher" | "admin" – az ár-jóváhagyási szabályhoz kell (adminnál nincs ártartomány-ellenőrzés). */
  role?: string;
}

function actorName(actor: Actor): string {
  return (actor.name || "").trim() || actor.email;
}

type RideGroupDoc = Omit<RideGroup, "_id"> & { _id: ObjectId };

const MAX_SHARED_TOTAL = 100_000_000;

function convert(doc: RideGroupDoc | null): RideGroup | null {
  if (!doc) return null;
  return { ...doc, _id: doc._id.toString() } as RideGroup;
}

export async function getRideGroupsCollection(): Promise<Collection<RideGroupDoc>> {
  const db = await getMongoDb();
  return db.collection<RideGroupDoc>(COLLECTION_NAME);
}

export function initRideGroupIndexes() {
  return once("ride-group-indexes", async () => {
    const col = await getRideGroupsCollection();
    try {
      await Promise.all([
        col.createIndex({ groupCode: 1 }, { unique: true }),
        col.createIndex({ status: 1, date: 1 }),
        col.createIndex({ "members.bookingId": 1 }),
        col.createIndex({ driverId: 1 }),
        col.createIndex({ vehicleId: 1 }),
      ]);
    } catch {}
  });
}

function uniqueIds(ids: unknown): string[] {
  if (!Array.isArray(ids)) return [];
  const out: string[] = [];
  for (const raw of ids) {
    const id = typeof raw === "string" ? raw.trim() : "";
    if (id && ObjectId.isValid(id) && !out.includes(id)) out.push(id);
  }
  return out;
}

function generateGroupCode(date: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(date || "");
  const d = new Date();
  const ymd = m
    ? `${m[1].slice(2)}${m[2]}${m[3]}`
    : `${String(d.getFullYear()).slice(2)}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`;
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let rand = "";
  for (let i = 0; i < 4; i++) rand += chars.charAt(Math.floor(Math.random() * chars.length));
  return `KF-${ymd}-${rand}`;
}

function sortKey(b: Pick<Booking, "pickupDate" | "pickupTime">): string {
  return `${b.pickupDate || "9999-99-99"} ${b.pickupTime || "99:99"}`;
}

function earliestDate(bookings: Pick<Booking, "pickupDate" | "status">[]): string {
  const live = bookings.filter((b) => b.status !== "cancelled" && b.pickupDate);
  const pool = live.length > 0 ? live : bookings.filter((b) => b.pickupDate);
  return pool.map((b) => b.pickupDate).sort()[0] || "";
}

async function loadBookingsByIds(ids: string[]): Promise<Map<string, Booking>> {
  const col = await getBookingsCollection();
  const docs = await col
    .find({ _id: { $in: ids.map((id) => new ObjectId(id)) } } as any, { projection: { auditTrail: 0, viewedBy: 0 } })
    .toArray();
  const map = new Map<string, Booking>();
  for (const d of docs) map.set(d._id.toString(), { ...d, _id: d._id.toString() } as Booking);
  return map;
}

/** A csoport tagjai sorrendben (törölt foglalás helyén null). */
export async function loadGroupBookings(group: RideGroup): Promise<(Booking | null)[]> {
  const ids = group.members.map((m) => m.bookingId).filter((id) => ObjectId.isValid(id));
  const map = await loadBookingsByIds(ids);
  return group.members.map((m) => map.get(m.bookingId) || null);
}

async function pushBookingAudit(bookingIds: string[], actor: Actor, details: string) {
  if (bookingIds.length === 0) return;
  const col = await getBookingsCollection();
  const now = Date.now();
  await col.updateMany(
    { _id: { $in: bookingIds.map((id) => new ObjectId(id)) } } as any,
    {
      $set: { updatedAt: now },
      $push: { auditTrail: { timestamp: now, action: "ride_group", actor: actor.email, details } },
    } as any
  );
  await Promise.all(
    bookingIds.map((id) =>
      createAuditLog({
        timestamp: now,
        action: "booking.ride_group",
        actor: actor.email,
        targetType: "booking",
        targetId: id,
        details,
      }).catch((err) => console.error("[ride-groups] audit log failed", err))
    )
  );
}

/** A tagokon lévő denormalizált mezők frissítése a csoport aktuális állapota szerint. */
async function syncMemberFields(group: RideGroup) {
  const col = await getBookingsCollection();
  const size = group.members.length;
  if (size === 0) return;
  await col.bulkWrite(
    group.members.map((m, index) => ({
      updateOne: {
        filter: { _id: new ObjectId(m.bookingId), rideGroupId: group._id } as any,
        update: {
          $set: {
            rideGroupCode: group.groupCode,
            rideGroupKind: group.kind,
            rideGroupOrder: index + 1,
            rideGroupSize: size,
          },
        } as any,
      },
    })),
    { ordered: false }
  );
}

async function clearMemberFields(bookingIds: string[], groupId: string) {
  if (bookingIds.length === 0) return;
  const col = await getBookingsCollection();
  await col.updateMany(
    { _id: { $in: bookingIds.map((id) => new ObjectId(id)) }, rideGroupId: groupId } as any,
    { $unset: { rideGroupId: "", rideGroupCode: "", rideGroupKind: "", rideGroupOrder: "", rideGroupSize: "" } } as any
  );
}

/**
 * A foglalások atomikus "lefoglalása" a csoport számára: csak az kerül be, amelyik még nincs más aktív csoportban.
 * Ha bármelyik nem sikerül, a már lefoglaltakat visszaengedi, és hibát dob a foglaló csoportok kódjával.
 */
async function claimBookings(bookingIds: string[], groupId: string) {
  const col = await getBookingsCollection();
  const claimed: string[] = [];
  const failed: string[] = [];
  for (const id of bookingIds) {
    const res = await col.updateOne(
      {
        _id: new ObjectId(id),
        $or: [{ rideGroupId: { $exists: false } }, { rideGroupId: null }, { rideGroupId: "" }, { rideGroupId: groupId }],
      } as any,
      { $set: { rideGroupId: groupId } } as any
    );
    if (res.matchedCount === 1) claimed.push(id);
    else failed.push(id);
  }
  if (failed.length > 0) {
    await clearMemberFields(claimed, groupId);
    const docs = await col
      .find({ _id: { $in: failed.map((id) => new ObjectId(id)) } } as any, { projection: { bookingCode: 1, rideGroupCode: 1 } })
      .toArray();
    const list = docs.map((d: any) => `#${d.bookingCode}${d.rideGroupCode ? ` (${d.rideGroupCode})` : ""}`).join(", ");
    throw new RideGroupError(
      409,
      docs.length > 0
        ? `Ez a foglalás már egy másik közös fuvarban van: ${list}. Előbb ott vedd ki.`
        : "A foglalás nem található.",
      { bookingIds: failed }
    );
  }
}

function historyEntry(action: string, actor: Actor, details?: string) {
  return { timestamp: Date.now(), action, actor: actorName(actor), ...(details ? { details } : {}) };
}

export async function getRideGroup(id: string): Promise<RideGroup | null> {
  if (!ObjectId.isValid(id)) return null;
  await initRideGroupIndexes();
  const col = await getRideGroupsCollection();
  return convert(await col.findOne({ _id: new ObjectId(id) }));
}

async function requireActiveGroup(id: string): Promise<RideGroup> {
  const group = await getRideGroup(id);
  if (!group) throw new RideGroupError(404, "A közös fuvar nem található.");
  if (group.status !== "active") throw new RideGroupError(409, "Ez a közös fuvar már szét van bontva.");
  return group;
}

export async function listRideGroups(filter: {
  status?: "active" | "dissolved" | "all";
  fromDate?: string;
  toDate?: string;
  driverId?: string;
  vehicleId?: string;
  limit?: number;
} = {}): Promise<RideGroup[]> {
  await initRideGroupIndexes();
  const col = await getRideGroupsCollection();
  const query: Record<string, unknown> = {};
  const status = filter.status || "active";
  if (status !== "all") query.status = status;
  if (filter.fromDate || filter.toDate) {
    query.date = {
      ...(filter.fromDate ? { $gte: filter.fromDate } : {}),
      ...(filter.toDate ? { $lte: filter.toDate } : {}),
    };
  }
  if (filter.driverId) query.driverId = filter.driverId;
  if (filter.vehicleId) query.vehicleId = filter.vehicleId;
  const docs = await col
    .find(query as any, { projection: { history: 0 } })
    .sort({ date: status === "dissolved" ? -1 : 1, createdAt: 1 })
    .limit(Math.min(Math.max(filter.limit || 300, 1), 1000))
    .toArray();
  return docs.map((d) => convert({ ...d, history: [] } as RideGroupDoc)!);
}

/** A sofőrnek/autónak a csoporton kívüli, valamelyik taggal időben átfedő útjai. */
export async function findExternalConflicts(
  group: Pick<RideGroup, "_id">,
  bookings: (Booking | null)[],
  driverId?: string,
  vehicleId?: string
): Promise<ExternalConflict[]> {
  if (!driverId && !vehicleId) return [];
  const members = bookings.filter((b): b is Booking => !!b && b.status !== "cancelled");
  if (members.length === 0) return [];
  const memberIds = members.map((b) => new ObjectId(String(b._id)));
  const or: Record<string, string>[] = [];
  if (driverId) or.push({ assignedDriverId: driverId });
  if (vehicleId) or.push({ assignedVehicleId: vehicleId });
  const col = await getBookingsCollection();
  const others = await col
    .find(
      {
        _id: { $nin: memberIds },
        status: { $nin: ["completed", "cancelled"] },
        $or: or,
      } as any,
      { projection: { auditTrail: 0, viewedBy: 0 } }
    )
    .limit(500)
    .toArray();
  const out: ExternalConflict[] = [];
  for (const o of others as any[]) {
    if (group._id && o.rideGroupId === group._id) continue;
    const hit = members.find((m) => tripsOverlap(m, o));
    if (!hit) continue;
    const d = !!driverId && o.assignedDriverId === driverId;
    const v = !!vehicleId && o.assignedVehicleId === vehicleId;
    out.push({
      bookingId: o._id.toString(),
      bookingCode: o.bookingCode,
      pickupDate: o.pickupDate,
      pickupTime: o.pickupTime,
      resource: d && v ? "both" : d ? "driver" : "vehicle",
      memberCode: hit.bookingCode,
    });
  }
  return out;
}

/** Beosztás naptár szerinti ütközések (szabadnap, szabadság, különjárat) a csoport élő útjaira. */
async function scheduleConflictsFor(bookings: (Booking | null)[], driverId?: string): Promise<DriverScheduleConflict[]> {
  if (!driverId) return [];
  const live = bookings.filter((b): b is Booking => !!b && b.status !== "cancelled" && b.status !== "completed");
  try {
    return await findDriverScheduleConflicts(live, [driverId]);
  } catch (err) {
    console.error("[ride-groups] schedule check failed", err);
    return [];
  }
}

function scheduleWarnings(conflicts: DriverScheduleConflict[]): GroupWarning[] {
  return conflicts.map((c) => ({ code: "driver_schedule", level: "warning" as const, message: c.message }));
}

async function loadResources(driverId?: string, vehicleId?: string) {
  const [driverDoc, vehicleDoc] = await Promise.all([
    driverId && ObjectId.isValid(driverId)
      ? (await getDriversCollection()).findOne({ _id: new ObjectId(driverId), role: "driver" } as any)
      : Promise.resolve(null),
    vehicleId && ObjectId.isValid(vehicleId)
      ? (await getVehicleCollection()).findOne({ _id: new ObjectId(vehicleId) } as any)
      : Promise.resolve(null),
  ]);
  const driver = driverDoc
    ? {
        id: driverDoc._id.toString(),
        name: (driverDoc as any).name || (driverDoc as any).email || "Sofőr",
        email: (driverDoc as any).email as string | undefined,
        phone: (driverDoc as any).phone as string | undefined,
        status: ((driverDoc as any).driverStatus || ((driverDoc as any).isActivated || (driverDoc as any).status === "active" ? "active" : "inactive")) as string,
      }
    : null;
  const vehicle = vehicleDoc
    ? {
        id: vehicleDoc._id.toString(),
        name: (vehicleDoc as any).name as string,
        seats: typeof (vehicleDoc as any).seats === "number" ? ((vehicleDoc as any).seats as number) : undefined,
        condition: (vehicleDoc as any).condition as string | undefined,
        plates: (vehicleDoc as any).plates as string | undefined,
      }
    : null;
  return { driver, vehicle };
}

/** A csoport figyelmeztetései (opcionálisan egy tervezett sofőr/autó szerint). */
export async function evaluateGroup(
  group: RideGroup,
  bookings?: (Booking | null)[],
  planned?: { driverId?: string; vehicleId?: string }
): Promise<{ warnings: GroupWarning[]; conflicts: ExternalConflict[]; schedule: DriverScheduleConflict[] }> {
  const list = bookings || (await loadGroupBookings(group));
  const driverId = planned ? planned.driverId : group.driverId;
  const vehicleId = planned ? planned.vehicleId : group.vehicleId;
  const [{ driver, vehicle }, conflicts, schedule] = await Promise.all([
    loadResources(driverId, vehicleId),
    findExternalConflicts(group, list, driverId, vehicleId),
    scheduleConflictsFor(list, driverId),
  ]);
  const warnings = computeGroupWarnings({
    kind: group.kind,
    bookings: list,
    driver,
    vehicle,
    driverId,
    vehicleId,
    referenceDriverId: group.driverId,
    referenceVehicleId: group.vehicleId,
    externalConflicts: conflicts,
    individualIds: individualMemberIds(group),
  });
  warnings.push(...scheduleWarnings(schedule));
  return { warnings, conflicts, schedule };
}

async function insertGroupWithUniqueCode(doc: Omit<RideGroupDoc, "groupCode">): Promise<RideGroup> {
  const col = await getRideGroupsCollection();
  for (let attempt = 0; attempt < 10; attempt++) {
    const groupCode = generateGroupCode(doc.date);
    try {
      await col.insertOne({ ...doc, groupCode } as RideGroupDoc);
      return convert({ ...doc, groupCode } as RideGroupDoc)!;
    } catch (err: any) {
      if (err?.code === 11000 && attempt < 9) continue;
      throw err;
    }
  }
  throw new RideGroupError(500, "Nem sikerült egyedi kódot generálni.");
}

/** A kijelöltek közül melyik aktív csoportba kell a többit betenni (ha van ilyen): a legtöbb tagúba, egyezésnél a legrégebbibe. */
async function findJoinTarget(bookings: Booking[]): Promise<RideGroup | null> {
  const refIds = Array.from(
    new Set(bookings.map((b) => String((b as any).rideGroupId || "")).filter((id) => id && ObjectId.isValid(id)))
  );
  if (refIds.length === 0) return null;
  const col = await getRideGroupsCollection();
  const groups = (
    await col.find({ _id: { $in: refIds.map((id) => new ObjectId(id)) }, status: "active" } as any, { projection: { history: 0 } }).toArray()
  ).map((d) => convert({ ...d, history: [] } as RideGroupDoc)!);
  if (groups.length === 0) return null;
  groups.sort((a, b) => b.members.length - a.members.length || a.createdAt - b.createdAt);
  return groups[0];
}

export async function createRideGroup(
  input: { kind: RideGroupKind; bookingIds: unknown; note?: string },
  actor: Actor
): Promise<{ group: RideGroup; joined: boolean }> {
  await initRideGroupIndexes();
  const kind: RideGroupKind = input.kind === "chain" ? "chain" : "shared";
  const ids = uniqueIds(input.bookingIds);
  if (ids.length < 2) throw new RideGroupError(400, "Legalább 2 foglalást jelölj ki az összeültetéshez.");
  if (ids.length > 30) throw new RideGroupError(400, "Egy közös fuvarba legfeljebb 30 foglalás tehető.");

  const map = await loadBookingsByIds(ids);
  const missing = ids.filter((id) => !map.has(id));
  if (missing.length > 0) throw new RideGroupError(404, "A kijelölt foglalások egy része nem található (közben törölték?).");

  // Ha a kijelöltek között van, ami már egy aktív közös fuvarban van, NEM új csoport készül: a többit abba tesszük
  // (több érintett csoportnál a legnagyobba, a többi beleolvad).
  const target = await findJoinTarget(ids.map((id) => map.get(id)!));
  if (target) {
    const note = (input.note || "").trim().slice(0, 2000);
    let updated = await addMembers(String(target._id), ids, actor);
    if (note && !(updated.note || "").includes(note)) {
      updated = await updateNote(String(updated._id), updated.note ? `${updated.note}\n${note}` : note, actor);
    }
    return { group: updated, joined: true };
  }

  // Kezdeti sorrend: felvételi idő szerint (a diszpécser utána szabadon átrendezheti).
  const ordered = ids.map((id) => map.get(id)!).sort((a, b) => sortKey(a).localeCompare(sortKey(b)));
  const groupOid = new ObjectId();
  const groupId = groupOid.toString();
  await claimBookings(ordered.map((b) => String(b._id)), groupId);

  const now = Date.now();
  // Ha minden tag már ugyanannál a sofőrnél és autónál van, ezt vesszük át a csoportra.
  const first = ordered[0];
  const sameAssignment =
    !!first.assignedDriverId &&
    !!first.assignedVehicleId &&
    ordered.every((b) => b.assignedDriverId === first.assignedDriverId && b.assignedVehicleId === first.assignedVehicleId);

  const members: RideGroupMember[] = ordered.map((b) => ({
    bookingId: String(b._id),
    bookingCode: b.bookingCode,
    addedAt: now,
    addedBy: actorName(actor),
  }));
  const note = (input.note || "").trim().slice(0, 2000);

  let group: RideGroup;
  try {
    group = await insertGroupWithUniqueCode({
      _id: groupOid,
      kind,
      status: "active",
      date: earliestDate(ordered),
      members,
      ...(sameAssignment
        ? {
            driverId: first.assignedDriverId,
            driverName: first.assignedDriverName,
            vehicleId: first.assignedVehicleId,
            vehicleName: first.assignedVehicleName,
          }
        : {}),
      ...(note ? { note } : {}),
      createdBy: actor.email,
      createdByName: actorName(actor),
      createdAt: now,
      updatedAt: now,
      history: [
        historyEntry(
          "created",
          actor,
          `${RIDE_GROUP_KIND_LABEL[kind]}: ${ordered.map((b) => `#${b.bookingCode}`).join(", ")}`
        ),
      ],
    });
  } catch (err) {
    await clearMemberFields(ordered.map((b) => String(b._id)), groupId);
    throw err;
  }

  await syncMemberFields(group);
  await pushBookingAudit(
    members.map((m) => m.bookingId),
    actor,
    `Összeültetve – ${RIDE_GROUP_KIND_LABEL[kind]} (${group.groupCode}, ${members.length} út)`
  );
  await syncNiPrices(members.map((m) => m.bookingId), actor.email, `közös fuvar létrehozva (${group.groupCode})`);
  return { group, joined: false };
}

async function saveGroup(
  group: RideGroup,
  patch: Partial<Omit<RideGroupDoc, "_id" | "history">>,
  entry: ReturnType<typeof historyEntry>,
  unset: string[] = []
): Promise<RideGroup> {
  const col = await getRideGroupsCollection();
  const now = Date.now();
  const res = await col.findOneAndUpdate(
    { _id: new ObjectId(group._id) },
    {
      $set: { ...patch, updatedAt: now },
      ...(unset.length > 0 ? { $unset: Object.fromEntries(unset.map((k) => [k, ""])) } : {}),
      $push: { history: entry },
    } as any,
    { returnDocument: "after" }
  );
  if (!res) throw new RideGroupError(404, "A közös fuvar nem található.");
  return convert(res as RideGroupDoc)!;
}

/**
 * A céltól eltérő csoporthoz kötött foglalások "átemelése": ha valamelyik kijelölt foglalás már egy MÁSIK aktív
 * közös fuvarban van, onnan kivesszük (a sofőr/autó kiosztása és az ára megmarad). Ha a forrás-csoportban így
 * 2-nél kevesebb út maradna, azt a csoportot szétbontjuk – a két fuvar gyakorlatilag egyesül.
 * Az elárvult (szétbontott/nem létező csoportra mutató) hivatkozásokat is takarítja, hogy a betétel ne akadjon el.
 */
async function pullFromOtherGroups(
  bookingIds: string[],
  target: RideGroup,
  actor: Actor
): Promise<{ notes: string[]; affected: string[] }> {
  if (bookingIds.length === 0) return { notes: [], affected: [] };
  const col = await getRideGroupsCollection();
  const notes: string[] = [];
  /** A forrás-csoportokban maradt utak – az NI-áraik a kisebb létszám miatt változhatnak. */
  const affected: string[] = [];
  const targetOid = new ObjectId(target._id);
  const sources = await col
    .find({ status: "active", _id: { $ne: targetOid }, "members.bookingId": { $in: bookingIds } } as any)
    .toArray();

  for (const doc of sources) {
    const source = convert(doc)!;
    const moving = source.members.filter((m) => bookingIds.includes(m.bookingId));
    const remaining = source.members.filter((m) => !bookingIds.includes(m.bookingId));
    const movedCodes = moving.map((m) => `#${m.bookingCode}`).join(", ");
    affected.push(...remaining.map((m) => m.bookingId));
    await clearMemberFields(moving.map((m) => m.bookingId), source._id!);

    if (remaining.length < 2) {
      const leftIds = remaining.map((m) => m.bookingId).filter((id) => ObjectId.isValid(id));
      await clearMemberFields(leftIds, source._id!);
      const now = Date.now();
      await saveGroup(
        source,
        {
          members: remaining,
          status: "dissolved",
          dissolvedAt: now,
          dissolvedBy: actorName(actor),
          ...(source.sharedPrice?.enabled
            ? { sharedPrice: { ...source.sharedPrice, enabled: false, disabledAt: now, disabledBy: actorName(actor) } }
            : {}),
        },
        historyEntry(
          "dissolved",
          actor,
          `Egyesítve a(z) ${target.groupCode} közös fuvarral (átkerült: ${movedCodes}); a kiosztások és az árak megmaradtak`
        )
      );
      if (leftIds.length > 0) {
        await pushBookingAudit(leftIds, actor, `Közös fuvar szétbontva (${source.groupCode}) – a többi út átkerült ide: ${target.groupCode}`);
      }
      notes.push(`${source.groupCode} egyesítve`);
    } else {
      const remainingBookings = (await loadGroupBookings({ ...source, members: remaining })).filter((b): b is Booking => !!b);
      const updated = await saveGroup(
        source,
        { members: remaining, date: earliestDate(remainingBookings) || source.date },
        historyEntry("member_removed", actor, `Átkerült a(z) ${target.groupCode} közös fuvarba: ${movedCodes}`)
      );
      await syncMemberFields(updated);
      notes.push(`${movedCodes} átkerült innen: ${source.groupCode}`);
    }
  }

  // Elárvult hivatkozás: a foglalás egy már nem aktív (vagy nem létező) csoportra mutat – ez ne akadályozza a betételt.
  const bookingsCol = await getBookingsCollection();
  const linked = await bookingsCol
    .find(
      { _id: { $in: bookingIds.map((id) => new ObjectId(id)) }, rideGroupId: { $exists: true, $nin: [null, "", target._id] } } as any,
      { projection: { rideGroupId: 1 } }
    )
    .toArray();
  if (linked.length > 0) {
    const refIds = Array.from(new Set(linked.map((d: any) => String(d.rideGroupId)).filter((id) => ObjectId.isValid(id))));
    const activeRefs = new Set(
      (await col.find({ _id: { $in: refIds.map((id) => new ObjectId(id)) }, status: "active" } as any, { projection: { _id: 1 } }).toArray()).map(
        (g) => g._id.toString()
      )
    );
    for (const d of linked as any[]) {
      if (!activeRefs.has(String(d.rideGroupId))) await clearMemberFields([d._id.toString()], String(d.rideGroupId));
    }
  }
  return { notes, affected };
}

/** Új foglalás(ok) betétele. Ha a csoportnak már van sofőrje/autója, az új tagok is megkapják. */
export async function addMembers(groupId: string, bookingIdsRaw: unknown, actor: Actor): Promise<RideGroup> {
  const group = await requireActiveGroup(groupId);
  const existing = new Set(group.members.map((m) => m.bookingId));
  const ids = uniqueIds(bookingIdsRaw).filter((id) => !existing.has(id));
  if (ids.length === 0) throw new RideGroupError(400, "A kijelölt utak már mind ebben a közös fuvarban vannak.");
  if (group.members.length + ids.length > 30) throw new RideGroupError(400, "Egy közös fuvarba legfeljebb 30 foglalás tehető.");
  const map = await loadBookingsByIds(ids);
  if (ids.some((id) => !map.has(id))) throw new RideGroupError(404, "A kijelölt foglalások egy része nem található.");
  const cancelled = ids.map((id) => map.get(id)!).filter((b) => b.status === "cancelled");
  if (cancelled.length > 0) {
    throw new RideGroupError(400, `Lemondott foglalás nem tehető közös fuvarba: ${cancelled.map((b) => `#${b.bookingCode}`).join(", ")}.`);
  }

  // Ha valamelyik már egy másik közös fuvarban van, átemeljük ide (a másik fuvar ezzel egyesül ezzel).
  const { notes: pulled, affected: pulledAffected } = await pullFromOtherGroups(ids, group, actor);
  await claimBookings(ids, groupId);
  const now = Date.now();
  const added = ids.map((id) => map.get(id)!).sort((a, b) => sortKey(a).localeCompare(sortKey(b)));
  const members = [
    ...group.members,
    ...added.map((b) => ({ bookingId: String(b._id), bookingCode: b.bookingCode, addedAt: now, addedBy: actorName(actor) })),
  ];
  const allBookings = await loadGroupBookings({ ...group, members });
  const updated = await saveGroup(
    group,
    { members, date: earliestDate(allBookings.filter((b): b is Booking => !!b)) },
    historyEntry(
      "members_added",
      actor,
      `Betéve: ${added.map((b) => `#${b.bookingCode}`).join(", ")}${pulled.length > 0 ? ` (${pulled.join("; ")})` : ""}`
    )
  );
  await syncMemberFields(updated);
  await pushBookingAudit(
    added.map((b) => String(b._id)),
    actor,
    `Hozzáadva a közös fuvarhoz (${updated.groupCode})`
  );
  if (updated.driverId && updated.vehicleId && updated.driverName && updated.vehicleName) {
    for (const b of added) {
      if (b.status === "cancelled" || b.status === "completed") continue;
      await assignBooking(
        String(b._id),
        { driverId: updated.driverId, driverName: updated.driverName, vehicleId: updated.vehicleId, vehicleName: updated.vehicleName },
        actor.email
      );
      await markBookingTouchedByDispatcher(String(b._id));
    }
  }
  // NI fejenkénti árak: az autó létszáma változott (itt is, és ahonnan átkerült).
  await syncNiPrices([...updated.members.map((m) => m.bookingId), ...pulledAffected], actor.email, `út hozzáadva a közös fuvarhoz (${updated.groupCode})`);
  return updated;
}

/** Egy foglalás kivétele. A sofőr/autó kiosztás visszavonása a diszpécser döntése. */
export async function removeMember(
  groupId: string,
  bookingId: string,
  options: { releaseAssignment?: boolean; restorePrice?: boolean },
  actor: Actor
): Promise<RideGroup> {
  const group = await requireActiveGroup(groupId);
  const member = group.members.find((m) => m.bookingId === bookingId);
  if (!member) throw new RideGroupError(404, "Ez a foglalás nincs ebben a közös fuvarban.");
  const members = group.members.filter((m) => m.bookingId !== bookingId);
  const remaining = (await loadGroupBookings({ ...group, members })).filter((b): b is Booking => !!b);

  await clearMemberFields([bookingId], groupId);
  const updated = await saveGroup(
    group,
    { members, date: earliestDate(remaining) || group.date },
    historyEntry(
      "member_removed",
      actor,
      `Kivéve: #${member.bookingCode}${options.releaseAssignment ? " (sofőr/autó visszavonva)" : ""}${
        options.restorePrice ? " (eredeti ár visszaállítva)" : ""
      }`
    )
  );
  if (options.restorePrice && group.sharedPrice?.enabled) {
    await restoreSharePrices(group, [bookingId], actor);
  }
  await syncMemberFields(updated);
  await pushBookingAudit([bookingId], actor, `Kivéve a közös fuvarból (${group.groupCode})`);
  if (options.releaseAssignment && ObjectId.isValid(bookingId)) {
    await releaseBookingAssignment(bookingId, actor.email, `Hozzárendelés visszavonva – kivéve a közös fuvarból (${group.groupCode})`, {
      keepClosedStatus: true,
    });
  }
  // A kivett út újra önálló (a saját létszáma szerint), a bent maradtaknál kevesebben ülnek az autóban.
  await syncNiPrices([bookingId, ...members.map((m) => m.bookingId)], actor.email, `kivéve a közös fuvarból (${group.groupCode})`);
  return updated;
}

export async function reorderMembers(groupId: string, orderRaw: unknown, actor: Actor): Promise<RideGroup> {
  const group = await requireActiveGroup(groupId);
  const order = Array.isArray(orderRaw) ? orderRaw.map(String) : [];
  const current = group.members.map((m) => m.bookingId);
  if (order.length !== current.length || new Set(order).size !== order.length || order.some((id) => !current.includes(id))) {
    throw new RideGroupError(409, "A sorrend közben megváltozott. Frissítsd az oldalt.");
  }
  const byId = new Map(group.members.map((m) => [m.bookingId, m]));
  const members = order.map((id) => byId.get(id)!);
  const updated = await saveGroup(
    group,
    { members },
    historyEntry("reordered", actor, `Új sorrend: ${members.map((m) => `#${m.bookingCode}`).join(" → ")}`)
  );
  await syncMemberFields(updated);
  return updated;
}

/** Egy tag felvételi idejének módosítása – a foglaláson is átvezetve. */
export async function setMemberTime(
  groupId: string,
  bookingId: string,
  timeRaw: unknown,
  actor: Actor
): Promise<{ group: RideGroup; booking: Booking | null; passengerAlreadyNotified: boolean }> {
  const group = await requireActiveGroup(groupId);
  const member = group.members.find((m) => m.bookingId === bookingId);
  if (!member) throw new RideGroupError(404, "Ez a foglalás nincs ebben a közös fuvarban.");
  const time = typeof timeRaw === "string" ? timeRaw.trim() : "";
  const m = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(time);
  if (!m) throw new RideGroupError(400, "Az időpont formátuma ÓÓ:PP legyen (pl. 08:30).");
  const normalized = `${m[1].padStart(2, "0")}:${m[2]}`;
  const map = await loadBookingsByIds([bookingId]);
  const before = map.get(bookingId);
  if (!before) throw new RideGroupError(404, "A foglalás nem található.");
  if (before.pickupTime === normalized) {
    return { group, booking: before, passengerAlreadyNotified: false };
  }
  await updateBooking(
    bookingId,
    { pickupTime: normalized },
    actor.email,
    `Felvételi idő módosítva a közös fuvarban (${group.groupCode}): ${before.pickupTime || "–"} → ${normalized}`
  );
  const touched = await markBookingTouchedByDispatcher(bookingId);
  const updated = await saveGroup(
    group,
    {},
    historyEntry("time_changed", actor, `#${member.bookingCode}: ${before.pickupTime || "–"} → ${normalized}`)
  );
  await createAuditLog({
    timestamp: Date.now(),
    action: "booking.ride_group",
    actor: actor.email,
    targetType: "booking",
    targetId: bookingId,
    details: `Felvételi idő módosítva a közös fuvarban (${group.groupCode}): ${before.pickupTime || "–"} → ${normalized}`,
  }).catch(() => {});
  const after = touched || (await loadBookingsByIds([bookingId])).get(bookingId) || null;
  return { group: updated, booking: after, passengerAlreadyNotified: !!before.passengerNotified };
}

/**
 * Egy tag további felvételi pontjai: az utasok saját felvételi címeinek ideje (passengerTimes: utas-index → ÓÓ:PP)
 * és a diszpécser által felvett további pontok (extraPickups). A foglaláson tároljuk, a sofőr levele ebből dolgozik.
 */
export async function setMemberStops(
  groupId: string,
  bookingId: string,
  input: { passengerTimes?: unknown; extraPickups?: unknown },
  actor: Actor
): Promise<{ group: RideGroup; changed: boolean }> {
  const group = await requireActiveGroup(groupId);
  const member = group.members.find((m) => m.bookingId === bookingId);
  if (!member) throw new RideGroupError(404, "Ez a foglalás nincs ebben a közös fuvarban.");
  const map = await loadBookingsByIds([bookingId]);
  const before = map.get(bookingId);
  if (!before) throw new RideGroupError(404, "A foglalás nem található.");

  const times = input.passengerTimes && typeof input.passengerTimes === "object" ? (input.passengerTimes as Record<string, unknown>) : {};
  const passengers = readAdditionalPassengers(before.additionalPassengers).map((p, i): AdditionalPassenger => {
    if (!p.pickupAddress || !(String(i) in times)) return p;
    const raw = typeof times[String(i)] === "string" ? (times[String(i)] as string).trim() : "";
    const time = normalizePickupTime(raw);
    if (raw && !time) throw new RideGroupError(400, `Az időpont formátuma ÓÓ:PP legyen (${p.name}).`);
    const { pickupTime: _old, ...rest } = p;
    void _old;
    return time ? { ...rest, pickupTime: time } : rest;
  });

  if (input.extraPickups !== undefined && !Array.isArray(input.extraPickups)) {
    throw new RideGroupError(400, "Hibás felvételi pont lista.");
  }
  const rawExtras = (input.extraPickups as unknown[] | undefined) ?? (before.extraPickups as unknown[] | undefined) ?? [];
  if (rawExtras.length > 20) throw new RideGroupError(400, "Egy foglaláshoz legfeljebb 20 további felvételi pont adható.");
  for (const item of rawExtras) {
    const src = (item && typeof item === "object" ? item : {}) as Record<string, unknown>;
    const address = typeof src.address === "string" ? src.address.trim() : "";
    const rawTime = typeof src.time === "string" ? src.time.trim() : "";
    if (!address) throw new RideGroupError(400, "Minden további felvételi ponthoz adj meg címet (vagy töröld a sort).");
    if (rawTime && !normalizePickupTime(rawTime)) throw new RideGroupError(400, `Az időpont formátuma ÓÓ:PP legyen (${address}).`);
  }
  const extras = readExtraPickups(rawExtras);

  const hadPassengers = Array.isArray(before.additionalPassengers) && before.additionalPassengers.length > 0;
  const passengersChanged =
    hadPassengers && JSON.stringify(readAdditionalPassengers(before.additionalPassengers)) !== JSON.stringify(passengers);
  const extrasChanged = JSON.stringify(readExtraPickups(before.extraPickups)) !== JSON.stringify(extras);
  if (!passengersChanged && !extrasChanged) return { group, changed: false };

  const summary = [
    ...passengers.filter((p) => p.pickupAddress).map((p) => `${p.pickupTime || "–"} ${p.pickupAddress} (${p.name})`),
    ...extras.map((e) => `${e.time || "–"} ${e.address}${e.note ? ` (${e.note})` : ""}`),
  ].join("; ");
  const details = `Felvételi pontok módosítva a közös fuvarban (${group.groupCode}): ${summary || "nincs további pont"}`.slice(0, 1500);
  await updateBooking(
    bookingId,
    { ...(passengersChanged ? { additionalPassengers: passengers } : {}), ...(extrasChanged ? { extraPickups: extras } : {}) },
    actor.email,
    details
  );
  await markBookingTouchedByDispatcher(bookingId);
  const updated = await saveGroup(group, {}, historyEntry("stops_changed", actor, `#${member.bookingCode}: ${summary || "nincs további pont"}`.slice(0, 1500)));
  await createAuditLog({
    timestamp: Date.now(),
    action: "booking.ride_group",
    actor: actor.email,
    targetType: "booking",
    targetId: bookingId,
    details,
  }).catch(() => {});
  return { group: updated, changed: true };
}

export async function updateNote(groupId: string, noteRaw: unknown, actor: Actor): Promise<RideGroup> {
  const group = await requireActiveGroup(groupId);
  const note = (typeof noteRaw === "string" ? noteRaw : "").trim().slice(0, 2000);
  if ((group.note || "") === note) return group;
  return saveGroup(group, note ? { note } : {}, historyEntry("note", actor, note ? "Megjegyzés módosítva" : "Megjegyzés törölve"), note ? [] : ["note"]);
}

export async function changeKind(groupId: string, kindRaw: unknown, actor: Actor): Promise<RideGroup> {
  const group = await requireActiveGroup(groupId);
  const kind: RideGroupKind = kindRaw === "chain" ? "chain" : "shared";
  if (group.kind === kind) return group;
  const updated = await saveGroup(group, { kind }, historyEntry("kind", actor, `Típus: ${RIDE_GROUP_KIND_LABEL[kind]}`));
  await syncMemberFields(updated);
  await syncNiPrices(updated.members.map((m) => m.bookingId), actor.email, `közös fuvar típusa: ${RIDE_GROUP_KIND_LABEL[kind]} (${updated.groupCode})`);
  return updated;
}

/**
 * Sofőr és autó kiosztása a teljes csoportra (minden élő tagra).
 * Figyelmeztetésnél 409-et ad a listával; a diszpécser a tudomásulvétellel (acknowledgeWarnings) folytathatja.
 * Üres driverId+vehicleId: a csoport kiosztásának visszavonása minden tagon.
 */
export async function assignGroup(
  groupId: string,
  input: { driverId?: string; vehicleId?: string; acknowledgeWarnings?: boolean },
  actor: Actor
): Promise<{ group: RideGroup; warnings: GroupWarning[] }> {
  const group = await requireActiveGroup(groupId);
  const bookings = await loadGroupBookings(group);
  const live = bookings.filter((b): b is Booking => !!b && b.status !== "cancelled" && b.status !== "completed");
  const driverId = (input.driverId || "").trim();
  const vehicleId = (input.vehicleId || "").trim();

  if (!driverId && !vehicleId) {
    for (const b of live) {
      if (b.assignedDriverId || b.assignedVehicleId) {
        await releaseBookingAssignment(String(b._id), actor.email, `Hozzárendelés visszavonva a közös fuvarban (${group.groupCode})`, {
          keepClosedStatus: true,
        });
      }
    }
    const updated = await saveGroup(
      group,
      group.members.some((m) => m.individual) ? { members: group.members.map(withoutIndividual) } : {},
      historyEntry("unassigned", actor, "Sofőr és autó visszavonva minden útról"),
      ["driverId", "driverName", "vehicleId", "vehicleName"]
    );
    await pushBookingAudit(live.map((b) => String(b._id)), actor, `Közös fuvar (${group.groupCode}): sofőr és autó visszavonva`);
    return { group: updated, warnings: [] };
  }

  if (!driverId || !vehicleId) throw new RideGroupError(400, "Válassz sofőrt és autót is.");
  const { driver, vehicle } = await loadResources(driverId, vehicleId);
  if (!driver) throw new RideGroupError(404, "A kiválasztott sofőr nem található.");
  if (!vehicle) throw new RideGroupError(404, "A kiválasztott autó nem található.");

  const { warnings, schedule } = await evaluateGroup(group, bookings, { driverId, vehicleId });
  if (hasBlockingWarnings(warnings) && !input.acknowledgeWarnings) {
    throw new RideGroupError(409, "Figyelmeztetések vannak. Nézd át, és ha így is jó, vállald a kiosztást.", { warnings });
  }

  for (const b of live) {
    await assignBooking(
      String(b._id),
      { driverId, driverName: driver.name, vehicleId, vehicleName: vehicle.name },
      actor.email
    );
    await markBookingTouchedByDispatcher(String(b._id));
  }
  const ackText =
    hasBlockingWarnings(warnings) && input.acknowledgeWarnings
      ? ` – figyelmeztetések ellenére, vállalta: ${actorName(actor)} (${warnings
          .filter((w) => w.level === "warning")
          .map((w) => w.code)
          .join(", ")})`
      : "";
  // A csoportos kiosztás (mint eddig) minden élő útra érvényes – a külön kiosztás jelölése ezeken megszűnik.
  const liveIds = new Set(live.map((b) => String(b._id)));
  const updated = await saveGroup(
    group,
    {
      driverId,
      driverName: driver.name,
      vehicleId,
      vehicleName: vehicle.name,
      ...(group.members.some((m) => m.individual && liveIds.has(m.bookingId))
        ? { members: group.members.map((m) => (m.individual && liveIds.has(m.bookingId) ? withoutIndividual(m) : m)) }
        : {}),
    },
    historyEntry("assigned", actor, `${driver.name} · ${vehicle.name}${ackText}`)
  );
  await Promise.all(
    live.map((b) =>
      createAuditLog({
        timestamp: Date.now(),
        action: "booking.assigned",
        actor: actor.email,
        targetType: "booking",
        targetId: String(b._id),
        details: `${driver.name} - ${vehicle.name} (közös fuvar: ${group.groupCode})${ackText}`,
      }).catch(() => {})
    )
  );
  if (schedule.length && input.acknowledgeWarnings) {
    await logScheduleOverrides(schedule, actor, `közös fuvar ${group.groupCode}`).catch(() => {});
  }
  return { group: updated, warnings };
}

function withoutIndividual(m: RideGroupMember): RideGroupMember {
  if (!m.individual) return m;
  const { individual: _drop, ...rest } = m;
  void _drop;
  return rest;
}

/**
 * KÜLÖN kiosztás: sofőr és autó EGY útra a közös fuvaron belül (a többi út kiosztása nem változik).
 * Az út "külön kiosztott" jelölést kap, így a csoport összesítőjéből kimarad, és külön küldhető ki.
 * Figyelmeztetésnél 409-et ad a listával; a diszpécser a tudomásulvétellel folytathatja.
 * Üres driverId+vehicleId: ennek az egy útnak a kiosztása visszavonva.
 */
export async function assignMember(
  groupId: string,
  bookingId: string,
  input: { driverId?: string; vehicleId?: string; acknowledgeWarnings?: boolean },
  actor: Actor
): Promise<{ group: RideGroup; warnings: GroupWarning[] }> {
  const group = await requireActiveGroup(groupId);
  const member = group.members.find((m) => m.bookingId === bookingId);
  if (!member) throw new RideGroupError(404, "Ez a foglalás nincs ebben a közös fuvarban.");
  const booking = (await loadBookingsByIds([bookingId])).get(bookingId);
  if (!booking) throw new RideGroupError(404, "A foglalás nem található.");
  if (booking.status === "cancelled" || booking.status === "completed") {
    throw new RideGroupError(400, `A(z) #${booking.bookingCode} út már le van zárva, a kiosztása nem módosítható.`);
  }
  const driverId = (input.driverId || "").trim();
  const vehicleId = (input.vehicleId || "").trim();

  if (!driverId && !vehicleId) {
    if (booking.assignedDriverId || booking.assignedVehicleId) {
      await releaseBookingAssignment(bookingId, actor.email, `Hozzárendelés visszavonva erről az útról a közös fuvarban (${group.groupCode})`, {
        keepClosedStatus: true,
      });
    }
    const updated = await saveGroup(
      group,
      { members: group.members.map((m) => (m.bookingId === bookingId ? withoutIndividual(m) : m)) },
      historyEntry("member_unassigned", actor, `#${member.bookingCode}: sofőr és autó visszavonva`)
    );
    await pushBookingAudit([bookingId], actor, `Közös fuvar (${group.groupCode}): sofőr és autó visszavonva erről az útról`);
    return { group: updated, warnings: [] };
  }

  if (!driverId || !vehicleId) throw new RideGroupError(400, "Válassz sofőrt és autót is.");
  const { driver, vehicle } = await loadResources(driverId, vehicleId);
  if (!driver) throw new RideGroupError(404, "A kiválasztott sofőr nem található.");
  if (!vehicle) throw new RideGroupError(404, "A kiválasztott autó nem található.");

  const warnings: GroupWarning[] = [];
  const pax = Number(booking.travelers) || 0;
  if (typeof vehicle.seats === "number" && vehicle.seats > 0 && pax > vehicle.seats) {
    warnings.push({ code: "capacity", level: "warning", message: `#${booking.bookingCode}: ${pax} utas, de a(z) ${vehicle.name} csak ${vehicle.seats} férőhelyes.` });
  }
  if (vehicle.condition === "not_working") {
    warnings.push({ code: "vehicle_not_working", level: "warning", message: `A(z) ${vehicle.name} szervizben van / nem használható.` });
  } else if (vehicle.condition === "debrecen_only") {
    warnings.push({ code: "vehicle_debrecen_only", level: "info", message: `A(z) ${vehicle.name} csak Debrecenben használható.` });
  }
  if (driver.status === "inactive" || driver.status === "on_leave") {
    warnings.push({
      code: "driver_unavailable",
      level: "warning",
      message: `${driver.name} jelenleg ${driver.status === "on_leave" ? "szabadságon van" : "inaktív"}.`,
    });
  }
  const schedule = await scheduleConflictsFor([booking], driverId);
  warnings.push(...scheduleWarnings(schedule));
  const conflicts = await findExternalConflicts(group, [booking], driverId, vehicleId);
  if (conflicts.length > 0) {
    const list = conflicts
      .slice(0, 4)
      .map((c) => {
        const who = c.resource === "both" ? "sofőr és autó" : c.resource === "driver" ? "sofőr" : "autó";
        return `#${c.bookingCode} (${[c.pickupDate, c.pickupTime].filter(Boolean).join(" ")}, ${who})`;
      })
      .join(", ");
    warnings.push({
      code: "resource_conflict",
      level: "warning",
      message: `A sofőrnek vagy az autónak ugyanekkor másik, csoporton kívüli útja is van: ${list}${conflicts.length > 4 ? ` és még ${conflicts.length - 4}` : ""}.`,
    });
  }
  if (hasBlockingWarnings(warnings) && !input.acknowledgeWarnings) {
    throw new RideGroupError(409, "Figyelmeztetések vannak. Nézd át, és ha így is jó, vállald a kiosztást.", { warnings });
  }

  await assignBooking(bookingId, { driverId, driverName: driver.name, vehicleId, vehicleName: vehicle.name }, actor.email);
  await markBookingTouchedByDispatcher(bookingId);
  // Új sofőrhöz került az út: ő még nem kapott róla értesítést (a korábbi sofőrnek szóló kiküldés rá nem érvényes).
  if (booking.assignedDriverId && booking.assignedDriverId !== driverId && booking.driverNotified) {
    await (await getBookingsCollection()).updateOne(
      { _id: new ObjectId(bookingId) } as any,
      { $set: { driverNotified: false, driverAcknowledged: false } } as any
    );
  }
  const ackText =
    hasBlockingWarnings(warnings) && input.acknowledgeWarnings
      ? ` – figyelmeztetések ellenére, vállalta: ${actorName(actor)} (${warnings
          .filter((w) => w.level === "warning")
          .map((w) => w.code)
          .join(", ")})`
      : "";
  // Ha pont a csoport sofőrjét és autóját kapta, az út a csoport kiosztásán van (nem külön).
  const sameAsGroup = !!group.driverId && driverId === group.driverId && vehicleId === (group.vehicleId || "");
  const updated = await saveGroup(
    group,
    {
      members: group.members.map((m) =>
        m.bookingId === bookingId ? (sameAsGroup ? withoutIndividual(m) : { ...m, individual: true }) : m
      ),
    },
    historyEntry("member_assigned", actor, `#${member.bookingCode}: ${driver.name} · ${vehicle.name}${ackText}`)
  );
  await createAuditLog({
    timestamp: Date.now(),
    action: "booking.assigned",
    actor: actor.email,
    targetType: "booking",
    targetId: bookingId,
    details: `${driver.name} - ${vehicle.name} (külön kiosztva a közös fuvarban: ${group.groupCode})${ackText}`,
  }).catch(() => {});
  if (schedule.length && input.acknowledgeWarnings) {
    await logScheduleOverrides(schedule, actor, `#${member.bookingCode} (közös fuvar ${group.groupCode})`).catch(() => {});
  }
  return { group: updated, warnings };
}

/**
 * KÜLÖN ár: egy út árának beírása a közös fuvar oldaláról. Ugyanazok a szabályok, mint a foglalás oldalán
 * (ártartomány → jóváhagyás, napló). A közös ár és az NI-tarifa kártyái ezután jelzik, ha eltér tőlük.
 */
export async function setMemberPrice(
  groupId: string,
  bookingId: string,
  input: { price?: unknown; currency?: unknown },
  actor: Actor
): Promise<{ group: RideGroup; result: "applied" | "pending_approval" | "unchanged" }> {
  const group = await requireActiveGroup(groupId);
  const member = group.members.find((m) => m.bookingId === bookingId);
  if (!member) throw new RideGroupError(404, "Ez a foglalás nincs ebben a közös fuvarban.");
  const b = (await loadBookingsByIds([bookingId])).get(bookingId);
  if (!b) throw new RideGroupError(404, "A foglalás nem található.");
  const raw = typeof input.price === "string" ? input.price.replace(/\s+/g, "").replace(",", ".") : input.price;
  const price = Math.round(Number(raw));
  if (raw === "" || raw === null || raw === undefined || !Number.isFinite(price) || price < 0) {
    throw new RideGroupError(400, "Adj meg érvényes árat (0 vagy nagyobb szám).");
  }
  if (price > MAX_SHARED_TOTAL) throw new RideGroupError(400, "Ez az összeg irreálisan nagy. Ellenőrizd a beírt árat.");
  const currency = normalizeCurrency(input.currency ?? b.priceCurrency);
  const currentCurrency = b.priceCurrency || "HUF";
  if (b.price === price && currentCurrency === currency) return { group, result: "unchanged" };

  const range = await checkDispatcherPriceRange(b, price, currency, actor.role);
  if (range) {
    await requestPriceApproval(b, { requestedPrice: price, currency, reason: `Külön ár a közös fuvar (${group.groupCode}) oldaláról` }, actor);
    const updated = await saveGroup(
      group,
      {},
      historyEntry("member_price", actor, `#${member.bookingCode}: ${formatPrice(price, currency)} (jóváhagyásra vár)`)
    );
    return { group: updated, result: "pending_approval" };
  }
  if (b.priceApprovalStatus === "pending_approval") {
    await withdrawPriceApproval(bookingId, actor.email, `Jóváhagyási kérés visszavonva – új ár a közös fuvar (${group.groupCode}) oldaláról`);
  }
  const changes = [{ field: "Ár", oldValue: b.price, newValue: price }];
  if (currentCurrency !== currency) changes.push({ field: "Pénznem", oldValue: b.priceCurrency as any, newValue: currency as any });
  await updateBooking(
    bookingId,
    { price, priceCurrency: currency },
    actor.email,
    JSON.stringify({ message: `Ár beírva a közös fuvar (${group.groupCode}) oldaláról`, changes })
  );
  await markBookingTouchedByDispatcher(bookingId);
  await createAuditLog({
    timestamp: Date.now(),
    action: "booking.modified",
    actor: actor.email,
    targetType: "booking",
    targetId: bookingId,
    details: JSON.stringify({ price, priceCurrency: currency, rideGroup: group.groupCode, memberPrice: true }),
  }).catch((err) => console.error("[ride-groups] audit log failed", err));
  const updated = await saveGroup(
    group,
    {},
    historyEntry(
      "member_price",
      actor,
      `#${member.bookingCode}: ${typeof b.price === "number" ? formatPrice(b.price, currentCurrency) : "–"} → ${formatPrice(price, currency)}`
    )
  );
  return { group: updated, result: "applied" };
}

/** A külön kiküldés nyoma a csoport előzményeiben (maga a kiküldés a foglalás szokásos útján megy). */
export async function logMemberSent(groupId: string, bookingId: string, target: "driver" | "passenger", actor: Actor, note?: string): Promise<void> {
  const group = await getRideGroup(groupId);
  if (!group || group.status !== "active") return;
  const member = group.members.find((m) => m.bookingId === bookingId);
  if (!member) return;
  await saveGroup(
    group,
    {},
    historyEntry(
      target === "driver" ? "member_driver_notified" : "member_passenger_notified",
      actor,
      `#${member.bookingCode}${note ? `: ${note}` : ""}`
    )
  );
}

/**
 * Kiküldés a sofőrnek: EGY összesítő e-mail a teljes közös fuvarról (megállók sorrendben),
 * és minden élő tagon ugyanaz a státusz-logika, mint az egyedi "Kiküldés Sofőrnek"-nél.
 */
export async function notifyGroupDriver(
  groupId: string,
  actor: Actor
): Promise<{ group: RideGroup; warning: string | null }> {
  const group = await requireActiveGroup(groupId);
  if (!group.driverId) throw new RideGroupError(400, "Előbb rendelj sofőrt és autót a közös fuvarhoz.");
  const bookings = await loadGroupBookings(group);
  // A más sofőrhöz KÜLÖN kiosztott utak nem kerülnek ebbe az összesítőbe – azokról a saját sofőrjük kap egy e-mailt.
  const individualIds = new Set(individualMemberIds(group));
  const live = bookings.filter(
    (b): b is Booking =>
      !!b && b.status !== "cancelled" && !(individualIds.has(String(b._id)) && b.assignedDriverId !== group.driverId)
  );
  if (live.length === 0) {
    throw new RideGroupError(
      400,
      individualIds.size > 0
        ? "A csoport sofőrjénél nincs út – a külön kiosztott utakat a „Kiküldés minden sofőrnek” gombbal küldd ki."
        : "Nincs kiküldhető út a közös fuvarban."
    );
  }
  const badTime = live.filter((b) => !/^([01]\d|2[0-3]):([0-5]\d)$/.test((b.pickupTime || "").trim()));
  if (badTime.length > 0) {
    throw new RideGroupError(
      400,
      `Érvénytelen felvételi idő: ${badTime.map((b) => `#${b.bookingCode}`).join(", ")}. Add meg ÓÓ:PP formában.`
    );
  }
  const notAssigned = live.filter((b) => b.assignedDriverId !== group.driverId);
  if (notAssigned.length > 0) {
    throw new RideGroupError(
      409,
      `Ezek az utak nincsenek a csoport sofőrjéhez kiosztva: ${notAssigned.map((b) => `#${b.bookingCode}`).join(", ")}. Nyomd meg újra a „Kiosztás” gombot.`
    );
  }

  for (const b of live) {
    const newStatus: Booking["status"] = ["confirmed", "in-progress", "completed", "cancelled"].includes(b.status)
      ? b.status
      : "modified";
    await updateBooking(
      String(b._id),
      { status: newStatus, driverNotified: true, driverAcknowledged: false },
      actorName(actor),
      `Kiküldve a sofőrnek (közös fuvar: ${group.groupCode})`
    );
  }

  const { driver } = await loadResources(group.driverId, undefined);
  let warning: string | null = null;
  if (!driver?.email) {
    warning = "A sofőrhöz nincs e-mail cím beállítva, ezért az összesítő e-mail nem küldhető ki.";
  } else {
    const html = buildDriverRideGroupEmail({
      groupCode: group.groupCode,
      kind: group.kind,
      driverName: driver.name,
      vehicleName: group.vehicleName,
      note: group.note,
      stops: live.map((b) => ({
        bookingCode: b.bookingCode,
        travelerName: b.travelerName,
        travelerPhone: b.travelerPhone,
        companyName: b.companyName,
        partner: driverEmailPartner(b),
        payment: { paymentMethod: b.paymentMethod, price: b.price, priceCurrency: b.priceCurrency, transferType: b.transferType },
        pickupDate: b.pickupDate,
        pickupTime: b.pickupTime,
        fromAddress: b.fromAddress,
        toAddress: b.toAddress,
        flightNumber: b.flightNumber,
        travelers: b.travelers,
        luggage: b.luggage,
        comment: b.comment,
        additionalPassengers: b.additionalPassengers,
        extraPickups: b.extraPickups,
      })),
    });
    const res = await sendEmail({
      to: driver.email,
      subject: `Közös fuvar · ${group.groupCode} · ${live.length} út · Pannon Transfer`,
      html,
      kind: "driver_ride_group",
    });
    if (!res.success) warning = "A sofőrnek szóló összesítő e-mail kiküldése nem sikerült.";
  }

  const updated = await saveGroup(
    group,
    {
      driverNotifiedAt: Date.now(),
      driverNotifiedBy: actorName(actor),
      driverNotifiedDriverId: group.driverId,
      driverNotifiedFingerprint: driverSummaryFingerprint(group, live, group.driverId!),
      driverSends: {
        ...(group.driverSends || {}),
        [group.driverId!]: {
          at: Date.now(),
          by: actorName(actor),
          fingerprint: driverSummaryFingerprint(group, live, group.driverId!),
          count: live.length,
        },
      },
    },
    historyEntry("driver_notified", actor, `Kiküldve: ${driver?.name || group.driverName || "sofőr"}${warning ? ` – ${warning}` : ""}`)
  );
  await Promise.all(
    live.map((b) =>
      createAuditLog({
        timestamp: Date.now(),
        action: "booking.status_changed",
        actor: actorName(actor),
        targetType: "booking",
        targetId: String(b._id),
        details: { from: b.status, message: `Kiküldve a sofőrnek a közös fuvarral (${group.groupCode}).` },
      }).catch(() => {})
    )
  );
  return { group: updated, warning };
}

/** A sofőri összesítő tartalmának lenyomata: ha ez nem változott, nincs miért új e-mailt küldeni. */
function driverSummaryFingerprint(group: RideGroup, stops: Booking[], driverId: string): string {
  return JSON.stringify({
    d: driverId,
    k: group.kind,
    n: group.note || "",
    s: stops.map((b) => {
      const extras = readExtraPickups(b.extraPickups);
      return [
      String(b._id),
      b.pickupDate,
      b.pickupTime,
      b.fromAddress,
      b.toAddress,
      b.travelers,
      b.luggage,
      b.flightNumber || "",
      b.travelerName,
      b.travelerPhone || "",
      b.comment || "",
      b.assignedVehicleId || "",
      JSON.stringify(b.additionalPassengers || null),
      // Csak akkor kerül bele, ha van további felvételi pont – így a korábban kiküldött fuvarok lenyomata változatlan marad.
      ...(extras.length > 0 ? [JSON.stringify(extras)] : []),
      ];
    }),
  });
}

/**
 * "Kiküldés sofőrnek" egy KÖZÖS FUVARBAN lévő foglalás oldaláról.
 * A sofőr nem kap utanként külön e-mailt: egy összesítő megy a fuvar összes olyan útjáról, ami nála van,
 * és ezek mind "kiküldött" állapotba kerülnek. Ha az összesítő már kiment, és azóta semmi nem változott,
 * a többi út gombja nem küld újabb e-mailt.
 * Visszatérés: null, ha nem kell csoportosan kezelni (nincs aktív fuvar, vagy a sofőrnél csak ez az egy út van).
 */
export async function notifyDriverForGroupedBooking(
  bookingId: string,
  actor: Actor
): Promise<{ sent: boolean; message: string; warning: string | null } | null> {
  const map = await loadBookingsByIds([bookingId]);
  const booking = map.get(bookingId);
  const groupId = String((booking as any)?.rideGroupId || "");
  if (!booking || !groupId || !booking.assignedDriverId) return null;
  const group = await getRideGroup(groupId);
  if (!group || group.status !== "active") return null;

  const bookings = await loadGroupBookings(group);
  const driverId = booking.assignedDriverId;
  const mine = bookings.filter((b): b is Booking => !!b && b.status !== "cancelled" && b.assignedDriverId === driverId);
  if (mine.length < 2) return null;

  const res = await sendDriverBatch(group, bookings, driverId, actor, { force: false, origin: `a #${booking.bookingCode} oldaláról` });
  if (res.unchanged) {
    return {
      sent: false,
      message: `A ${group.groupCode} közös fuvar összesítője már kiment ${booking.assignedDriverName || "a sofőrnek"}, és azóta nem változott – ez az út is benne van. Nem küldtem újabb e-mailt.`,
      warning: null,
    };
  }
  return {
    sent: !res.warning,
    message: `${res.driverName} egyetlen összesítő e-mailt kapott a ${group.groupCode} közös fuvar ${res.count} útjáról.`,
    warning: res.warning,
  };
}

/** Egy sofőr utolsó kiküldése a fuvarban (a régi, csoportszintű mezőkből is kiolvasva). */
function lastDriverSend(group: RideGroup, driverId: string): { at: number; by?: string; fingerprint?: string } | null {
  const own = group.driverSends?.[driverId];
  const legacy =
    group.driverNotifiedAt && (group.driverNotifiedDriverId || group.driverId) === driverId
      ? { at: group.driverNotifiedAt, by: group.driverNotifiedBy, fingerprint: group.driverNotifiedFingerprint }
      : null;
  if (own && legacy) return own.at >= legacy.at ? own : legacy;
  return own || legacy;
}

/**
 * A fuvar útjai SOFŐRÖNKÉNT csoportosítva (a tagok sorrendjében): egy sofőr mindig EGY e-mailt kap a nála lévő
 * összes útról – akkor is, ha az utak külön (utanként) lettek kiosztva.
 */
export function driverBatchesOf(group: RideGroup, bookings: (Booking | null)[]): { batches: DriverBatch[]; unassigned: Booking[] } {
  const live = bookings.filter((b): b is Booking => !!b && b.status !== "cancelled");
  const byDriver = new Map<string, Booking[]>();
  const unassigned: Booking[] = [];
  for (const b of live) {
    if (!b.assignedDriverId) {
      if (b.status !== "completed") unassigned.push(b);
      continue;
    }
    const list = byDriver.get(b.assignedDriverId) || [];
    list.push(b);
    byDriver.set(b.assignedDriverId, list);
  }
  const batches: DriverBatch[] = [];
  for (const [driverId, stops] of byDriver) {
    const last = lastDriverSend(group, driverId);
    const allFlagged = stops.every((b) => b.driverNotified);
    let state: DriverBatch["state"] = "not_sent";
    if (last) {
      state = last.fingerprint
        ? last.fingerprint === driverSummaryFingerprint(group, stops, driverId) && allFlagged
          ? "sent"
          : "changed"
        : allFlagged
          ? "sent"
          : "changed";
    } else if (allFlagged) {
      // A foglalás(ok) oldaláról egyenként már kiküldték.
      state = "sent";
    }
    batches.push({
      driverId,
      driverName: stops[0].assignedDriverName || "Sofőr",
      vehicleNames: Array.from(new Set(stops.map((b) => b.assignedVehicleName || "").filter(Boolean))),
      bookingIds: stops.map((b) => String(b._id)),
      bookingCodes: stops.map((b) => b.bookingCode),
      isGroupDriver: !!group.driverId && group.driverId === driverId,
      ...(last ? { lastSentAt: last.at, lastSentBy: last.by } : {}),
      state,
    });
  }
  return { batches, unassigned };
}

interface DriverBatchResult {
  driverId: string;
  driverName: string;
  count: number;
  bookingCodes: string[];
  /** Nem ment új e-mail, mert a sofőr már a mostani állapotot ismeri. */
  unchanged: boolean;
  warning: string | null;
  group: RideGroup;
}

/**
 * EGY e-mail egy sofőrnek a fuvarban nála lévő ÖSSZES útról (1 útnál a szokásos egy-utas levél, többnél összesítő).
 * Minden érintett út "kiküldött" állapotba kerül. Ha a sofőr már a mostani állapotot ismeri, force nélkül nem megy új levél.
 */
async function sendDriverBatch(
  group: RideGroup,
  bookings: (Booking | null)[],
  driverId: string,
  actor: Actor,
  options: { force?: boolean; origin?: string } = {}
): Promise<DriverBatchResult> {
  const stops = bookings.filter((b): b is Booking => !!b && b.status !== "cancelled" && b.assignedDriverId === driverId);
  if (stops.length === 0) throw new RideGroupError(400, "Ennél a sofőrnél nincs kiküldhető út a közös fuvarban.");
  const badTime = stops.filter((b) => !/^([01]\d|2[0-3]):([0-5]\d)$/.test((b.pickupTime || "").trim()));
  if (badTime.length > 0) {
    throw new RideGroupError(
      400,
      `A kiküldéshez minden útnak érvényes felvételi idő kell: ${badTime.map((b) => `#${b.bookingCode}`).join(", ")}. Add meg ÓÓ:PP formában.`
    );
  }
  const { driver } = await loadResources(driverId, undefined);
  const driverName = driver?.name || stops[0].assignedDriverName || "A sofőr";
  const bookingCodes = stops.map((b) => b.bookingCode);
  const fingerprint = driverSummaryFingerprint(group, stops, driverId);
  const last = lastDriverSend(group, driverId);
  if (!options.force && last?.fingerprint === fingerprint && stops.every((b) => b.driverNotified)) {
    return { driverId, driverName, count: stops.length, bookingCodes, unchanged: true, warning: null, group };
  }

  for (const b of stops) {
    const newStatus: Booking["status"] = ["confirmed", "in-progress", "completed", "cancelled"].includes(b.status) ? b.status : "modified";
    await updateBooking(
      String(b._id),
      { status: newStatus, driverNotified: true, driverAcknowledged: false },
      actorName(actor),
      stops.length > 1
        ? `Kiküldve a sofőrnek a közös fuvar összesítőjével (${group.groupCode})`
        : `Kiküldve a sofőrnek (közös fuvar: ${group.groupCode})`
    );
  }

  const vehicleNames = Array.from(new Set(stops.map((b) => b.assignedVehicleName || "").filter(Boolean)));
  let warning: string | null = null;
  // Sofőr appos (teszt) fuvar: a sofőr az appban kap értesítést, e-mail nem megy róla (mint az egyedi kiküldésnél).
  const mailStops = stops.filter((b) => b.isTest !== true);
  if (mailStops.length === 0) {
    // nincs e-mail
  } else if (!driver?.email) {
    warning = `${driverName}: nincs e-mail cím beállítva, ezért az e-mail nem küldhető ki.`;
  } else if (mailStops.length === 1) {
    const b = mailStops[0];
    const res = await sendEmail({
      to: driver.email,
      subject: `${last ? "Frissítve · " : ""}Új fuvar érkezett · #${b.bookingCode} · Pannon Transfer`,
      html: buildDriverAssignmentEmail({
        bookingCode: b.bookingCode,
        driverName: driver.name,
        travelerName: b.travelerName,
        travelerPhone: b.travelerPhone,
        companyName: b.companyName,
        partner: driverEmailPartner(b),
        payment: { paymentMethod: b.paymentMethod, price: b.price, priceCurrency: b.priceCurrency, transferType: b.transferType },
        pickupDate: b.pickupDate,
        pickupTime: (b.pickupTime || "").trim(),
        fromAddress: b.fromAddress,
        toAddress: b.toAddress,
        toType: b.toType,
        flightNumber: b.flightNumber,
        travelers: b.travelers,
        luggage: b.luggage,
        assignedVehicleName: b.assignedVehicleName,
        comment: b.comment,
        additionalPassengers: b.additionalPassengers,
        extraPickups: b.extraPickups,
        rideGroup: { code: group.groupCode, kind: group.kind, order: b.rideGroupOrder, size: b.rideGroupSize },
      }),
    });
    if (!res.success) warning = `${driverName}: a sofőri e-mail kiküldése nem sikerült.`;
  } else {
    const res = await sendEmail({
      to: driver.email,
      subject: `${last ? "Frissítve · " : ""}Közös fuvar · ${group.groupCode} · ${mailStops.length} út · Pannon Transfer`,
      html: buildDriverRideGroupEmail({
        groupCode: group.groupCode,
        kind: group.kind,
        driverName: driver.name,
        vehicleName: vehicleNames.join(", ") || group.vehicleName,
        note: group.note,
        stops: mailStops.map((b) => ({
          bookingCode: b.bookingCode,
          travelerName: b.travelerName,
          travelerPhone: b.travelerPhone,
          companyName: b.companyName,
          partner: driverEmailPartner(b),
          payment: { paymentMethod: b.paymentMethod, price: b.price, priceCurrency: b.priceCurrency, transferType: b.transferType },
          pickupDate: b.pickupDate,
          pickupTime: b.pickupTime,
          fromAddress: b.fromAddress,
          toAddress: b.toAddress,
          flightNumber: b.flightNumber,
          travelers: b.travelers,
          luggage: b.luggage,
          comment: b.comment,
          additionalPassengers: b.additionalPassengers,
          extraPickups: b.extraPickups,
        })),
      }),
      kind: "driver_ride_group",
    });
    if (!res.success) warning = `${driverName}: a sofőrnek szóló összesítő e-mail kiküldése nem sikerült.`;
  }

  const now = Date.now();
  const isGroupDriver = !!group.driverId && group.driverId === driverId;
  const updated = await saveGroup(
    group,
    {
      driverSends: { ...(group.driverSends || {}), [driverId]: { at: now, by: actorName(actor), fingerprint, count: stops.length } },
      // A csoport sofőrjénél a régi, csoportszintű mezők is frissülnek (ebből dolgozik a „kiküldés óta változott" jelzés).
      ...(isGroupDriver
        ? { driverNotifiedAt: now, driverNotifiedBy: actorName(actor), driverNotifiedDriverId: driverId, driverNotifiedFingerprint: fingerprint }
        : {}),
    },
    historyEntry(
      "driver_notified",
      actor,
      `Kiküldve${options.origin ? ` (${options.origin})` : ""}: ${driverName}, ${stops.length} út egy e-mailben (${bookingCodes
        .map((c) => `#${c}`)
        .join(", ")})${warning ? ` – ${warning}` : ""}`
    )
  );
  await Promise.all(
    stops.map((b) =>
      createAuditLog({
        timestamp: now,
        action: "booking.status_changed",
        actor: actorName(actor),
        targetType: "booking",
        targetId: String(b._id),
        details: { from: b.status, message: `Kiküldve a sofőrnek a közös fuvarral (${group.groupCode}).` },
      }).catch(() => {})
    )
  );
  return { driverId, driverName, count: stops.length, bookingCodes, unchanged: false, warning, group: updated };
}

/**
 * Kiküldés EGY sofőrnek a közös fuvar oldaláról (az út soráról vagy a sofőr soráról): a sofőr egyetlen e-mailt kap
 * a fuvarban nála lévő összes útról. Ha már a mostani állapotot ismeri, force nélkül csak jelezzük (unchanged).
 */
export async function notifyGroupDriverBatch(
  groupId: string,
  input: { driverId?: string; bookingId?: string; force?: boolean },
  actor: Actor
): Promise<Omit<DriverBatchResult, "group">> {
  const group = await requireActiveGroup(groupId);
  const bookings = await loadGroupBookings(group);
  let driverId = (input.driverId || "").trim();
  if (!driverId && input.bookingId) {
    const b = bookings.find((x) => x && String(x._id) === input.bookingId);
    if (!b) throw new RideGroupError(404, "Ez a foglalás nincs ebben a közös fuvarban.");
    if (!b.assignedDriverId) throw new RideGroupError(400, `Előbb rendelj sofőrt és autót a(z) #${b.bookingCode} úthoz.`);
    driverId = b.assignedDriverId;
  }
  if (!driverId) throw new RideGroupError(400, "Nincs megadva, melyik sofőrnek menjen a kiküldés.");
  const { group: _g, ...res } = await sendDriverBatch(group, bookings, driverId, actor, { force: input.force === true });
  void _g;
  return res;
}

/**
 * Kiküldés MINDEN sofőrnek: sofőrönként EGY e-mail a nála lévő utakról. Akinél a kiküldés óta semmi nem változott,
 * az nem kap újabb levelet.
 */
export async function notifyAllGroupDrivers(
  groupId: string,
  actor: Actor
): Promise<{ results: Omit<DriverBatchResult, "group">[]; unassignedCodes: string[] }> {
  let group = await requireActiveGroup(groupId);
  const bookings = await loadGroupBookings(group);
  const { batches, unassigned } = driverBatchesOf(group, bookings);
  if (batches.length === 0) throw new RideGroupError(400, "Még egyik úthoz sincs sofőr rendelve.");
  const results: Omit<DriverBatchResult, "group">[] = [];
  for (const batch of batches) {
    const { group: next, ...res } = await sendDriverBatch(group, bookings, batch.driverId, actor, { force: false, origin: "minden sofőrnek" });
    group = next;
    results.push(res);
  }
  return { results, unassignedCodes: unassigned.map((b) => b.bookingCode) };
}

/** Szétbontás: minden foglalás újra önálló lesz. A kiosztás visszavonása a diszpécser döntése. */
export async function dissolveGroup(
  groupId: string,
  options: { releaseAssignment?: boolean; restorePrices?: boolean },
  actor: Actor
): Promise<RideGroup> {
  const group = await requireActiveGroup(groupId);
  const ids = group.members.map((m) => m.bookingId).filter((id) => ObjectId.isValid(id));
  let restoreNote = "";
  if (options.restorePrices && group.sharedPrice?.enabled) {
    const res = await restoreSharePrices(group, ids, actor);
    restoreNote = res.restored.length > 0 ? `, eredeti árak visszaállítva (${res.restored.length} út)` : "";
  }
  await clearMemberFields(ids, groupId);
  const updated = await saveGroup(
    group,
    {
      status: "dissolved",
      dissolvedAt: Date.now(),
      dissolvedBy: actorName(actor),
      ...(group.sharedPrice?.enabled
        ? { sharedPrice: { ...group.sharedPrice, enabled: false, disabledAt: Date.now(), disabledBy: actorName(actor) } }
        : {}),
    },
    historyEntry(
      "dissolved",
      actor,
      (options.releaseAssignment ? "Szétbontva, sofőr/autó visszavonva" : "Szétbontva, a kiosztások megmaradtak") + restoreNote
    )
  );
  await pushBookingAudit(ids, actor, `Közös fuvar szétbontva (${group.groupCode})`);
  if (options.releaseAssignment) {
    for (const id of ids) {
      await releaseBookingAssignment(id, actor.email, `Hozzárendelés visszavonva – közös fuvar szétbontva (${group.groupCode})`, {
        keepClosedStatus: true,
      });
    }
  }
  // Szétbontás után minden NI-út a saját létszáma szerinti sávba kerül vissza.
  await syncNiPrices(ids, actor.email, `közös fuvar szétbontva (${group.groupCode})`);
  return updated;
}

/** A járműkategória férőhelye a partner-árazás "capacity" szövegéből ("1-3 passenger" → 3, "Large group" → nincs korlát). */
function vehicleCapacity(v: Pick<PricingVehicle, "capacity">): number {
  const nums = (String(v.capacity || "").match(/\d+/g) || []).map(Number);
  return nums.length > 0 ? Math.max(...nums) : Number.POSITIVE_INFINITY;
}

const PRICE_COLUMNS = ["newPrice2026", "bpBudAirport", "dbDbAirport"] as const;

/**
 * A közös ár javasolt értéke.
 *  - Közös autó ("shared"), autónként fizető cégek: EGY autó ára. Ha a foglalások egy partnerhez tartoznak és az áruk
 *    a partner árlistájából jön, a listából azt a legolcsóbb kategóriát választjuk (ugyanabban az ár-oszlopban),
 *    amelybe az összes utas befér, és nem olcsóbb a legdrágább foglalásnál. Különben a legdrágább foglalás ára.
 *  - Összekötött utak ("chain"): minden út külön autó, ezért a foglalások árainak összege.
 * A fejenként fizető (NI) foglalások ebből kimaradnak – ők a saját árukat fizetik.
 */
export async function suggestSharedPrice(group: RideGroup, bookings: (Booking | null)[]): Promise<SharedPriceSuggestion | null> {
  const participants = sharedPriceParticipants(bookings);
  if (participants.length === 0) return null;
  // Ha a közös árat már szétosztották, a foglalásokon a részek állnak (pl. fél autóár) – ilyenkor a közös ár
  // előtti, eredeti árból számolunk, különben a javaslat a résznél ragadna.
  const shareById = new Map((group.sharedPrice?.shares || []).map((sh) => [sh.bookingId, sh]));
  const original = participants.map((b) => {
    const sh = shareById.get(String(b._id));
    const isShare = !!sh && b.price === sh.amount && normalizeCurrency(b.priceCurrency) === normalizeCurrency(group.sharedPrice?.currency);
    return isShare && typeof sh!.previousPrice === "number" && sh!.previousPrice > 0
      ? { ...b, price: sh!.previousPrice, priceCurrency: normalizeCurrency(sh!.previousCurrency) }
      : b;
  });
  const currency = normalizeCurrency(original.find((b) => b.priceCurrency)?.priceCurrency);
  const priced = original.filter((b) => typeof b.price === "number" && b.price > 0 && normalizeCurrency(b.priceCurrency) === currency);

  if (group.kind === "chain") {
    const sum = priced.reduce((a, b) => a + (b.price || 0), 0);
    return sum > 0 ? { total: sum, currency, reason: `${priced.length} külön út, a foglalások árainak összege` } : null;
  }

  // Közös autó: minden (nem lemondott) utas egy autóban ül – az NI utasok is helyet foglalnak.
  const pax = bookings
    .filter((b): b is Booking => !!b && b.status !== "cancelled")
    .reduce((a, b) => a + Math.max(1, Number(b.travelers) || 1), 0);
  const maxPrice = priced.reduce((m, b) => Math.max(m, b.price || 0), 0);

  const partnerIds = Array.from(new Set(participants.map((b) => resolvePartnerMeta(b)?.id || "")));
  if (currency === "HUF" && partnerIds.length === 1 && partnerIds[0]) {
    try {
      const pricing = await getPartnerPricingByKey(partnerIds[0], { seedIfMissing: false });
      const vehicles = pricing?.isActive !== false ? pricing?.vehicles || [] : [];
      // Melyik ár-oszlopból jönnek a foglalások árai (pl. "newPrice2026").
      const column = PRICE_COLUMNS.find((col) =>
        priced.length > 0 && priced.every((b) => vehicles.some((v) => typeof v[col] === "number" && v[col] === b.price))
      );
      if (column) {
        const fits = vehicles
          .filter((v) => typeof v[column] === "number" && (v[column] as number) > 0)
          .filter((v) => vehicleCapacity(v) >= pax && (v[column] as number) >= maxPrice)
          .sort((a, b) => (a[column] as number) - (b[column] as number));
        if (fits[0]) {
          return {
            total: fits[0][column] as number,
            currency,
            reason: `1 autó: ${fits[0].name} (${fits[0].capacity}) – ${pax} utas, ${pricing?.partnerName || "partner"} árlista`,
          };
        }
      }
    } catch (err) {
      console.error("[ride-groups] shared price suggestion failed", err);
    }
  }
  if (maxPrice <= 0) return null;
  return { total: maxPrice, currency, reason: `1 autó ára (a legdrágább foglalás ára) – ${pax} utas` };
}

/** A részletező és a szerkesztő számára: csoport + tagok + figyelmeztetések egyben. */
export async function getRideGroupView(id: string) {
  const group = await getRideGroup(id);
  if (!group) return null;
  const bookings = await loadGroupBookings(group);
  const { warnings, conflicts } =
    group.status === "active" ? await evaluateGroup(group, bookings) : { warnings: [], conflicts: [] };
  // A kiküldés óta módosult-e valami (tag, idő, kiosztás) – ekkor a sofőr régi adatokat ismer.
  const lastNotify = group.driverNotifiedAt || 0;
  // Ha van eltárolt lenyomat a kiküldött összesítőről, azzal hasonlítunk: csak a sofőr levelét érintő TÉNYLEGES
  // változás számít (ugyanarra a sofőrre és autóra újra megnyomott „Kiosztás" nem). Régi csoportoknál az előzményekből.
  let changedSinceNotify = false;
  if (lastNotify > 0 && group.status === "active") {
    if (group.driverNotifiedFingerprint) {
      const notifiedDriverId = group.driverId || "";
      const current = bookings.filter(
        (b): b is Booking => !!b && b.status !== "cancelled" && !!notifiedDriverId && b.assignedDriverId === notifiedDriverId
      );
      changedSinceNotify = driverSummaryFingerprint(group, current, notifiedDriverId) !== group.driverNotifiedFingerprint;
    } else {
      changedSinceNotify = group.history.some(
        (h) =>
          h.timestamp > lastNotify &&
          ["members_added", "member_removed", "reordered", "time_changed", "stops_changed", "assigned", "unassigned", "note"].includes(h.action)
      );
    }
  }
  const sharedPriceState = computeSharedPriceState(group.sharedPrice, bookings);
  const sharedPriceSuggestion = group.status === "active" ? await suggestSharedPrice(group, bookings) : null;
  const niPricing = bookings.some((b) => b && billingBasisOf(b) === "per_person")
    ? planNiForGroup(group, bookings, await loadNiTariff())
    : [];
  const { batches: driverBatches, unassigned } = driverBatchesOf(group, bookings);
  // Ha a csoportnak nincs saját sofőrje (az utak utanként vannak kiosztva), a jelzés a sofőrönkénti állapotból jön.
  if (group.status === "active" && !group.driverId) changedSinceNotify = driverBatches.some((d) => d.state === "changed");
  return {
    group,
    bookings,
    warnings,
    conflicts,
    changedSinceNotify,
    sharedPriceState,
    sharedPriceSuggestion,
    niPricing,
    driverBatches,
    unassignedCodes: unassigned.map((b) => b.bookingCode),
  };
}

/** NI fejenkénti árak kézi frissítése (pl. ha a partnerportálon mondták le valamelyik utat). */
export async function syncGroupNiPrices(groupId: string, actor: Actor) {
  const group = await requireActiveGroup(groupId);
  const changed = await syncNiPrices(group.members.map((m) => m.bookingId), actor.email, `NI árak frissítése (${group.groupCode})`);
  if (changed.length > 0) {
    await saveGroup(
      group,
      {},
      historyEntry("ni_prices", actor, `NI árak frissítve: ${changed.map((r) => `#${r.bookingCode}: ${formatPrice(r.expected, "HUF")}`).join(", ")}`)
    );
  }
  return changed;
}

/** Törölt foglalás kivétele az aktív közös fuvarokból (admin törlésnél). */
export async function detachDeletedBooking(bookingId: string, bookingCode: string, actor: Actor): Promise<void> {
  await initRideGroupIndexes();
  const col = await getRideGroupsCollection();
  const groups = await col.find({ status: "active", "members.bookingId": bookingId }).toArray();
  for (const doc of groups) {
    const group = convert(doc)!;
    const updated = await saveGroup(
      group,
      { members: group.members.filter((m) => m.bookingId !== bookingId) },
      historyEntry("member_removed", actor, `Kivéve: #${bookingCode} (a foglalást törölték)`)
    );
    await syncMemberFields(updated);
    await syncNiPrices(updated.members.map((m) => m.bookingId), actor.email, `foglalás törölve a közös fuvarból (${updated.groupCode})`);
  }
}

/** Az összes foglalás törlésekor az aktív közös fuvarok is megszűnnek. */
export async function dissolveAllRideGroups(actor: Actor): Promise<number> {
  await initRideGroupIndexes();
  const col = await getRideGroupsCollection();
  const now = Date.now();
  const res = await col.updateMany(
    { status: "active" },
    {
      $set: { status: "dissolved", dissolvedAt: now, dissolvedBy: actorName(actor), updatedAt: now },
      $push: { history: historyEntry("dissolved", actor, "Minden foglalás törölve") },
    } as any
  );
  return res.modifiedCount;
}

/* ------------------------------------------------------------------------------------------------
 * Közös ár (kapcsolható)
 * A teljes fuvar árát a diszpécser adja meg, a rendszer szétosztja a foglalásokra (egyenlően, utasszám
 * szerint vagy kézzel). Az árak a foglalásokra a szokásos szabályokkal kerülnek: diszpécsernél az
 * ártartományon kívüli rész admin-jóváhagyásra megy. A számlázás továbbra is foglalásonként történik.
 * ---------------------------------------------------------------------------------------------- */


export interface SharedPriceInput {
  total?: unknown;
  currency?: unknown;
  mode?: unknown;
  amounts?: unknown;
}

export interface SharedPricePreviewRow {
  bookingId: string;
  bookingCode: string;
  travelerName?: string;
  travelers?: number;
  amount: number;
  currentPrice: number | null;
  currentCurrency: string;
  /** Diszpécsernél ártartományon kívül esik → admin-jóváhagyásra megy. */
  needsApproval: PriceRange | null;
  unchanged: boolean;
}

function parseSharedPriceInput(input: SharedPriceInput) {
  const mode: SharedPriceMode = input.mode === "travelers" || input.mode === "manual" ? input.mode : "equal";
  const currency = normalizeCurrency(input.currency);
  const amounts: Record<string, number> = {};
  if (input.amounts && typeof input.amounts === "object") {
    for (const [k, v] of Object.entries(input.amounts as Record<string, unknown>)) {
      const n = Number(v);
      if (Number.isFinite(n)) amounts[k] = n;
    }
  }
  const total = Number(input.total);
  return { mode, currency, amounts, total };
}

/** A szétosztás kiszámítása (mentés nélkül) – az előnézet és a mentés is ezt használja. */
async function computeSharedPricePlan(group: RideGroup, input: SharedPriceInput, actor: Actor) {
  const { mode, currency, amounts, total: totalRaw } = parseSharedPriceInput(input);
  const bookings = sharedPriceParticipants(await loadGroupBookings(group));
  if (bookings.length === 0) {
    throw new RideGroupError(
      400,
      "Nincs olyan autónként fizető (nem lemondott) foglalás, amire az árat szét lehetne osztani. Az NI utasok fejenként, a saját árukat fizetik."
    );
  }
  const members = bookings.map((b) => ({ bookingId: String(b._id), travelers: b.travelers }));

  if (mode === "manual") {
    for (const m of members) {
      const v = amounts[m.bookingId];
      if (v === undefined) throw new RideGroupError(400, "Kézi szétosztásnál minden útnak adj meg összeget.");
      if (v < 0 || !Number.isInteger(Math.round(v))) throw new RideGroupError(400, "Az összegek nem lehetnek negatívak.");
    }
  } else if (!Number.isFinite(totalRaw) || totalRaw <= 0) {
    throw new RideGroupError(400, "Add meg a közös fuvar teljes árát (0-nál nagyobb összeg).");
  }

  const split = splitSharedPrice(totalRaw, members, mode, amounts);
  const total = mode === "manual" ? Object.values(split).reduce((a, b) => a + b, 0) : Math.round(totalRaw);
  if (total <= 0) throw new RideGroupError(400, "A közös ár összege 0 – adj meg összegeket.");
  if (total > MAX_SHARED_TOTAL) throw new RideGroupError(400, "Ez az összeg irreálisan nagy. Ellenőrizd a beírt árat.");

  const rows: SharedPricePreviewRow[] = [];
  for (const b of bookings) {
    const id = String(b._id);
    const amount = split[id] ?? 0;
    const currentCurrency = b.priceCurrency || "HUF";
    const unchanged = b.price === amount && currentCurrency === currency;
    rows.push({
      bookingId: id,
      bookingCode: b.bookingCode,
      travelerName: b.travelerName,
      travelers: b.travelers,
      amount,
      currentPrice: typeof b.price === "number" ? b.price : null,
      currentCurrency,
      needsApproval: unchanged ? null : await checkDispatcherPriceRange(b, amount, currency, actor.role),
      unchanged,
    });
  }
  return { mode, currency, total, rows, bookings };
}

export async function previewSharedPrice(groupId: string, input: SharedPriceInput, actor: Actor) {
  const group = await requireActiveGroup(groupId);
  const plan = await computeSharedPricePlan(group, input, actor);
  return { mode: plan.mode, currency: plan.currency, total: plan.total, rows: plan.rows };
}

/** A közös ár bekapcsolása / módosítása és beírása a foglalásokra. */
export async function applySharedPrice(groupId: string, input: SharedPriceInput, actor: Actor) {
  const group = await requireActiveGroup(groupId);
  const plan = await computeSharedPricePlan(group, input, actor);
  const previousShares = new Map((group.sharedPrice?.shares || []).map((s) => [s.bookingId, s]));
  const bookingById = new Map(plan.bookings.map((b) => [String(b._id), b]));
  const reason = `Közös fuvar (${group.groupCode}) közös ára: ${formatPrice(plan.total, plan.currency)}, ${SHARED_PRICE_MODE_LABEL[plan.mode].toLowerCase()} szétosztva`;

  const shares: SharedPriceShare[] = [];
  const applied: string[] = [];
  const pending: string[] = [];
  for (const row of plan.rows) {
    const b = bookingById.get(row.bookingId)!;
    const prevShare = previousShares.get(row.bookingId);
    // Az eredeti (közös ár előtti) árat csak az első beírásnál jegyezzük meg – így mindig oda lehet visszaállni.
    // Kikapcsolt közös ár újrabekapcsolásakor csak akkor örököljük, ha a foglalás ára azóta nem változott.
    const prev =
      prevShare && (group.sharedPrice?.enabled || (b.price === prevShare.amount && (b.priceCurrency || "HUF") === group.sharedPrice?.currency))
        ? prevShare
        : undefined;
    const previousPrice = prev ? prev.previousPrice ?? null : typeof b.price === "number" ? b.price : null;
    const previousCurrency = prev ? prev.previousCurrency ?? null : b.priceCurrency || "HUF";
    let result: SharedPriceShare["result"] = "applied";

    if (row.needsApproval) {
      result = "pending_approval";
      const alreadyPending =
        b.priceApprovalStatus === "pending_approval" &&
        b.priceApprovalRequest?.requestedPrice === row.amount &&
        normalizeCurrency(b.priceApprovalRequest?.currency) === plan.currency;
      if (!alreadyPending) {
        await requestPriceApproval(b, { requestedPrice: row.amount, currency: plan.currency, reason }, actor);
      }
      pending.push(row.bookingCode);
    } else if (!row.unchanged) {
      if (b.priceApprovalStatus === "pending_approval") {
        await withdrawPriceApproval(row.bookingId, actor.email, `Jóváhagyási kérés visszavonva – a közös fuvar (${group.groupCode}) új árat írt be`);
      }
      const changes = [{ field: "Ár", oldValue: b.price, newValue: row.amount }];
      if (row.currentCurrency !== plan.currency) changes.push({ field: "Pénznem", oldValue: b.priceCurrency as any, newValue: plan.currency as any });
      await updateBooking(
        row.bookingId,
        { price: row.amount, priceCurrency: plan.currency },
        actor.email,
        JSON.stringify({ message: `Ár a közös fuvar (${group.groupCode}) közös árából`, changes })
      );
      await markBookingTouchedByDispatcher(row.bookingId);
      await createAuditLog({
        timestamp: Date.now(),
        action: "booking.modified",
        actor: actor.email,
        targetType: "booking",
        targetId: row.bookingId,
        details: JSON.stringify({ price: row.amount, priceCurrency: plan.currency, rideGroup: group.groupCode, sharedPriceTotal: plan.total }),
      }).catch((err) => console.error("[ride-groups] audit log failed", err));
      applied.push(row.bookingCode);
    } else {
      applied.push(row.bookingCode);
    }
    shares.push({ bookingId: row.bookingId, bookingCode: row.bookingCode, amount: row.amount, previousPrice, previousCurrency, result });
  }

  // A korábban szétosztott, de már nem résztvevő (kivett/lemondott) foglalások eredeti árát is megőrizzük a visszaállításhoz.
  const sharedPrice: RideGroupSharedPrice = {
    enabled: true,
    total: plan.total,
    currency: plan.currency,
    mode: plan.mode,
    shares,
    appliedAt: Date.now(),
    appliedBy: actorName(actor),
  };
  const wasEnabled = !!group.sharedPrice?.enabled;
  const updated = await saveGroup(
    group,
    { sharedPrice },
    historyEntry(
      "shared_price",
      actor,
      `${wasEnabled ? "Közös ár módosítva" : "Közös ár bekapcsolva"}: ${formatPrice(plan.total, plan.currency)} (${SHARED_PRICE_MODE_LABEL[plan.mode].toLowerCase()}) – ${plan.rows
        .map((r) => `#${r.bookingCode}: ${formatPrice(r.amount, plan.currency)}${r.needsApproval ? " (jóváhagyásra vár)" : ""}`)
        .join(", ")}`
    )
  );
  return { group: updated, applied, pending };
}

/** Az eredeti (közös ár előtti) árak visszaállítása a megadott foglalásokon. */
async function restoreSharePrices(group: RideGroup, bookingIds: string[], actor: Actor) {
  const restored: string[] = [];
  const skipped: string[] = [];
  const shares = (group.sharedPrice?.shares || []).filter((s) => bookingIds.includes(s.bookingId) && ObjectId.isValid(s.bookingId));
  if (shares.length === 0) return { restored, skipped };
  const map = await loadBookingsByIds(shares.map((s) => s.bookingId));
  for (const share of shares) {
    const b = map.get(share.bookingId);
    if (!b) continue;
    // A még függő, közös árból jövő jóváhagyási kérést visszavonjuk.
    if (b.priceApprovalStatus === "pending_approval" && b.priceApprovalRequest?.requestedPrice === share.amount) {
      await withdrawPriceApproval(share.bookingId, actor.email, `Jóváhagyási kérés visszavonva – a közös fuvar (${group.groupCode}) közös árát kikapcsolták`);
    }
    if (typeof share.previousPrice !== "number") {
      skipped.push(share.bookingCode);
      continue;
    }
    const prevCurrency = normalizeCurrency(share.previousCurrency);
    if (b.price === share.previousPrice && (b.priceCurrency || "HUF") === prevCurrency) {
      restored.push(share.bookingCode);
      continue;
    }
    const changes = [{ field: "Ár", oldValue: b.price, newValue: share.previousPrice }];
    if ((b.priceCurrency || "HUF") !== prevCurrency) changes.push({ field: "Pénznem", oldValue: b.priceCurrency as any, newValue: prevCurrency as any });
    await updateBooking(
      share.bookingId,
      { price: share.previousPrice, priceCurrency: prevCurrency },
      actor.email,
      JSON.stringify({ message: `Eredeti ár visszaállítva (közös fuvar: ${group.groupCode})`, changes })
    );
    await createAuditLog({
      timestamp: Date.now(),
      action: "booking.modified",
      actor: actor.email,
      targetType: "booking",
      targetId: share.bookingId,
      details: JSON.stringify({ price: share.previousPrice, priceCurrency: prevCurrency, rideGroup: group.groupCode, restored: true }),
    }).catch((err) => console.error("[ride-groups] audit log failed", err));
    restored.push(share.bookingCode);
  }
  return { restored, skipped };
}

/** A közös ár kikapcsolása. Az eredeti árak visszaállítása a diszpécser döntése. */
export async function disableSharedPrice(groupId: string, options: { restorePrices?: boolean }, actor: Actor) {
  const group = await requireActiveGroup(groupId);
  if (!group.sharedPrice?.enabled) return { group, restored: [] as string[], skipped: [] as string[] };
  const res = options.restorePrices
    ? await restoreSharePrices(group, group.sharedPrice.shares.map((s) => s.bookingId), actor)
    : { restored: [] as string[], skipped: [] as string[] };
  const updated = await saveGroup(
    group,
    { sharedPrice: { ...group.sharedPrice, enabled: false, disabledAt: Date.now(), disabledBy: actorName(actor) } },
    historyEntry(
      "shared_price_off",
      actor,
      options.restorePrices
        ? `Közös ár kikapcsolva, eredeti árak visszaállítva${res.skipped.length ? ` (nem volt korábbi ára: ${res.skipped.map((c) => `#${c}`).join(", ")})` : ""}`
        : "Közös ár kikapcsolva, a foglalások árai megmaradtak"
    )
  );
  return { group: updated, ...res };
}
