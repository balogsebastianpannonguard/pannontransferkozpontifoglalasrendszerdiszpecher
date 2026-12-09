import BookingDetailClient from "./BookingDetailClient";
import { getBookingById, markBookingViewed, type Booking } from "@/lib/bookings";
import { getDrivers, type Driver } from "@/lib/drivers";
import { listVehicles, type Vehicle } from "@/lib/vehicles";
import { listAuditLogsForTarget, type AuditLog } from "@/lib/audit-logs";
import { requireAuthSession, getDispatcherProfile, isVerifiedAdmin, type DispatcherUser } from "@/lib/auth";
import {
  MapPinX,
  Home,
  ChevronRight,
} from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { billingBasisOf, getRideGroupView, listRideGroups } from "@/lib/ride-groups";
import type { RideGroupPanelData, SameDayGroupOption } from "./RideGroupPanel";
import { getBookingsCollection } from "@/lib/bookings";
import { ObjectId } from "mongodb";

/** Az "Összeültetés" panel adatai: a foglalás közös fuvara, vagy ha nincs, az aznapi aktív közös fuvarok. */
async function loadRideGroupPanel(booking: Booking): Promise<{ group: RideGroupPanelData | null; sameDay: SameDayGroupOption[] }> {
  try {
    if (booking.rideGroupId) {
      const view = await getRideGroupView(booking.rideGroupId);
      if (view && view.group.status === "active") {
        return {
          group: {
            id: String(view.group._id),
            groupCode: view.group.groupCode,
            kind: view.group.kind,
            driverName: view.group.driverName,
            vehicleName: view.group.vehicleName,
            driverNotifiedAt: view.group.driverNotifiedAt,
            warningCount: view.warnings.filter((w) => w.level === "warning").length,
            sharedPrice: view.group.sharedPrice?.enabled
              ? {
                  total: view.group.sharedPrice.total,
                  currency: view.group.sharedPrice.currency,
                  mode: view.group.sharedPrice.mode,
                  share: view.group.sharedPrice.shares.find((s) => s.bookingId === String(booking._id))?.amount ?? null,
                  outOfSync: !!(view.sharedPriceState?.membersChanged || view.sharedPriceState?.pricesChanged),
                  perPerson: billingBasisOf(booking) === "per_person",
                }
              : null,
            members: view.group.members.map((m, i) => {
              const b = view.bookings[i];
              return b
                ? {
                    bookingId: m.bookingId,
                    bookingCode: m.bookingCode,
                    travelerName: b.travelerName,
                    companyName: b.companyName,
                    pickupTime: b.pickupTime,
                    travelers: b.travelers,
                    status: b.status,
                  }
                : { bookingId: m.bookingId, bookingCode: m.bookingCode, missing: true };
            }),
          },
          sameDay: [],
        };
      }
    }
    if (!booking.pickupDate) return { group: null, sameDay: [] };
    const groups = await listRideGroups({ status: "active", fromDate: booking.pickupDate, toDate: booking.pickupDate, limit: 20 });
    if (groups.length === 0) return { group: null, sameDay: [] };
    const ids = groups.flatMap((g) => g.members.map((m) => m.bookingId)).filter((id) => ObjectId.isValid(id));
    const col = await getBookingsCollection();
    const docs = await col
      .find({ _id: { $in: ids.map((id) => new ObjectId(id)) } } as unknown as Parameters<typeof col.find>[0], {
        projection: { travelerName: 1, pickupTime: 1 },
      })
      .toArray();
    const byId = new Map(docs.map((d) => [d._id.toString(), d]));
    return {
      group: null,
      sameDay: groups.map((g) => {
        const members = g.members.map((m) => byId.get(m.bookingId)).filter(Boolean);
        const times = members.map((d) => d!.pickupTime).filter(Boolean).sort();
        return {
          id: String(g._id),
          groupCode: g.groupCode,
          kind: g.kind,
          size: g.members.length,
          firstTime: times[0],
          names: members.map((d) => d!.travelerName).join(", "),
        };
      }),
    };
  } catch (err) {
    console.error("[booking detail] ride group panel load failed", err);
    return { group: null, sameDay: [] };
  }
}

export const dynamic = "force-dynamic";

