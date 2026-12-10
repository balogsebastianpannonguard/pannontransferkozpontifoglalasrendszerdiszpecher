import { ObjectId, Filter } from "mongodb";
import { getMongoDb } from "./mongodb";
import type { Currency } from "./currency";
import { once } from "./once";
import type { AdditionalPassenger, ExtraPickup } from "./passengers";
import type { AddressRequestState } from "./address-check";
import type { BookingRideGroupFields } from "./ride-groups-shared";

// BookingStatus display logic lives in ./booking-status (no server-only
// deps) so it stays importable from client components. Re-exported here
// (type-only, so it's erased at build time and doesn't pull mongodb into
// client bundles) for files that already import BookingStatus from here.
export type { BookingStatus } from "./booking-status";
import type { BookingStatus } from "./booking-status";
export type BookingCategory = 'airport' | 'city' | 'long-distance' | 'vip' | 'partner';
export type PaymentMethod = 'card' | 'bank' | 'cash';
export type TransferType = 'standard' | 'executive';

export interface BookingAuditEntry {
  timestamp: number;
  action: string;
  actor: string;
  details?: string;
}

export interface BookingViewer {
  email: string;
  name: string;
  viewedAt: number;
}

export interface Booking extends BookingRideGroupFields {
  _id?: string;
  portal?: string;
  /** NI: a foglaláson megadott admin e-mail (a partnerportál tölti ki). */
  adminEmail?: string;
  language?: 'hu' | 'en'; // Traveller UI language for traveller-facing emails
  bookingCode: string;
  userEmail: string;
  travelerEmail: string;
  travelerName: string;
  travelerPhone: string;
  customerType?: 'individual' | 'company';
  secondTravelerEmail?: string;
  secondTravelerPhone?: string;
  /** További utasok a fő utason kívül (név kötelező; e-mail, telefon, eltérő felvételi hely opcionális) – a partnerportál tölti ki. */
  additionalPassengers?: AdditionalPassenger[];
  /** További felvételi pontok saját idővel – a diszpécser veszi fel a közös fuvar oldalán. */
  extraPickups?: ExtraPickup[];
  companyName?: string;
  paymentMethod: PaymentMethod;
  transferType: TransferType;
  fromType: 'airport' | 'other';
  fromAddress: string;
  toType: 'airport' | 'other';
  toAddress: string;
  flightNumber?: string;
  pickupDate: string;
  pickupTime: string;
  travelers: number;
  luggage: number;
  comment?: string;
  category: BookingCategory;
  status: BookingStatus;
  assignedDriverId?: string;
  assignedDriverName?: string;
  assignedVehicleId?: string;
  assignedVehicleName?: string;
  // A diszpécser által kiválasztott, de még ki nem osztott sofőr/jármű (pl. "SZS" a VIP útra) — hogy
  // visszalépve is megmaradjon. Nem foglal erőforrást; hozzárendeléskor az assigned* mezőkkel egyezik.
  plannedDriverId?: string;
  plannedDriverName?: string;
  plannedVehicleId?: string;
  plannedVehicleName?: string;
  /** Rövid útvonal a naptár csempéjén (pl. "Db-Bp"), a diszpécser adja meg. Üres → automatikus a címekből. */
  routeLabel?: string;
  driverNotified?: boolean;
  driverAcknowledged?: boolean;
  /** Az utas (foglaló) megkapta-e a "Véglegesítés" visszaigazoló e-mailt. */
  passengerNotified?: boolean;
  /** Az utolsó utas-értesítési kísérlet időpontja (sikeres vagy sikertelen). */
  passengerNotifiedAt?: number;
  /** Ki küldte ki az utolsó utas-értesítést (diszpécser neve / e-mail címe). */
  passengerNotifiedBy?: string;
  /** Melyik címre ment ki az utolsó utas-értesítés. */
  passengerNotifiedTo?: string;
  /** Az utolsó utas-értesítés kiküldése sikertelen volt. */
  passengerNotifyFailed?: boolean;
  price?: number;
  /** A `price` pénzneme – nincs megadva esetén HUF. */
  priceCurrency?: Currency;
  priceApprovalStatus?: 'pending_approval' | 'approved' | 'rejected' | null;
  priceApprovalRequest?: {
    requestedPrice: number;
    requestedBy: string;
    requestedAt: number;
    originalPrice?: number;
    /** A requestedPrice/originalPrice pénzneme – nincs megadva esetén HUF. */
    currency?: Currency;
    reason?: string;
  } | null;
  priceApprovalResponse?: {
    respondedBy: string;
    respondedAt: number;
    decision: 'approved' | 'rejected';
    comment?: string;
  } | null;
  createdBy?: string;
  createdAt: number;
  updatedAt: number;
  auditTrail?: BookingAuditEntry[];
  lastStatusChange?: {
    oldStatus: string;
    newStatus: string;
    changedAt: number;
    changedBy: string;
    details?: string;
  };
  // Track link fields (shared with the partnercégek / driver apps via the same MongoDB collection)
  bookingTrackToken?: string;   // Unique token for the passenger status/modify page
  trackLinkActive?: boolean;    // Set to false by the driver app on trip finalization
  /** Teszt foglalás: csak admin látja a diszpécser felületen, zölden villog, számlálókba nem számít. */
  isTest?: boolean;
  sharedLinkToken?: string;     // The company shared-link token used to create this booking (if any)
  /** Mely diszpécserek nyitották meg eddig ezt a foglalást (legutóbbi megtekintésük időpontjával). */
  viewedBy?: BookingViewer[];
  /** Az utolsó megtekintés időpontja - az ennél korábbi auditTrail események már nem jelennek meg értesítésként senkinek. */
  notificationsSeenAt?: number;
  /** Pontos cím bekérése az utastól (házszám nélküli címnél) – lásd lib/address-request.ts. */
  addressRequest?: AddressRequestState;
  /** A diszpécser elfogadta így a címet ("ez a cím így jó") – a pontos szöveghez kötve. */
  addressOk?: { from?: string; to?: string };
  /** A pannontransfer.eu weboldalról érkezett foglalás (portal: "weboldal") fajtája. */
  webKind?: 'transfer' | 'car-rental' | 'last-minute';
  /** A weboldal adatbázisában lévő eredeti foglalás azonosítója. */
  webBookingId?: string;
  /** A weboldalon megadott forrás (pl. "Magánszemély (Főoldal)", "Autóbérlés"). */
  webSource?: string;
  /** Az árajánlat állapota a weboldalas folyamatban. */
  webQuote?: {
    status?: 'sent' | 'accepted' | 'rejected' | 'admin_rejected';
    price?: string;
    sentAt?: number;
    respondedAt?: number;
    rejectReason?: string;
  };
  /** A végleges visszaigazolásban az ügyfélnek megküldött sofőr-adatok. */
  webDriver?: { phone?: string; licensePlate?: string };
  webFinalConfirmationSentAt?: number;
  /** Autóbérlés adatai. */
  webRental?: { carName?: string; licensePlate?: string | null; startDate?: string; endDate?: string; days?: number | null };
}

