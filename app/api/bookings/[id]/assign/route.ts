import { NextRequest, NextResponse } from "next/server";
import { getCurrentSession } from "@/lib/auth";
import {
  getBookingById,
  assignBooking,
  markBookingTouchedByDispatcher,
  getBookingsCollection,
} from "@/lib/bookings";
import { releaseBookingAssignment } from "@/lib/booking-release";
import { createAuditLog } from "@/lib/audit-logs";
import { getDriversCollection } from "@/lib/drivers";
import { getVehicleCollection } from "@/lib/vehicles";
import { ObjectId } from "mongodb";
import { startsWithin, tripsOverlap } from "@/lib/assignment-conflicts";
import { findDriverScheduleConflicts, logScheduleOverrides, type DriverScheduleConflict } from "@/lib/driver-schedule";

export const dynamic = "force-dynamic";

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentSession();
  if (!user) {
    return NextResponse.json({ error: "Nincs jogosultságod" }, { status: 401 });
  }

  try {
    const { id } = await params;
    const existing = await getBookingById(id);
    if (!existing) {
      return NextResponse.json({ error: "Foglalás nem található" }, { status: 404 });
    }

    const body = (await request.json().catch(() => ({}))) as {
      driverId: string;
      driverName: string;
      vehicleId: string;
      vehicleName: string;
      forceOverride?: boolean;
      overrideAcceptedBy?: string;
      /** Felülbírálás indoka (opcionális, a naplóba kerül) */
      overrideNote?: string;
    };
    const overrideNote = typeof body.overrideNote === "string" ? body.overrideNote.trim().slice(0, 500) : "";
    let scheduleConflicts: DriverScheduleConflict[] = [];

    const shouldRelease =
      !body.driverId &&
      !body.driverName &&
      !body.vehicleId &&
      !body.vehicleName;

    if (!shouldRelease && (!body.driverId || !body.driverName || !body.vehicleId || !body.vehicleName)) {
      return NextResponse.json(
        { error: "Hiányzó mezők: driverId, driverName, vehicleId, vehicleName" },
        { status: 400 }
      );
    }

    if (!shouldRelease) {
      const forceOverride = body.forceOverride === true;
      const bookings = await getBookingsCollection();
      const otherAssignments = await bookings.find({
        _id: { $ne: new ObjectId(id) },
        status: { $nin: ["completed", "cancelled"] },
        $or: [
          { assignedDriverId: body.driverId },
          { assignedVehicleId: body.vehicleId },
        ],
      } as any).limit(500).toArray();
      // Csak az időben átfedő út számít ütközésnek – egy sofőrnek/autónak lehet több (más időpontú) útja is.
      // Az azonos közös fuvarba (összeültetés) tartozó utak szándékosan átfedhetnek, ezek nem ütközések.
      const conflicts = otherAssignments.filter(
        (other: any) =>
          !(existing.rideGroupId && other.rideGroupId === existing.rideGroupId) && tripsOverlap(existing, other)
      );

      // Beosztás naptár: szabadnap, szabadság vagy időben átfedő különjárat
      try {
        scheduleConflicts = await findDriverScheduleConflicts([existing], [body.driverId]);
      } catch (err) {
        console.error("[booking assign] schedule check failed", err);
      }

      if ((conflicts.length > 0 || scheduleConflicts.length > 0) && !forceOverride) {
        const messages: string[] = scheduleConflicts.map((c) => c.message);
        if (conflicts.length > 0) {
          const c: any = conflicts[0];
          const who =
            c.assignedDriverId === body.driverId && c.assignedVehicleId === body.vehicleId
              ? "A sofőr és a jármű"
              : c.assignedDriverId === body.driverId
                ? "A sofőr"
                : "A jármű";
          messages.push(`${who} ebben az időben már egy másik útra van kiosztva (#${c.bookingCode}, ${c.pickupDate} ${c.pickupTime || ""}).`);
        }
        return NextResponse.json(
          {
            error: `${messages.join(" ")} Manuális felülbírálással folytathatod.`,
            scheduleConflicts,
          },
          { status: 409 }
        );
      }

      const driverCollection = await getDriversCollection();
      const vehicleCollection = await getVehicleCollection();
      if (!ObjectId.isValid(body.driverId) || !ObjectId.isValid(body.vehicleId)) {
        return NextResponse.json({ error: "Érvénytelen sofőr- vagy járműazonosító." }, { status: 400 });
      }
      const driver = await driverCollection.findOne({ _id: new ObjectId(body.driverId), role: "driver" } as any);
      const vehicle = await vehicleCollection.findOne({ _id: new ObjectId(body.vehicleId) } as any);

      if (!driver) {
        return NextResponse.json({ error: "A kiválasztott sofőr nem található." }, { status: 404 });
      }
      if (!vehicle) {
        return NextResponse.json({ error: "A kiválasztott jármű nem található." }, { status: 404 });
      }
      // Az "úton van" állapot csak a közeli (6 órán belül induló) útnál akadály.
      const startsSoon = startsWithin(existing, 6 * 60 * 60 * 1000);
      if (driver.driverStatus === "on_route" && startsSoon && !forceOverride) {
        return NextResponse.json(
          { error: "A sofőr jelenleg úton van. Manuális felülbírálással folytathatod." },
          { status: 409 }
        );
      }
      if (
        ((vehicle.status === "on_route" && startsSoon) || vehicle.condition === "not_working") &&
        !forceOverride
      ) {
        return NextResponse.json(
          { error: "A jármű úton van vagy szervizelt/nem használható. Manuális felülbírálással folytathatod." },
          { status: 409 }
        );
      }
    }

    if (shouldRelease) {
      // A visszavonás is diszpécseri beavatkozás, ezért "Módosított" (sárga) lesz, nem "Beérkezett".
      const updated = await releaseBookingAssignment(id, user.email, "Hozzárendelés visszavonva a diszpécser által");

      await createAuditLog({
        timestamp: Date.now(),
        action: "booking.assigned",
        actor: user.email,
        targetType: "booking",
        targetId: id,
        details: "Hozzárendelés visszavonva; erőforrások szabadok lettek.",
      });

      return NextResponse.json({
        booking: updated,
        released: true,
      });
    }

    const assigned = await assignBooking(
      id,
      {
        driverId: body.driverId,
        driverName: body.driverName,
        vehicleId: body.vehicleId,
        vehicleName: body.vehicleName,
      },
      user.email
    );

    if (!assigned) {
      return NextResponse.json(
        { error: "Hozzárendelés sikertelen" },
        { status: 400 }
      );
    }

    await createAuditLog({
      timestamp: Date.now(),
      action: "booking.assigned",
      actor: user.email,
      targetType: "booking",
      targetId: id,
      // Felülbírálásnál a bejelentkezett diszpécser neve kerül a naplóba (a munkamenetből, nem a kérésből).
      details: `${body.driverName} - ${body.vehicleName}${
        body.forceOverride ? ` (manuális felülbírálással – vállalta: ${user.name || user.email})` : ""
      }${body.forceOverride && scheduleConflicts.length ? ` – beosztás szerint: ${scheduleConflicts.map((c) => c.message).join(" ")}` : ""}${
        body.forceOverride && overrideNote ? ` – indok: ${overrideNote}` : ""
      }`,
    });

    if (body.forceOverride && scheduleConflicts.length) {
      await logScheduleOverrides(
        scheduleConflicts,
        { email: user.email, name: user.name },
        `#${existing.bookingCode || id} (${[existing.pickupDate, existing.pickupTime].filter(Boolean).join(" ")})`,
        overrideNote || undefined
      ).catch(() => {});
    }

    const touched = await markBookingTouchedByDispatcher(id);

    return NextResponse.json({
      booking: touched ?? assigned,
    });
  } catch (err) {
    console.error("[booking assign error]", err);
    return NextResponse.json({ error: "Szerver hiba" }, { status: 500 });
  }
}
