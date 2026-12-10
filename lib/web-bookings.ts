import { randomBytes } from "crypto";
/**
 * A pannontransfer.eu weboldal foglalásai (transzfer igények árajánlat-folyamattal, last minute
 * jelentkezések, autóbérlések, regisztrált utasok). A weboldal ugyanazon a MongoDB fürtön, külön
 * adatbázisban tárolja őket; itt olvassuk ki a diszpécser felület „Weboldal" nézetéhez.
 *
 * Az e-mailt küldő műveleteket (árajánlat, véglegesítés, elutasítás, last minute beállítás) a
 * weboldal saját végpontjai végzik – így a levelek ugyanarról a címről, ugyanazzal a sablonnal
 * mennek ki, és az ügyfél elfogadó/elutasító linkjei a weboldalra mutatnak.
 */
import { ObjectId } from "mongodb";
import { getMongoClient, getMongoDb } from "./mongodb";

const WEBSITE_DB = process.env.WEBSITE_MONGODB_DB || "negyedikdemo";
export const WEBSITE_BASE_URL = (process.env.WEBSITE_BASE_URL || "https://www.pannontransfer.eu").replace(/\/+$/, "");

export async function getWebsiteDb() {
  const client = await getMongoClient();
  return client.db(WEBSITE_DB);
}

/** A weboldalas foglaláshoz tartozó diszpécser foglalás rövid adatai (link, státusz, kiosztott sofőr/autó). */
export interface WebBookingNativeInfo {
  id: string;
  bookingCode: string;
  status: string;
  driverName?: string;
  driverPhone?: string;
  vehicleName?: string;
  vehiclePlates?: string;
}

function iso(value: unknown): string | null {
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "string" || typeof value === "number") {
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? null : d.toISOString();
  }
  return null;
}

function serialize(doc: Record<string, any>): Record<string, any> {
  const out: Record<string, any> = { ...doc, _id: String(doc._id) };
  for (const key of ["createdAt", "quoteSentAt", "quoteRespondedAt", "finalConfirmationSentAt", "rejectedAt"]) {
    if (key in out) out[key] = iso(out[key]);
  }
  return out;
}

/** Az e-mailek HTML-je nagy; a listában csak az jelzi, hogy van-e – az előnézet külön kéri le. */
function stripEmailHtml(doc: Record<string, any>): Record<string, any> {
  const emails = doc.emails || {};
  return {
    ...doc,
    emails: {
      adminEmailSent: !!emails.adminEmailSent,
      customerEmailSent: !!emails.customerEmailSent,
      hasCustomerEmailHtml: !!emails.hasCustomerEmailHtml,
      hasAdminEmailHtml: !!emails.hasAdminEmailHtml,
    },
  };
}

const EMAIL_FLAGS = {
  "emails.hasCustomerEmailHtml": { $gt: [{ $strLenCP: { $ifNull: ["$emails.customerEmailHtml", ""] } }, 0] },
  "emails.hasAdminEmailHtml": { $gt: [{ $strLenCP: { $ifNull: ["$emails.adminEmailHtml", ""] } }, 0] },
};

async function listWithoutEmailHtml(collection: string): Promise<Record<string, any>[]> {
  const db = await getWebsiteDb();
  const docs = await db
    .collection(collection)
    .aggregate([
      { $sort: { createdAt: -1 } },
      { $addFields: EMAIL_FLAGS },
      { $project: { "emails.customerEmailHtml": 0, "emails.adminEmailHtml": 0, meta: 0 } },
    ])
    .toArray();
  return docs.map((d) => stripEmailHtml(serialize(d)));
}