const COLLECTION_NAME = "bookings";

function convertId(doc: any): Booking {
  return {
    ...doc,
    _id: doc._id.toString(),
  } as Booking;
}

export async function getBookingsCollection() {
  const db = await getMongoDb();
  return db.collection<Booking>(COLLECTION_NAME);
}

export function initBookingIndexes() {
  return once("booking-indexes", async () => {
    const col = await getBookingsCollection();
    try {
      await Promise.all([
        col.createIndex({ bookingCode: 1 }, { unique: true }),
        col.createIndex({ userEmail: 1 }),
        col.createIndex({ status: 1 }),
        col.createIndex({ pickupDate: 1, pickupTime: 1 }),
        col.createIndex({ createdAt: 1 }),
        col.createIndex({ assignedDriverId: 1 }),
        col.createIndex({ rideGroupId: 1 }, { sparse: true }),
      ]);
    } catch {}
  });
}

export async function listAllBookings(
  filter?: { status?: BookingStatus; fromDate?: string; toDate?: string; priceApprovalStatus?: string },
  opts?: { includeTest?: boolean }
): Promise<Booking[]> {
  await initBookingIndexes();
  const col = await getBookingsCollection();
  const query: Filter<any> = {};
  // Teszt foglalásokat (isTest) csak admin lát.
  if (!opts?.includeTest) query.isTest = { $ne: true };
  if (filter?.status) {
    query.status = filter.status;
  }
  if (filter?.fromDate) {
    query.pickupDate = { ...(query.pickupDate || {}), $gte: filter.fromDate };
  }
  if (filter?.toDate) {
    query.pickupDate = { ...(query.pickupDate || {}), $lte: filter.toDate };
  }
  if (filter?.priceApprovalStatus) {
    query.priceApprovalStatus = filter.priceApprovalStatus;
  }
  // A listázáshoz az auditTrail (esemény-napló) nem kell, de akár több száz foglalásnál is nagy; a részletező oldal külön kéri le.
  const docs = await col.find(query, { projection: { auditTrail: 0 } }).sort({ createdAt: -1 }).toArray();
  return docs.map(convertId);
}

