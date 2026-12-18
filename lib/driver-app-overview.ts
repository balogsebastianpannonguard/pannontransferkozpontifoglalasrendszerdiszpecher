import { getMongoDb } from "./mongodb";
import { ATTENDANCE_SOURCE, getAttendanceDb } from "./attendance-sync";

/**
 * Sofőr applikáció (pannontransfersoforok) áttekintés – csak adminoknak.
 *
 * A Sofőr appban jelenleg a Jelenléti ívből szinkronizált sofőrökkel dolgozunk; 2026-12-18
 * óta ott az éles fuvarok is látszanak, nem csak a teszt foglalások (pannontransfersoforok:
 * lib/trip-visibility.ts). Ez a modul csak olvas.
 */

export const DRIVER_APP_URL = "https://pannontransfersoforok.vercel.app";
/** A Sofőr app jelenlegi beállítása – a pannontransfersoforok/lib/trip-visibility.ts tükre. */
export const DRIVER_APP_ONLY_TEST_TRIPS = false;

const APP_VISIBLE_STATUSES = ["confirmed", "modified", "in-progress", "completed"];

export interface DriverAppTrip {
  _id: string;
  bookingCode: string;
  pickupDate: string;
  pickupTime: string;
  fromAddress: string;
  toAddress: string;
  status: string;
  isTest: boolean;
  driverNotified: boolean;
  driverAcknowledged: boolean;
}

export interface DriverAppDriver {
  id: string;
  name: string;
  email: string;
  phone: string;
  /** Kifejezetten letiltott fiók a Sofőr appban (status nem "active"). */
  blocked: boolean;
  /** Admin kapcsoló: használhatja-e a Sofőr appot (staff_users.driverAppDisabled !== true). */
  appAccessEnabled: boolean;
  appAccessChangedAt: number | null;
  appAccessChangedBy: string;
  /** Van érvényes Jelenléti ív jelszava → ezzel be tud lépni a Sofőr appba. */
  hasAttendancePassword: boolean;
  /** Saját Sofőr app jelszó. */
  hasOwnPassword: boolean;
  hasDirectLink: boolean;
  lastLoginAt: number | null;
  /** A Sofőr appban most látható fuvarok (kiküldve + megfelelő státusz + szűrő). */
  visibleTrips: DriverAppTrip[];
  /** Kiküldött éles fuvarok, amelyeket a szűrő miatt NEM lát (közelgők). */
  hiddenUpcomingLiveTrips: number;
  /** Kiosztott, de még ki nem küldött fuvarok (közelgők). */
  notSentUpcomingTrips: number;
  inProgressTrip: DriverAppTrip | null;
  /** Készülékzár: a fiók csak párosított készülékről használható (pannontransfersoforok: lib/device-lock.ts). */
  deviceLockEnabled: boolean;
  devices: DriverAppDevice[];
  /** Folyamatban lévő (még fel nem használt) párosító kód lejárata. A kód maga nem olvasható vissza. */
  pairingExpiresAt: number | null;
  /** Más (nem párosított) készülékről jövő, elutasított kísérletek. */
  deviceDeniedCount: number;
  deviceDeniedLastAt: number | null;
}

export interface DriverAppDevice {
  id: string;
  /** Olvasható megnevezés: típus (pl. 25099RP13G) vagy rendszer + böngésző. */
  label: string;
  platform: string;
  screen: string;
  pairedAt: number | null;
  pairedBy: string;
  /** Utolsó használat (app megnyitása vagy belépés) erről a készülékről. */
  lastSeenAt: number | null;
  lastLoginAt: number | null;
  loginCount: number;
  openCount: number;
}

function deviceLabel(model: string, ua: string): string {
  if (model) return model;
  const os = /iPhone/.test(ua) ? "iPhone" : /iPad/.test(ua) ? "iPad" : /Android/.test(ua) ? "Android" : /Mac OS X/.test(ua) ? "Mac" : /Windows/.test(ua) ? "Windows" : "";
  const browser = /Edg\//.test(ua) ? "Edge" : /CriOS|Chrome\//.test(ua) ? "Chrome" : /Firefox\//.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : "";
  return [os, browser].filter(Boolean).join(" · ") || "Ismeretlen készülék";
}