async function loadNativeInfo(): Promise<Record<string, WebBookingNativeInfo>> {
  const db = await getMongoDb();
  const natives = await db
    .collection("bookings")
    .find(
      { portal: "weboldal", webBookingId: { $exists: true } },
      {
        projection: {
          webBookingId: 1,
          bookingCode: 1,
          status: 1,
          assignedDriverId: 1,
          assignedDriverName: 1,
          assignedVehicleId: 1,
          assignedVehicleName: 1,
        },
      }
    )
    .toArray();

  const objectIds = (values: unknown[]) =>
    Array.from(new Set(values.filter((v): v is string => typeof v === "string" && ObjectId.isValid(v)))).map((v) => new ObjectId(v));
  const driverIds = objectIds(natives.map((n) => n.assignedDriverId));
  const vehicleIds = objectIds(natives.map((n) => n.assignedVehicleId));
  const [drivers, vehicles] = await Promise.all([
    driverIds.length
      ? db.collection("staff_users").find({ _id: { $in: driverIds } }, { projection: { phone: 1 } }).toArray()
      : [],
    vehicleIds.length
      ? db.collection("vehicles").find({ _id: { $in: vehicleIds } }, { projection: { plates: 1, name: 1 } }).toArray()
      : [],
  ]);
  const phoneById = new Map(drivers.map((d: any) => [String(d._id), String(d.phone || "")]));
  const platesById = new Map(vehicles.map((v: any) => [String(v._id), String(v.plates || v.name || "")]));

  const map: Record<string, WebBookingNativeInfo> = {};
  for (const n of natives) {
    map[String(n.webBookingId)] = {
      id: String(n._id),
      bookingCode: String(n.bookingCode || ""),
      status: String(n.status || ""),
      driverName: n.assignedDriverName || undefined,
      driverPhone: (n.assignedDriverId && phoneById.get(String(n.assignedDriverId))) || undefined,
      vehicleName: n.assignedVehicleName || undefined,
      vehiclePlates: (n.assignedVehicleId && platesById.get(String(n.assignedVehicleId))) || n.assignedVehicleName || undefined,
    };
  }
  return map;
}

async function loadRegisteredUsers(bookings: Record<string, any>[]) {
  const db = await getWebsiteDb();
  const users = await db.collection("users").find({}, { projection: { name: 1, email: 1, createdAt: 1 } }).sort({ createdAt: -1 }).toArray();
  return users.map((user) => {
    const email = String(user.email || "").toLowerCase();
    const trips = bookings.filter((b) => String(b.coordinatorEmail || "").toLowerCase() === email);
    return {
      _id: String(user._id),
      name: user.name || "",
      email: user.email || "",
      createdAt: iso(user.createdAt),
      tripCount: trips.length,
      lastTripDate: trips[0]?.createdAt || null,
    };
  });
}

export async function loadWebBookingsOverview() {
  const [bookings, lastMinuteRaw, carRental, native] = await Promise.all([
    listWithoutEmailHtml("bookings"),
    getWebsiteDb().then((db) => db.collection("last_minute_bookings").find({}).sort({ createdAt: -1 }).toArray()),
    listWithoutEmailHtml("car_rental_bookings"),
    loadNativeInfo(),
  ]);
  const users = await loadRegisteredUsers(bookings);
  return {
    bookings,
    lastMinuteBookings: lastMinuteRaw.map(serialize),
    carRentalBookings: carRental,
    users,
    native,
  };
}

/** Egy foglalás eltárolt e-mailje (előnézethez). */
export async function getWebBookingEmailHtml(
  id: string,
  type: "customer" | "admin",
  collection: "bookings" | "car_rental_bookings"
): Promise<string | null> {
  if (!ObjectId.isValid(id)) return null;
  const db = await getWebsiteDb();
  const doc = await db.collection(collection).findOne({ _id: new ObjectId(id) }, { projection: { emails: 1 } });
  const html = type === "customer" ? doc?.emails?.customerEmailHtml : doc?.emails?.adminEmailHtml;
  return typeof html === "string" && html ? html : null;
}

/** Hívás a weboldal egyik végpontjára; a választ (státusz + JSON) adja vissza. */
export async function callWebsiteApi(
  path: string,
  init: { method: "GET" | "POST" | "PUT"; body?: unknown }
): Promise<{ ok: boolean; status: number; data: any }> {
  try {
    const headers: Record<string, string> = {};
    if (init.body !== undefined) headers["Content-Type"] = "application/json";
    if (init.method !== "GET") {
      // Egyszer használatos jegy a weboldal adatbázisában: ezzel igazoljuk, hogy a hívás a diszpécser rendszerből jön.
      const ticket = randomBytes(32).toString("hex");
      const db = await getWebsiteDb();
      await db.collection("internal_call_tickets").insertOne({ _id: ticket as any, createdAt: Date.now() });
      headers["x-pt-internal-ticket"] = ticket;
    }
    const res = await fetch(`${WEBSITE_BASE_URL}${path}`, {
      method: init.method,
      headers,
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      cache: "no-store",
    });
    const data = await res.json().catch(() => null);
    return { ok: res.ok, status: res.status, data };
  } catch (error) {
    console.error("[web-bookings] weboldal hívás sikertelen", path, error);
    return { ok: false, status: 502, data: { error: "A weboldal nem érhető el." } };
  }
}