export async function listPendingBookings(): Promise<Booking[]> {
  await initBookingIndexes();
  const col = await getBookingsCollection();
  const docs = await col.find({ status: 'pending' }).sort({ createdAt: 1 }).toArray();
  return docs.map(convertId);
}

export async function getBookingById(id: ObjectId | string): Promise<Booking | null> {
  const col = await getBookingsCollection();
  const oid: ObjectId = typeof id === "string" ? new ObjectId(id) : id;
  const doc = await col.findOne({ _id: oid } as any);
  if (!doc) return null;
  return convertId(doc);
}

/** Egy foglalás végleges törlése (csak admin teszteléshez, az API-ban ellenőrizve). */
export async function deleteBookingById(id: ObjectId | string): Promise<boolean> {
  const col = await getBookingsCollection();
  const oid: ObjectId = typeof id === "string" ? new ObjectId(id) : id;
  const res = await col.deleteOne({ _id: oid } as any);
  return res.deletedCount === 1;
}

export async function getBookingByCode(code: string): Promise<Booking | null> {
  const col = await getBookingsCollection();
  const doc = await col.findOne({ bookingCode: code });
  if (!doc) return null;
  return convertId(doc);
}

/**
 * Feljegyzi, hogy egy diszpécser megnyitotta a foglalást: hozzáadja/frissíti a
 * viewedBy listát, és előre tolja a notificationsSeenAt határt, hogy a meglévő
 * értesítések (ennél korábbi auditTrail események) eltűnjenek mindenki számára -
 * ne csak a megtekintő böngészőjében.
 */
export async function markBookingViewed(
  id: ObjectId | string,
  viewer: { email: string; name: string }
): Promise<void> {
  const col = await getBookingsCollection();
  const oid: ObjectId = typeof id === "string" ? new ObjectId(id) : id;
  const now = Date.now();

  const updated = await col.updateOne(
    { _id: oid, "viewedBy.email": viewer.email } as any,
    { $set: { "viewedBy.$.viewedAt": now, "viewedBy.$.name": viewer.name, notificationsSeenAt: now } } as any
  );
  if (updated.matchedCount === 0) {
    await col.updateOne(
      { _id: oid } as any,
      {
        $push: { viewedBy: { email: viewer.email, name: viewer.name, viewedAt: now } },
        $set: { notificationsSeenAt: now },
      } as any
    );
  }
}

export async function assignBooking(
  id: ObjectId | string,
  assignment: { driverId: string; driverName: string; vehicleId: string; vehicleName: string },
  actor: string
): Promise<Booking | null> {
  const col = await getBookingsCollection();
  const oid: ObjectId = typeof id === "string" ? new ObjectId(id) : id;
  const now = Date.now();
  const details = `Hozzárendelve: ${assignment.driverName} - ${assignment.vehicleName}`;
  const res = await col.findOneAndUpdate(
    { _id: oid } as any,
    {
      $set: {
        assignedDriverId: assignment.driverId,
        assignedDriverName: assignment.driverName,
        assignedVehicleId: assignment.vehicleId,
        assignedVehicleName: assignment.vehicleName,
        // A kiválasztás követi a hozzárendelést (visszavonáskor üres lesz).
        plannedDriverId: assignment.driverId,
        plannedDriverName: assignment.driverName,
        plannedVehicleId: assignment.vehicleId,
        plannedVehicleName: assignment.vehicleName,
        updatedAt: now,
      },
      $push: {
        auditTrail: {
          timestamp: now,
          action: 'assigned',
          actor,
          details,
        },
      },
    },
    { returnDocument: 'after' }
  );
  if (!res) return null;
  return convertId(res);
}

export async function updateBookingStatus(
  id: ObjectId | string,
  status: BookingStatus,
  actor: string,
  details?: string
): Promise<Booking | null> {
  const col = await getBookingsCollection();
  const oid: ObjectId = typeof id === "string" ? new ObjectId(id) : id;
  const existing = await col.findOne({ _id: oid } as any);
  if (!existing) return null;
  const oldStatus = existing.status;
  const now = Date.now();
  const res = await col.findOneAndUpdate(
    { _id: oid } as any,
    {
      $set: {
        status,
        updatedAt: now,
        lastStatusChange: {
          oldStatus,
          newStatus: status,
          changedAt: now,
          changedBy: actor,
          details: details || '',
        },
      },
      $push: {
        auditTrail: {
          timestamp: now,
          action: `status:${oldStatus}->${status}`,
          actor,
          details,
        },
      },
    },
    { returnDocument: 'after' }
  );
  if (!res) return null;
  return convertId(res);
}

