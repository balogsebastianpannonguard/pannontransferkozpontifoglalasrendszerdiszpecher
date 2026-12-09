import { getMongoDb } from "./mongodb";
import { ATTENDANCE_SOURCE, getAttendanceDb } from "./attendance-sync";

/**
 * Sofőr applikáció (pannontransfersoforok) áttekintés – csak adminoknak.
 *
 * A Sofőr appban jelenleg a Jelenléti ívből szinkronizált sofőrökkel dolgozunk, és ott
 * átmenetileg CSAK a teszt foglalások (isTest) látszanak (pannontransfersoforok:
 * lib/trip-visibility.ts). Ez a modul csak olvas.
 */

export const DRIVER_APP_URL = "https://pannontransfersoforok.vercel.app";
/** A Sofőr app jelenlegi beállítása – a pannontransfersoforok/lib/trip-visibility.ts tükre. */
export const DRIVER_APP_ONLY_TEST_TRIPS = true;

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