export interface DriverAppOverview {
  appUrl: string;
  onlyTestTrips: boolean;
  attendanceConnected: boolean;
  drivers: DriverAppDriver[];
  generatedAt: number;
}

function todayKey() {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Budapest" }).format(new Date());
}

function toTs(v: unknown): number | null {
  if (v == null) return null;
  const t = v instanceof Date ? v.getTime() : typeof v === "number" ? v : Date.parse(String(v));
  return Number.isFinite(t) ? t : null;
}

export async function getDriverAppOverview(): Promise<DriverAppOverview> {
  const db = await getMongoDb();
  const staff = await db
    .collection("staff_users")
    .find(
      { role: "driver", source: ATTENDANCE_SOURCE },
      {
        projection: {
          name: 1,
          email: 1,
          phone: 1,
          status: 1,
          driverAppDisabled: 1,
          driverAppAccessChangedAt: 1,
          driverAppAccessChangedBy: 1,
          passwordHash: 1,
          hashedPassword: 1,
          directLoginTokenHash: 1,
          lastLoginAt: 1,
          driverAppDeviceLock: 1,
          driverAppDevices: 1,
          "driverAppPairing.expiresAt": 1,
          driverAppDeviceDeniedCount: 1,
          driverAppDeviceDeniedLastAt: 1,
        },
      }
    )
    .sort({ name: 1 })
    .toArray();

  // Jelenléti ív jelszavak (csak létezés + jóváhagyás; a hash nem hagyja el a szervert)
  const attendancePw = new Map<string, boolean>();
  let attendanceConnected = false;
  try {
    const adb = await getAttendanceDb();
    if (adb) {
      attendanceConnected = true;
      const users = await adb
        .collection("users")
        .find({}, { projection: { email: 1, password: 1, isAdminApproved: 1 } })
        .toArray();
      for (const u of users) {
        const email = String(u.email || "").trim().toLowerCase();
        if (email) attendancePw.set(email, typeof u.password === "string" && !!u.password && u.isAdminApproved !== false);
      }
    }
  } catch (err) {
    console.error("[driver-app] Jelenléti ív lekérdezés hiba", err);
  }

  const ids = staff.map((s) => s._id.toString());
  const today = todayKey();
  const bookings = await db
    .collection("bookings")
    .find(
      { assignedDriverId: { $in: ids } },
      {
        projection: {
          bookingCode: 1,
          pickupDate: 1,
          pickupTime: 1,
          fromAddress: 1,
          toAddress: 1,
          status: 1,
          isTest: 1,
          driverNotified: 1,
          driverAcknowledged: 1,
          assignedDriverId: 1,
        },
      }
    )
    .sort({ pickupDate: 1, pickupTime: 1 })
    .toArray();

  const drivers: DriverAppDriver[] = staff.map((s) => {
    const id = s._id.toString();
    const mine = bookings.filter((b) => b.assignedDriverId === id);
    const toTrip = (b: (typeof bookings)[number]): DriverAppTrip => ({
      _id: b._id.toString(),
      bookingCode: String(b.bookingCode || ""),
      pickupDate: String(b.pickupDate || ""),
      pickupTime: String(b.pickupTime || ""),
      fromAddress: String(b.fromAddress || ""),
      toAddress: String(b.toAddress || ""),
      status: String(b.status || ""),
      isTest: b.isTest === true,
      driverNotified: b.driverNotified === true,
      driverAcknowledged: b.driverAcknowledged === true,
    });
    const sentInApp = mine.filter((b) => b.driverNotified === true && APP_VISIBLE_STATUSES.includes(String(b.status)));
    const visible = sentInApp.filter((b) => !DRIVER_APP_ONLY_TEST_TRIPS || b.isTest === true);
    const upcoming = (b: (typeof bookings)[number]) =>
      String(b.pickupDate || "") >= today && b.status !== "completed" && b.status !== "cancelled";
    const inProgress = visible.find((b) => b.status === "in-progress");
    return {
      id,
      name: String(s.name || s.email || "Ismeretlen"),
      email: String(s.email || ""),
      phone: String(s.phone || ""),
      blocked: typeof s.status === "string" && s.status !== "active",
      appAccessEnabled: s.driverAppDisabled !== true,
      appAccessChangedAt: toTs(s.driverAppAccessChangedAt),
      appAccessChangedBy: String(s.driverAppAccessChangedBy || ""),
      hasAttendancePassword: attendancePw.get(String(s.email || "").trim().toLowerCase()) === true,
      hasOwnPassword: !!(s.passwordHash || s.hashedPassword),
      hasDirectLink: !!s.directLoginTokenHash,
      lastLoginAt: toTs(s.lastLoginAt),
      visibleTrips: visible.map(toTrip),
      hiddenUpcomingLiveTrips: DRIVER_APP_ONLY_TEST_TRIPS
        ? sentInApp.filter((b) => b.isTest !== true && upcoming(b)).length
        : 0,
      notSentUpcomingTrips: mine.filter((b) => b.driverNotified !== true && upcoming(b) && b.status !== "pending").length,
      inProgressTrip: inProgress ? toTrip(inProgress) : null,
      deviceLockEnabled: s.driverAppDeviceLock === true,
      devices: (Array.isArray(s.driverAppDevices) ? (s.driverAppDevices as Record<string, unknown>[]) : []).map((dev) => ({
        id: String(dev.id || ""),
        label: deviceLabel(String(dev.model || ""), String(dev.userAgent || "")),
        platform: String(dev.platform || ""),
        screen: String(dev.screen || ""),
        pairedAt: toTs(dev.pairedAt),
        pairedBy: String(dev.pairedBy || ""),
        lastSeenAt: toTs(dev.lastSeenAt),
        lastLoginAt: toTs(dev.lastLoginAt),
        loginCount: Number(dev.loginCount) || 0,
        openCount: Number(dev.openCount) || 0,
      })),
      deviceDeniedCount: Number(s.driverAppDeviceDeniedCount) || 0,
      deviceDeniedLastAt: toTs(s.driverAppDeviceDeniedLastAt),
      pairingExpiresAt: (() => {
        const exp = toTs((s.driverAppPairing as { expiresAt?: unknown } | undefined)?.expiresAt);
        return exp && exp > Date.now() ? exp : null;
      })(),
    };
  });

  return {
    appUrl: DRIVER_APP_URL,
    onlyTestTrips: DRIVER_APP_ONLY_TEST_TRIPS,
    attendanceConnected,
    drivers,
    generatedAt: Date.now(),
  };
}

