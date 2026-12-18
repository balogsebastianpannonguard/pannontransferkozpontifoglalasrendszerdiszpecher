import { ObjectId } from "mongodb";
import { getMongoDb } from "./mongodb";
import { once } from "./once";
import { createAuditLog, getAuditLogsCollection, initAuditIndexes, type AuditLog } from "./audit-logs";
import { tripsOverlap, type TripLike } from "./assignment-conflicts";
import {
  describeEntry,
  entryOccursOn,
  formatHuDate,
  isDateKey,
  isTimeKey,
  type ScheduleDeparture,
  type ScheduleEntry,
  type ScheduleKind,
} from "./driver-schedule-shared";

const COLLECTION_NAME = "driver_schedule_entries";
export const SCHEDULE_AUDIT_TARGET = "schedule" as const;

export interface ScheduleActor {
  email: string;
  name?: string;
}

async function getCollection() {
  const db = await getMongoDb();
  return db.collection(COLLECTION_NAME);
}

function initIndexes() {
  return once("driver-schedule-indexes", async () => {
    const col = await getCollection();
    try {
      await Promise.all([
        col.createIndex({ deletedAt: 1, startDate: 1, endDate: 1 }),
        col.createIndex({ driverIds: 1 }),
      ]);
    } catch {}
  });
}

function toEntry(doc: any): ScheduleEntry {
  return {
    _id: doc._id.toString(),
    kind: doc.kind,
    title: doc.title || "",
    driverIds: doc.driverIds || [],
    driverNames: doc.driverNames || [],
    vehicleIds: doc.vehicleIds || [],
    vehicleNames: doc.vehicleNames || [],
    vehicleNote: doc.vehicleNote || "",
    startDate: doc.startDate,
    endDate: doc.endDate || undefined,
    weekdays: doc.weekdays || [],
    departures: doc.departures || [],
    route: doc.route || "",
    cancelledDates: doc.cancelledDates || [],
    note: doc.note || "",
    createdAt: doc.createdAt,
    createdBy: doc.createdBy,
    createdByName: doc.createdByName,
    updatedAt: doc.updatedAt,
    updatedBy: doc.updatedBy,
    updatedByName: doc.updatedByName,
  };
}

/** Az adott időszakba (bezárólag) belelógó, nem törölt bejegyzések. */
export async function listScheduleEntries(from: string, to: string): Promise<ScheduleEntry[]> {
  await initIndexes();
  const col = await getCollection();
  const docs = await col
    .find({
      deletedAt: { $exists: false },
      startDate: { $lte: to },
      $or: [{ endDate: { $exists: false } }, { endDate: null }, { endDate: "" }, { endDate: { $gte: from } }],
    })
    .sort({ startDate: 1, createdAt: 1 })
    .toArray();
  return docs.map(toEntry);
}

export async function getScheduleEntry(id: string): Promise<ScheduleEntry | null> {
  if (!ObjectId.isValid(id)) return null;
  const col = await getCollection();
  const doc = await col.findOne({ _id: new ObjectId(id), deletedAt: { $exists: false } });
  return doc ? toEntry(doc) : null;
}

export class ScheduleValidationError extends Error {}

const KINDS: ScheduleKind[] = ["day_off", "leave", "special_run"];

function cleanStrList(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  return Array.from(new Set(v.filter((x): x is string => typeof x === "string" && x.trim() !== "").map((x) => x.trim())));
}

