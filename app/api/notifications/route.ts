import { NextResponse, after } from "next/server";
import { triggerAddressReminderRun } from "@/lib/address-request";
import { getCurrentSession, isAlwaysLoggedIn } from "@/lib/auth";
import { getBookingsCollection } from "@/lib/bookings";
import { getMongoDb } from "@/lib/mongodb";
import crypto from "crypto";

export const dynamic = "force-dynamic";

function generateRandomToken(length: number = 64): string {
  return crypto.randomBytes(Math.ceil(length / 2)).toString("hex").slice(0, length);
}

const dispatcherCache = globalThis as unknown as { __dispatcherEmails?: { at: number; value: string[] } };

async function getDispatcherEmails(): Promise<string[]> {
  const cached = dispatcherCache.__dispatcherEmails;
  if (cached && Date.now() - cached.at < 60_000) return cached.value;
  const value = await loadDispatcherEmails();
  dispatcherCache.__dispatcherEmails = { at: Date.now(), value };
  return value;
}

async function loadDispatcherEmails(): Promise<string[]> {
  try {
    const db = await getMongoDb();
    const staffUsers = await db
      .collection("staff_users")
      .find({
        role: { $in: ["dispatcher", "admin"] },
        status: "active",
      })
      .project({ email: 1, _id: 0 })
      .toArray();
    const dbEmails = staffUsers
      .map((u: any) => u.email)
      .filter((e: any) => typeof e === "string" && e.includes("@"));

    // Ha a DB-ben van aktív dispatcher, csak azokat küldjük — nem kell env fallback
    if (dbEmails.length > 0) {
      return Array.from(new Set(dbEmails));
    }

    // Ha nincs senki a DB-ben, fallback az env változóra
    const raw = process.env.DISPATCHER_EMAILS || process.env.DISPATCHER_EMAIL || "";
    const envEmails = raw
      ? raw.split(/[,;]/).map((e) => e.trim()).filter(Boolean)
      : [];

    return envEmails.length > 0
      ? envEmails
      : ["balogh.sebastian@pannonguard.hu"];
  } catch (err) {
    console.error("[notifications] getDispatcherEmails error", err);
    const fallback = process.env.DISPATCHER_EMAIL || "balogh.sebastian@pannonguard.hu";
    return [fallback];
  }
}


// A partnerportál a lemondást "status-change" bejegyzésként, sima szöveggel naplózza
// (pl. "Felhasználó törölte a foglalást").
function isCancellationText(details: unknown): boolean {
  const text = typeof details === "string"
    ? details
    : details && typeof details === "object" && typeof (details as { message?: unknown }).message === "string"
      ? String((details as { message: string }).message)
      : "";
  return /töröl|lemond|cancel/i.test(text);
}