/**
 * Sofőr app hozzáférés ki/bekapcsolása egy sofőrnek. A Sofőr app minden belépésnél és
 * minden kérésnél ellenőrzi (pannontransfersoforok: lib/driver-app-access.ts), így a
 * kikapcsolás a már bejelentkezett sofőrt is azonnal kizárja. A Jelenléti ívet nem érinti.
 */
export async function setDriverAppAccess(
  driverId: string,
  enabled: boolean,
  actorEmail: string
): Promise<{ name: string; email: string } | null> {
  const { ObjectId } = await import("mongodb");
  if (!ObjectId.isValid(driverId)) return null;
  const db = await getMongoDb();
  const now = Date.now();
  const res = await db.collection("staff_users").findOneAndUpdate(
    { _id: new ObjectId(driverId), role: "driver" },
    {
      $set: {
        driverAppDisabled: !enabled,
        driverAppAccessChangedAt: now,
        driverAppAccessChangedBy: actorEmail,
        updatedAt: now,
      },
    },
    { returnDocument: "after", projection: { name: 1, email: 1 } }
  );
  if (!res) return null;
  return { name: String(res.name || ""), email: String(res.email || "") };
}

/* ------------------------------------------------------------------ */
/*  Készülékhez kötés                                                  */
/* ------------------------------------------------------------------ */

export const PAIRING_CODE_TTL_MS = 15 * 60 * 1000;

type DriverRef = { name: string; email: string };

async function driverCollection() {
  const { ObjectId } = await import("mongodb");
  const db = await getMongoDb();
  return { ObjectId, col: db.collection("staff_users") };
}

/**
 * Egyszer használatos, 15 percig érvényes párosító kód egy sofőr fiókjához. A kódot a
 * készüléken a Sofőr app /eszkoz oldalán kell beírni; a párosítás bekapcsolja a készülékzárat.
 * Az adatbázisban csak a kód lenyomata tárolódik, a kód itt adódik vissza egyetlen alkalommal.
 */