export async function updateBooking(
  id: ObjectId | string,
  patch: Partial<Omit<Booking, "_id" | "createdAt" | "updatedAt" | "auditTrail">>,
  actor: string,
  details?: string
): Promise<Booking | null> {
  const col = await getBookingsCollection();
  const oid: ObjectId = typeof id === "string" ? new ObjectId(id) : id;
  const now = Date.now();
  const res = await col.findOneAndUpdate(
    { _id: oid } as any,
    {
      $set: {
        ...patch,
        updatedAt: now,
      },
      $push: {
        auditTrail: {
          timestamp: now,
          action: 'modified',
          actor,
          details,
        },
      },
    },
    { returnDocument: 'after' }
  );
  if (!res) return null;
  return convertId(res);
}

/**
 * Ha a diszpécser bármit módosít egy még érintetlen ("Beérkezett", piros) foglaláson — árat ír be,
 * időpontot/címet/sofőrt állít stb. —, a foglalás "Módosított" (sárga) lesz. Csak a "pending"
 * állapotot váltja (atomikusan), így az "Értesítve" vagy lezárt utak státusza nem lép vissza.
 * A státuszt a "Kiküldés sofőrnek"-hez hasonlóan állítja, lastStatusChange nélkül (nem értesít partnert).
 * Visszaadja a frissített foglalást, vagy null-t, ha nem kellett váltani.
 */
export async function markBookingTouchedByDispatcher(id: ObjectId | string): Promise<Booking | null> {
  const col = await getBookingsCollection();
  const oid: ObjectId = typeof id === "string" ? new ObjectId(id) : id;
  const res = await col.findOneAndUpdate(
    { _id: oid, status: "pending" } as any,
    { $set: { status: "modified" } },
    { returnDocument: 'after' }
  );
  if (!res) return null;
  return convertId(res);
}

export async function getBookingsForMonth(year: number, month: number): Promise<Booking[]> {
  await initBookingIndexes();
  const col = await getBookingsCollection();
  const mm = String(month + 1).padStart(2, '0');
  const yyyy = String(year);
  const prefix = `${yyyy}-${mm}`;
  const docs = await col.find({ pickupDate: { $regex: `^${prefix}` } }).sort({ pickupDate: 1, pickupTime: 1 }).toArray();
  return docs.map(convertId);
}

function generateBookingCode(): string {
  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let rand = '';
  for (let i = 0; i < 6; i++) {
    rand += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return `PT${yyyy}${mm}${dd}${rand}`;
}

export async function createBooking(
  data: Partial<Omit<Booking, "_id" | "bookingCode" | "createdAt" | "updatedAt" | "auditTrail">> & {
    userEmail: string;
    travelerEmail: string;
    travelerName: string;
    travelerPhone: string;
    paymentMethod: PaymentMethod;
    transferType: TransferType;
    fromType: 'airport' | 'other';
    fromAddress: string;
    toType: 'airport' | 'other';
    toAddress: string;
    pickupDate: string;
    pickupTime: string;
    travelers: number;
    luggage: number;
    category: BookingCategory;
  },
  actor?: string
): Promise<Booking> {
  await initBookingIndexes();
  const col = await getBookingsCollection();
  const now = Date.now();

  let bookingCode = generateBookingCode();
  let exists = await col.findOne({ bookingCode });
  let attempts = 0;
  while (exists && attempts < 20) {
    bookingCode = generateBookingCode();
    exists = await col.findOne({ bookingCode });
    attempts++;
  }

  const status: BookingStatus = (data.status as BookingStatus) || 'pending';
  const auditEntry: BookingAuditEntry = {
    timestamp: now,
    action: 'created',
    actor: actor || data.userEmail || 'system',
    details: 'Foglalás létrehozva',
  };

  const booking: Omit<Booking, "_id"> = {
    ...data,
    bookingCode,
    status,
    createdBy: actor || data.createdBy || data.userEmail,
    createdAt: now,
    updatedAt: now,
    auditTrail: [auditEntry],
  };

  const res = await col.insertOne(booking as any);
  const created = await col.findOne({ _id: res.insertedId });
  if (!created) throw new Error("Booking creation failed");
  return convertId(created);
}

export async function countBookingsByStatus(status?: BookingStatus): Promise<{ pendingCount: number; totalCount: number }> {
  await initBookingIndexes();
  const col = await getBookingsCollection();
  // A teszt foglalások (isTest) nem számítanak bele a számlálókba.
  const totalCount = await col.countDocuments({ isTest: { $ne: true } });
  const pendingCount = await col.countDocuments({ status: 'pending', isTest: { $ne: true } });
  return { pendingCount, totalCount };
}
