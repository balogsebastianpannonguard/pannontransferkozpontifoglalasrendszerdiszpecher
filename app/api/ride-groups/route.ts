import { NextRequest, NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { getCurrentSession } from "@/lib/auth";
import { getBookingsCollection } from "@/lib/bookings";
import { createRideGroup, listRideGroups, RideGroupError } from "@/lib/ride-groups";

export const dynamic = "force-dynamic";

function isStaff(role?: string) {
  return role === "dispatcher" || role === "admin";
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Közös fuvarok listája (a tagok rövid adataival), szűrhető állapotra, dátumra, sofőrre és autóra. */
export async function GET(request: NextRequest) {
  const user = await getCurrentSession();
  if (!user || !isStaff(user.role)) {
    return NextResponse.json({ error: "Nincs jogosultságod" }, { status: 401 });
  }
  try {
    const sp = request.nextUrl.searchParams;
    const statusParam = sp.get("status");
    const status = statusParam === "dissolved" || statusParam === "all" ? statusParam : "active";
    const fromDate = sp.get("fromDate") || "";
    const toDate = sp.get("toDate") || "";
    const groups = await listRideGroups({
      status,
      fromDate: DATE_RE.test(fromDate) ? fromDate : undefined,
      toDate: DATE_RE.test(toDate) ? toDate : undefined,
      driverId: sp.get("driverId") || undefined,
      vehicleId: sp.get("vehicleId") || undefined,
    });

    const ids = Array.from(
      new Set(groups.flatMap((g) => g.members.map((m) => m.bookingId)).filter((id) => ObjectId.isValid(id)))
    );
    const col = await getBookingsCollection();
    const docs = ids.length
      ? await col
          .find({ _id: { $in: ids.map((id) => new ObjectId(id)) } } as unknown as Parameters<typeof col.find>[0], {
            projection: {
              bookingCode: 1,
              travelerName: 1,
              companyName: 1,
              pickupDate: 1,
              pickupTime: 1,
              fromAddress: 1,
              toAddress: 1,
              travelers: 1,
              luggage: 1,
              status: 1,
              price: 1,
              priceCurrency: 1,
              assignedDriverId: 1,
              assignedVehicleId: 1,
              portal: 1,
              category: 1,
            },
          })
          .toArray()
      : [];
    const bookings: Record<string, unknown> = {};
    for (const d of docs) bookings[d._id.toString()] = { ...d, _id: d._id.toString() };

    return NextResponse.json({ groups, bookings });
  } catch (err) {
    console.error("[ride-groups GET error]", err);
    return NextResponse.json({ error: "Szerver hiba" }, { status: 500 });
  }
}

/** Új közös fuvar a kijelölt foglalásokból. */
export async function POST(request: NextRequest) {
  const user = await getCurrentSession();
  if (!user || !isStaff(user.role)) {
    return NextResponse.json({ error: "Nincs jogosultságod" }, { status: 401 });
  }
  try {
    const body = (await request.json().catch(() => ({}))) as { kind?: string; bookingIds?: unknown; note?: string };
    // Ha a kijelöltek közül valamelyik már közös fuvarban van, a többi abba kerül (joined: true), nem készül új csoport.
    const { group, joined } = await createRideGroup(
      { kind: body.kind === "chain" ? "chain" : "shared", bookingIds: body.bookingIds, note: body.note },
      { email: user.email, name: user.name, role: user.role }
    );
    return NextResponse.json({ group, joined }, { status: joined ? 200 : 201 });
  } catch (err) {
    if (err instanceof RideGroupError) {
      return NextResponse.json({ error: err.message, ...(err.extra || {}) }, { status: err.status });
    }
    console.error("[ride-groups POST error]", err);
    return NextResponse.json({ error: "Szerver hiba" }, { status: 500 });
  }
}