function withCurrentViewer(booking: Booking, user: DispatcherUser): Booking {
  const now = Date.now();
  const otherViewers = (booking.viewedBy || []).filter((v) => v.email !== user.email);
  return {
    ...booking,
    viewedBy: [...otherViewers, { email: user.email, name: user.name, viewedAt: now }],
    notificationsSeenAt: now,
  };
}

export default async function BookingDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await requireAuthSession();
  if (!session) redirect("/login");
  const user: DispatcherUser = await getDispatcherProfile(session);
  const userEmail = user.email;

  const { id } = await params;

  const [booking, drivers, vehicles, auditLogs, isAdmin] = await Promise.all([
    getBookingById(id),
    getDrivers(),
    listVehicles(),
    listAuditLogsForTarget("booking", id, 20),
    isVerifiedAdmin(user),
  ]);

  // Teszt foglalást csak admin nyithat meg; másnak "nem található".
  if (!booking || (booking.isTest && !isAdmin)) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-slate-50 via-blue-50/30 to-indigo-50/40 flex items-center justify-center px-4">
        <div className="fixed inset-0 pointer-events-none overflow-hidden">
          <div className="absolute -top-40 -left-32 w-[32rem] h-[32rem] rounded-full bg-gradient-to-br from-blue-400/30 to-indigo-500/30 blur-3xl opacity-60" />
          <div className="absolute -bottom-40 -right-20 w-[36rem] h-[36rem] rounded-full bg-gradient-to-tr from-violet-400/20 via-fuchsia-400/10 to-rose-400/20 blur-3xl opacity-70" />
        </div>
        <div className="relative z-10 max-w-lg w-full rounded-3xl bg-white shadow-xl shadow-slate-900/[0.04] border border-slate-200/80 p-10 text-center">
          <div className="w-20 h-20 rounded-3xl bg-gradient-to-br from-rose-50 to-red-50 border border-rose-200 flex items-center justify-center mx-auto mb-6 shadow-inner">
            <MapPinX className="w-10 h-10 text-rose-500" strokeWidth={1.6} />
          </div>
          <div className="text-[10px] font-black tracking-[0.22em] uppercase text-slate-400 mb-1">
            404 · Nem található
          </div>
          <h1 className="font-serif text-[32px] font-bold tracking-tight text-slate-900 mb-3">
            A foglalás nem létezik
          </h1>
          <p className="text-sm text-slate-500 mb-8 leading-relaxed">
            Az Ön által keresett foglalás törölve lett, vagy sohasem létezett.
            Kérjük, térjen vissza a foglalások listájához.
          </p>
          <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
            <Link
              href="/"
              className="inline-flex items-center gap-2 px-5 py-3 rounded-2xl bg-gradient-to-r from-slate-900 to-slate-800 text-white text-xs font-black tracking-widest uppercase shadow-lg shadow-slate-900/25 hover:-translate-y-0.5 hover:shadow-xl transition-all"
            >
              <Home className="w-4 h-4" />
              Irányítópult
            </Link>
            <Link
              href="/bookings"
              className="inline-flex items-center gap-2 px-5 py-3 rounded-2xl bg-white border border-slate-200 text-slate-700 text-xs font-black tracking-widest uppercase shadow-sm hover:bg-slate-50 hover:shadow-md transition-all"
            >
              <ChevronRight className="w-4 h-4" />
              Foglalások listája
            </Link>
          </div>
        </div>
      </div>
    );
  }

  // A megtekintést a válasz elküldése után rögzítjük (nem lassítja a megnyitást), a kijelzéshez
  // pedig azonnal a saját megtekintésünkkel együtt számolt listát adjuk át.
  after(() => markBookingViewed(id, { email: user.email, name: user.name }).catch(() => {}));
  const viewedBooking = withCurrentViewer(booking, user);
  const rideGroupPanel = await loadRideGroupPanel(booking);

  return (
    <BookingDetailClient
      booking={viewedBooking}
      drivers={drivers as Driver[]}
      vehicles={vehicles as Vehicle[]}
      auditLogs={auditLogs as AuditLog[]}
      userEmail={userEmail}
      userName={user.name || ""}
      isAdmin={isAdmin}
      rideGroup={rideGroupPanel.group}
      sameDayRideGroups={rideGroupPanel.sameDay}
    />
  );
}