export async function createDevicePairingCode(
  driverId: string,
  actorEmail: string
): Promise<(DriverRef & { code: string; expiresAt: number }) | null> {
  const { ObjectId, col } = await driverCollection();
  if (!ObjectId.isValid(driverId)) return null;
  const { createHash, randomInt } = await import("crypto");
  const code = String(randomInt(0, 100_000_000)).padStart(8, "0");
  const now = Date.now();
  const expiresAt = now + PAIRING_CODE_TTL_MS;
  const res = await col.findOneAndUpdate(
    { _id: new ObjectId(driverId), role: "driver" },
    {
      $set: {
        driverAppPairing: {
          codeHash: createHash("sha256").update(code).digest("hex"),
          expiresAt,
          createdAt: now,
          createdBy: actorEmail,
        },
        updatedAt: now,
      },
    },
    { returnDocument: "after", projection: { name: 1, email: 1 } }
  );
  if (!res) return null;
  return { name: String(res.name || ""), email: String(res.email || ""), code, expiresAt };
}

/** Készülékzár ki/bekapcsolása. Bekapcsolni csak akkor lehet, ha van párosított készülék. */
export async function setDriverDeviceLock(
  driverId: string,
  enabled: boolean,
  actorEmail: string
): Promise<DriverRef | "no-device" | null> {
  const { ObjectId, col } = await driverCollection();
  if (!ObjectId.isValid(driverId)) return null;
  const now = Date.now();
  const filter: Record<string, unknown> = { _id: new ObjectId(driverId), role: "driver" };
  if (enabled) filter["driverAppDevices.0"] = { $exists: true };
  const res = await col.findOneAndUpdate(
    filter,
    { $set: { driverAppDeviceLock: enabled, driverAppDeviceLockChangedAt: now, driverAppDeviceLockChangedBy: actorEmail, updatedAt: now } },
    { returnDocument: "after", projection: { name: 1, email: 1 } }
  );
  if (!res) {
    if (enabled && (await col.countDocuments({ _id: new ObjectId(driverId), role: "driver" })) > 0) return "no-device";
    return null;
  }
  return { name: String(res.name || ""), email: String(res.email || "") };
}

/** Párosított készülék eltávolítása (a zár bekapcsolva marad: az a készülék többé nem léphet be). */
export async function removeDriverDevice(driverId: string, deviceId: string): Promise<DriverRef | null> {
  const { ObjectId, col } = await driverCollection();
  if (!ObjectId.isValid(driverId) || !deviceId) return null;
  const res = await col.findOneAndUpdate(
    { _id: new ObjectId(driverId), role: "driver", "driverAppDevices.id": deviceId },
    { $pull: { driverAppDevices: { id: deviceId } }, $set: { updatedAt: Date.now() } } as Record<string, unknown>,
    { returnDocument: "after", projection: { name: 1, email: 1 } }
  );
  if (!res) return null;
  return { name: String(res.name || ""), email: String(res.email || "") };
}

/**
 * Admin művelet beírása a Sofőr app tevékenységnaplójába (driver_app_logs), hogy a sofőr
 * naplójában időrendben látszódjon az is, amit az admin állított rajta.
 */
export async function logDriverAppAdminEvent(entry: {
  driverId: string;
  driver: { name: string; email: string };
  category: "device" | "auth";
  action: string;
  label: string;
  actorEmail: string;
  detail?: string;
}): Promise<void> {
  try {
    const db = await getMongoDb();
    const now = Date.now();
    await db.collection("driver_app_logs").insertOne({
      driverId: entry.driverId,
      driverEmail: entry.driver.email.trim().toLowerCase(),
      driverName: entry.driver.name,
      category: entry.category,
      action: entry.action,
      label: entry.label,
      detail: [entry.detail, `Admin: ${entry.actorEmail}`].filter(Boolean).join(" · "),
      source: "admin",
      at: now,
      receivedAt: now,
      userAgent: "",
      ip: "",
      deviceKeyId: "",
    });
  } catch (err) {
    console.error("[driver-app] admin naplózás hiba", err);
  }
}