/** A kliensről érkező adat ellenőrzése, a sofőr- és autónevek feloldása. */
async function normalizeInput(body: any) {
  const kind = body?.kind as ScheduleKind;
  if (!KINDS.includes(kind)) throw new ScheduleValidationError("Ismeretlen bejegyzéstípus.");
  if (!isDateKey(body.startDate)) throw new ScheduleValidationError("Add meg a kezdő napot.");
  let endDate: string | undefined = isDateKey(body.endDate) ? body.endDate : undefined;
  if (kind !== "special_run" && !endDate) endDate = body.startDate;
  if (endDate && endDate < body.startDate) throw new ScheduleValidationError("Az utolsó nap nem lehet a kezdő nap előtt.");

  const driverIds = cleanStrList(body.driverIds).filter((id) => ObjectId.isValid(id));
  if (kind !== "special_run" && driverIds.length === 0) throw new ScheduleValidationError("Válassz sofőrt.");
  const vehicleIds = kind === "special_run" ? cleanStrList(body.vehicleIds).filter((id) => ObjectId.isValid(id)) : [];

  const title = typeof body.title === "string" ? body.title.trim().slice(0, 120) : "";
  if (kind === "special_run" && !title) throw new ScheduleValidationError("Add meg a különjárat nevét (pl. Chengtou).");

  let departures: ScheduleDeparture[] = [];
  let weekdays: number[] = [];
  if (kind === "special_run") {
    departures = (Array.isArray(body.departures) ? body.departures : [])
      .filter((d: any) => isTimeKey(d?.time))
      .map((d: any) => ({ time: d.time, label: typeof d.label === "string" ? d.label.trim().slice(0, 60) : "" }))
      .sort((a: ScheduleDeparture, b: ScheduleDeparture) => a.time.localeCompare(b.time));
    weekdays = Array.from(
      new Set((Array.isArray(body.weekdays) ? body.weekdays : []).filter((n: any) => Number.isInteger(n) && n >= 0 && n <= 6))
    ) as number[];
  }

  const db = await getMongoDb();
  const [drivers, vehicles] = await Promise.all([
    driverIds.length
      ? db
          .collection("staff_users")
          .find({ _id: { $in: driverIds.map((id) => new ObjectId(id)) } }, { projection: { name: 1, email: 1 } })
          .toArray()
      : [],
    vehicleIds.length
      ? db
          .collection("vehicles")
          .find({ _id: { $in: vehicleIds.map((id) => new ObjectId(id)) } }, { projection: { name: 1, plates: 1 } })
          .toArray()
      : [],
  ]);
  const driverName = new Map(drivers.map((d: any) => [d._id.toString(), d.name || d.email?.split("@")[0] || "Ismeretlen"]));
  const vehicleName = new Map(
    vehicles.map((v: any) => [v._id.toString(), v.plates ? `${v.name} (${v.plates})` : v.name || "Ismeretlen autó"])
  );
  const knownDriverIds = driverIds.filter((id) => driverName.has(id));
  if (kind !== "special_run" && knownDriverIds.length === 0) throw new ScheduleValidationError("A kiválasztott sofőr nem található.");
  const knownVehicleIds = vehicleIds.filter((id) => vehicleName.has(id));

  return {
    kind,
    title,
    driverIds: knownDriverIds,
    driverNames: knownDriverIds.map((id) => driverName.get(id)!),
    vehicleIds: knownVehicleIds,
    vehicleNames: knownVehicleIds.map((id) => vehicleName.get(id)!),
    vehicleNote: kind === "special_run" && typeof body.vehicleNote === "string" ? body.vehicleNote.trim().slice(0, 200) : "",
    startDate: body.startDate as string,
    endDate,
    weekdays,
    departures,
    route: kind === "special_run" && typeof body.route === "string" ? body.route.trim().slice(0, 200) : "",
    note: typeof body.note === "string" ? body.note.trim().slice(0, 1000) : "",
  };
}

function auditSnapshot(e: Partial<ScheduleEntry>) {
  return {
    kind: e.kind,
    title: e.title || undefined,
    driverNames: e.driverNames,
    vehicleNames: e.vehicleNames?.length ? e.vehicleNames : undefined,
    vehicleNote: e.vehicleNote || undefined,
    startDate: e.startDate,
    endDate: e.endDate || null,
    weekdays: e.kind === "special_run" ? e.weekdays : undefined,
    departures: e.kind === "special_run" ? e.departures : undefined,
    route: e.route || undefined,
    cancelledDates: e.cancelledDates?.length ? e.cancelledDates : undefined,
    note: e.note || undefined,
  };
}

async function log(action: string, actor: ScheduleActor, entryId: string, details: Record<string, any>) {
  try {
    await createAuditLog({
      timestamp: Date.now(),
      action,
      actor: actor.email,
      targetType: SCHEDULE_AUDIT_TARGET,
      targetId: entryId,
      details: { actorName: actor.name || actor.email, ...details },
    });
  } catch (err) {
    console.error("[driver-schedule] audit log failed", err);
  }
}

