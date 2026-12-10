import { NextRequest, NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { getCurrentSession } from "@/lib/auth";
import { getMongoDb } from "@/lib/mongodb";

export const dynamic = "force-dynamic";

/** A foglaláshoz kiosztott sofőr telefonszáma és az autó rendszáma – a végleges visszaigazolás előtöltéséhez. */
export async function GET(request: NextRequest) {
  const user = await getCurrentSession();
  if (!user) return NextResponse.json({ error: "Nincs jogosultságod" }, { status: 401 });
  const id = new URL(request.url).searchParams.get("id") || "";
  if (!ObjectId.isValid(id)) return NextResponse.json({ driverPhone: "", licensePlate: "" });
  try {
    const db = await getMongoDb();
    const booking = await db
      .collection("bookings")
      .findOne({ _id: new ObjectId(id) }, { projection: { assignedDriverId: 1, assignedVehicleId: 1, assignedVehicleName: 1 } });
    const driverId = booking?.assignedDriverId;
    const vehicleId = booking?.assignedVehicleId;
    const [driver, vehicle] = await Promise.all([
      typeof driverId === "string" && ObjectId.isValid(driverId)
        ? db.collection("staff_users").findOne({ _id: new ObjectId(driverId) }, { projection: { phone: 1 } })
        : null,
      typeof vehicleId === "string" && ObjectId.isValid(vehicleId)
        ? db.collection("vehicles").findOne({ _id: new ObjectId(vehicleId) }, { projection: { plates: 1, name: 1 } })
        : null,
    ]);
    return NextResponse.json({
      driverPhone: String(driver?.phone || ""),
      licensePlate: String(vehicle?.plates || vehicle?.name || booking?.assignedVehicleName || ""),
    });
  } catch (err) {
    console.error("[web-bookings driver error]", err);
    return NextResponse.json({ driverPhone: "", licensePlate: "" });
  }
}