export async function GET(request: Request) {
  const user = await getCurrentSession();
  if (!user) {
    return NextResponse.json({ error: "Nincs jogosultságod" }, { status: 401 });
  }

  // Az esedékes címbekérő emlékeztetők kiküldése a válasz után (nem lassítja a lekérdezést; percenként legfeljebb egyszer).
  after(() => triggerAddressReminderRun());

  try {
    const col = await getBookingsCollection();
    const { searchParams } = new URL(request.url);
    const sinceParam = Number(searchParams.get("since"));
    const since = Number.isFinite(sinceParam) && sinceParam > 0
      ? sinceParam
      : Date.now() - 60_000;
    const includeHistory = searchParams.get("history") === "1";

    const [pendingBookingCount, recentDocs] = await Promise.all([
      col.countDocuments({ status: "pending", isTest: { $ne: true } }),
      col.find({ isTest: { $ne: true } }, { projection: { auditTrail: 0 } }).sort({ createdAt: -1 }).limit(5).toArray(),
    ]);

    const recentBookings = recentDocs.map((doc: any) => ({
      _id: doc._id.toString(),
      bookingCode: doc.bookingCode,
      portal: doc.portal,
      travelerName: doc.travelerName,
      companyName: doc.companyName,
      travelerEmail: doc.travelerEmail,
      userEmail: doc.userEmail,
      pickupDate: doc.pickupDate,
      pickupTime: doc.pickupTime,
      status: doc.status,
      category: doc.category,
      createdAt: doc.createdAt || Date.now(),
    }));

    const eventDocsPromise = col
      .find(includeHistory
        ? { auditTrail: { $exists: true, $ne: [] }, isTest: { $ne: true } }
        : {
            isTest: { $ne: true },
            updatedAt: { $gt: since },
            auditTrail: {
              $elemMatch: { timestamp: { $gt: since } },
            },
          } as any)
      .sort({ updatedAt: -1 })
      .limit(includeHistory ? 120 : 50)
      .toArray();

    const [eventDocs, dispatchers] = await Promise.all([eventDocsPromise, getDispatcherEmails()]);
    const dispatcherActors = new Set(
      dispatchers.map((email) => email.toLowerCase())
    );
    const currentDispatcherEmail = String(user.email || "").toLowerCase();
    if (currentDispatcherEmail) dispatcherActors.add(currentDispatcherEmail);

    const notifications = eventDocs
      .flatMap((doc: any) =>
        (Array.isArray(doc.auditTrail) ? doc.auditTrail : [])
          .filter((entry: any) => {
            if (!includeHistory && (typeof entry.timestamp !== "number" || entry.timestamp <= since)) {
              return false;
            }
            return true;
          })
          .filter((entry: any) => {
            // Ha bármelyik diszpécser már megnyitotta a foglalást az esemény óta,
            // az eltűnik az értesítések közül mindenkinél - nem csak a megtekintőnél.
            const seenAt = typeof doc.notificationsSeenAt === "number" ? doc.notificationsSeenAt : 0;
            return typeof entry.timestamp !== "number" || entry.timestamp > seenAt;
          })
          .filter((entry: any) => {
            const actor = String(entry.actor || "").toLowerCase();
            const isDispatcherAction =
              dispatcherActors.has(actor) ||
              actor === String((user as any).name || "").toLowerCase();
            return !isDispatcherAction;
          })
          .map((entry: any) => {
            let details: { message?: string; changes?: Array<{ field: string; oldValue: unknown; newValue: unknown }> } = {};
            try {
              details = typeof entry.details === "string" ? JSON.parse(entry.details) : entry.details || {};
            } catch {
              details = { message: entry.details };
            }

            const action = String(entry.action || "modified");
            const eventMeta = action === "created"
              ? {
                  type: "new_booking",
                  title: "Új foglalás érkezett",
                  message: details.message || "Új foglalás érkezett a rendszerbe.",
                }
              : action === "partner_modified"
                ? {
                    type: "booking_modified",
                    title: "A partner módosította a foglalást",
                    message: details.message || "A partner módosította a foglalás adatait.",
                  }
                : action === "address_provided"
                  ? {
                      type: "address_provided",
                      title: "Az utas megadta a pontos címet",
                      message: details.message || "Az utas megadta a pontos címet.",
                    }
                : action === "address_unanswered"
                  ? {
                      type: "address_unanswered",
                      title: "Nem jött válasz a címbekérésre – hívd fel az utast",
                      message: details.message || "Az utas nem adta meg a pontos címet.",
                    }
                : action === "address_request_resolved"
                  ? {
                      type: "address_provided",
                      title: "A pontos cím megérkezett",
                      message: details.message || "A címbekérés lezárult.",
                    }
                : action === "driver_acknowledged"
                  ? {
                      type: "driver_acknowledged",
                      title: "A sofőr látta a fuvart",
                      message: typeof details === "string"
                        ? details
                        : details.message || `${entry.actor || "A sofőr"} visszaigazolta, hogy látta az utat.`,
                    }
                  : action === "status-change" && isCancellationText(details)
                    ? {
                        type: "booking_cancelled",
                        title: "A partner lemondta a foglalást",
                        message: typeof details === "string"
                          ? details
                          : details.message || "A foglalást a partner lemondta.",
                      }
                  : {
                      type: "booking_event",
                      title: "Foglalási esemény",
                      message: typeof details === "string"
                        ? details
                        : details.message || `Esemény: ${action}`,
                    };

            return {
              id: `${doc._id.toString()}-${entry.timestamp}-${action}`,
              bookingId: doc._id.toString(),
              bookingCode: doc.bookingCode,
              travelerName: doc.travelerName,
              companyName: doc.companyName,
              pickupDate: doc.pickupDate,
              pickupTime: doc.pickupTime,
              fromAddress: doc.fromAddress,
              toAddress: doc.toAddress,
              actor: entry.actor,
              rideGroupId: doc.rideGroupId || undefined,
              rideGroupCode: doc.rideGroupCode || undefined,
              timestamp: entry.timestamp,
              updatedAt: entry.timestamp,
              action,
              type: eventMeta.type,
              title: eventMeta.title,
              message: eventMeta.message,
              changes: details.changes || [],
            };
          })
      )
      .sort((a, b) => b.timestamp - a.timestamp)
      .slice(0, includeHistory ? 200 : 100);

    const partnerModifications = notifications.filter(
      (notification) => notification.type === "booking_modified"
    );

    const pollToken = generateRandomToken(64);

    return NextResponse.json({
      pendingBookingCount,
      pendingCount: pendingBookingCount,
      dispatchers,
      pollToken,
      recentBookings,
      partnerModifications,
      notifications,
      // Csak András fiókjánál: egyetlen rövid csippanás, ismétlés nélkül.
      singleBeep: isAlwaysLoggedIn(user.email),
    });
  } catch (err) {
    console.error("[notifications GET error]", err);
    return NextResponse.json({ error: "Szerver hiba" }, { status: 500 });
  }
}