export async function createScheduleEntry(body: any, actor: ScheduleActor): Promise<ScheduleEntry> {
  const data = await normalizeInput(body);
  const now = Date.now();
  const doc: any = {
    ...data,
    cancelledDates: [],
    createdAt: now,
    createdBy: actor.email,
    createdByName: actor.name || actor.email,
    updatedAt: now,
    updatedBy: actor.email,
    updatedByName: actor.name || actor.email,
  };
  if (!doc.endDate) delete doc.endDate;
  const col = await getCollection();
  const r = await col.insertOne(doc);
  const entry = toEntry({ ...doc, _id: r.insertedId });
  await log("schedule.created", actor, entry._id, { summary: describeEntry(entry), after: auditSnapshot(entry) });
  return entry;
}

export async function updateScheduleEntry(id: string, body: any, actor: ScheduleActor): Promise<ScheduleEntry> {
  const before = await getScheduleEntry(id);
  if (!before) throw new ScheduleValidationError("A bejegyzés nem található (lehet, hogy közben törölték).");
  const data = await normalizeInput({ ...body, kind: before.kind });
  // A már nem érvényes napokra vonatkozó kivételeket eldobjuk
  const cancelledDates = (before.cancelledDates || []).filter(
    (d) => d >= data.startDate && (!data.endDate || d <= data.endDate)
  );
  const set: any = {
    ...data,
    cancelledDates,
    updatedAt: Date.now(),
    updatedBy: actor.email,
    updatedByName: actor.name || actor.email,
  };
  const unset: any = {};
  if (!set.endDate) {
    delete set.endDate;
    unset.endDate = "";
  }
  const col = await getCollection();
  await col.updateOne({ _id: new ObjectId(id) }, { $set: set, ...(Object.keys(unset).length ? { $unset: unset } : {}) });
  const after = (await getScheduleEntry(id))!;
  await log("schedule.updated", actor, id, {
    summary: describeEntry(after),
    before: auditSnapshot(before),
    after: auditSnapshot(after),
  });
  return after;
}

/** Különjárat egy napjának kihagyása / visszaállítása. */
export async function setOccurrenceCancelled(id: string, day: string, cancelled: boolean, actor: ScheduleActor) {
  const entry = await getScheduleEntry(id);
  if (!entry) throw new ScheduleValidationError("A bejegyzés nem található.");
  if (entry.kind !== "special_run") throw new ScheduleValidationError("Csak különjárat napja hagyható ki.");
  if (!isDateKey(day)) throw new ScheduleValidationError("Hibás nap.");
  const col = await getCollection();
  await col.updateOne(
    { _id: new ObjectId(id) },
    {
      ...(cancelled ? { $addToSet: { cancelledDates: day } } : { $pull: { cancelledDates: day } }),
      $set: { updatedAt: Date.now(), updatedBy: actor.email, updatedByName: actor.name || actor.email },
    } as any
  );
  const after = (await getScheduleEntry(id))!;
  await log(cancelled ? "schedule.occurrence_cancelled" : "schedule.occurrence_restored", actor, id, {
    summary: `${entry.title || "Különjárat"} – ${formatHuDate(day)}`,
    day,
  });
  return after;
}

export async function deleteScheduleEntry(id: string, actor: ScheduleActor): Promise<boolean> {
  const before = await getScheduleEntry(id);
  if (!before) return false;
  const col = await getCollection();
  // Puha törlés: a bejegyzés megmarad, hogy a naplóból visszakövethető legyen
  await col.updateOne(
    { _id: new ObjectId(id) },
    { $set: { deletedAt: Date.now(), deletedBy: actor.email, deletedByName: actor.name || actor.email } }
  );
  await log("schedule.deleted", actor, id, { summary: describeEntry(before), before: auditSnapshot(before) });
  return true;
}

export async function listScheduleLogs(limit = 100, skip = 0, entryId?: string): Promise<AuditLog[]> {
  await initAuditIndexes();
  const col = await getAuditLogsCollection();
  const query: any = { targetType: SCHEDULE_AUDIT_TARGET };
  if (entryId) query.targetId = entryId;
  const docs = await col.find(query).sort({ timestamp: -1 }).skip(skip).limit(limit).toArray();
  return docs.map((d: any) => ({ ...d, _id: d._id.toString() }));
}

// ─── Kiosztáskori ellenőrzés: szabadnap / szabadság / különjárat ütközés ───

export interface DriverScheduleConflict {
  entryId: string;
  kind: ScheduleKind;
  title: string;
  day: string;
  driverId: string;
  driverName: string;
  /** Különjáratnál az ütköző indulás(ok) */
  departures?: string[];
  message: string;
}

function tripDay(trip: TripLike): string | null {
  const m = /^(\d{4}-\d{2}-\d{2})/.exec((trip.pickupDate || "").trim());
  return m ? m[1] : null;
}

export function describeScheduleConflict(c: Omit<DriverScheduleConflict, "message">): string {
  const day = formatHuDate(c.day);
  if (c.kind === "day_off") return `${c.driverName} szabadnapos ezen a napon (${day})${c.title ? ` – ${c.title}` : ""}.`;
  if (c.kind === "leave") return `${c.driverName} szabadságon van ezen a napon (${day})${c.title ? ` – ${c.title}` : ""}.`;
  const deps = c.departures?.length ? ` ${c.departures.join(", ")} indulás.` : "";
  return `${c.driverName} ekkor különjáraton van: „${c.title || "Különjárat"}”, ${day}${deps}`;
}

/**
 * A megadott utak idején melyik sofőr szabadnapos / szabadságon van / különjáraton van.
 * driverIds üres vagy hiányzik: minden sofőrre (a választó listához).
 * Különjáratnál egy indulás ~2,5 órát foglal (mint egy városi út), és csak az időben átfedő indulás számít.
 */
export async function findDriverScheduleConflicts(
  trips: TripLike[],
  driverIds?: string[]
): Promise<DriverScheduleConflict[]> {
  const days = trips.map(tripDay).filter((d): d is string => !!d);
  if (days.length === 0) return [];
  const from = days.reduce((a, b) => (a < b ? a : b));
  const to = days.reduce((a, b) => (a > b ? a : b));
  const wanted = driverIds?.length ? new Set(driverIds) : null;
  const entries = (await listScheduleEntries(from, to)).filter(
    (e) => e.driverIds.length > 0 && (!wanted || e.driverIds.some((id) => wanted.has(id)))
  );
  const out: DriverScheduleConflict[] = [];
  const seen = new Set<string>();
  for (const trip of trips) {
    const day = tripDay(trip);
    if (!day) continue;
    for (const e of entries) {
      if (!entryOccursOn(e, day)) continue;
      let departures: string[] | undefined;
      if (e.kind === "special_run" && e.departures?.length) {
        const hit = e.departures.filter((d) => tripsOverlap({ pickupDate: day, pickupTime: d.time }, trip));
        if (hit.length === 0) continue;
        departures = hit.map((d) => d.time);
      }
      e.driverIds.forEach((driverId, i) => {
        if (wanted && !wanted.has(driverId)) return;
        const key = `${e._id}|${day}|${driverId}`;
        if (seen.has(key)) return;
        seen.add(key);
        const base = { entryId: e._id, kind: e.kind, title: e.title || "", day, driverId, driverName: e.driverNames[i] || "A sofőr", departures };
        out.push({ ...base, message: describeScheduleConflict(base) });
      });
    }
  }
  // szabadság/szabadnap elöl, mert az a súlyosabb
  return out.sort((a, b) => (a.kind === "special_run" ? 1 : 0) - (b.kind === "special_run" ? 1 : 0));
}

/** Felülbírálás rögzítése a beosztás naplójába is (az érintett bejegyzésnél látszik, ki és mire osztotta be mégis). */
export async function logScheduleOverrides(
  conflicts: DriverScheduleConflict[],
  actor: ScheduleActor,
  context: string,
  note?: string
) {
  const byEntry = new Map<string, DriverScheduleConflict>();
  for (const c of conflicts) if (!byEntry.has(c.entryId)) byEntry.set(c.entryId, c);
  await Promise.all(
    Array.from(byEntry.values()).map((c) =>
      log("schedule.override", actor, c.entryId, {
        summary: `${c.message} Mégis kiosztva: ${context}.`,
        ...(note ? { note } : {}),
      })
    )
  );
}
