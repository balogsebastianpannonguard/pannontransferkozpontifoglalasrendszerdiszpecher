import { ObjectId } from "mongodb";
import { assignBooking, getBookingById, getBookingsCollection, updateBookingStatus, type Booking } from "./bookings";
import { updateDriver } from "./drivers";
import { updateVehicle } from "./vehicles";

type BookingFilter = Parameters<Awaited<ReturnType<typeof getBookingsCollection>>["countDocuments"]>[0];

/**
 * Egy foglalás sofőr/jármű hozzárendelésének visszavonása (az egyedi kiosztás és az összeültetés is ezt használja).
 * Ha a sofőrnek/autónak nem marad folyamatban lévő útja, újra szabad lesz. A foglalás "Módosított" (sárga) lesz,
 * mert a visszavonás is diszpécseri beavatkozás.
 */
export async function releaseBookingAssignment(
  id: string,
  actor: string,
  details: string,
  options: { keepClosedStatus?: boolean } = {}
): Promise<Booking | null> {
  const existing = await getBookingById(id);
  if (!existing) return null;
  const previousDriverId = existing.assignedDriverId;
  const previousVehicleId = existing.assignedVehicleId;

  const assigned = await assignBooking(id, { driverId: "", driverName: "", vehicleId: "", vehicleName: "" }, actor);

  const bookings = await getBookingsCollection();
  if (previousVehicleId && ObjectId.isValid(previousVehicleId)) {
    const remainingVehicleTrips = await bookings.countDocuments({
      assignedVehicleId: previousVehicleId,
      status: "in-progress",
      _id: { $ne: new ObjectId(id) },
    } as unknown as BookingFilter);
    if (remainingVehicleTrips === 0) await updateVehicle(previousVehicleId, { status: "parked" });
  }
  if (previousDriverId && ObjectId.isValid(previousDriverId)) {
    const remainingDriverTrips = await bookings.countDocuments({
      assignedDriverId: previousDriverId,
      status: "in-progress",
      _id: { $ne: new ObjectId(id) },
    } as unknown as BookingFilter);
    if (remainingDriverTrips === 0) await updateDriver(previousDriverId, { status: "active" });
  }

  // Összeültetésnél a lezárt (befejezett/lemondott) út státusza nem lép vissza.
  if (options.keepClosedStatus && (existing.status === "completed" || existing.status === "cancelled")) return assigned;
  const updated = await updateBookingStatus(id, "modified", actor, details);
  return updated || assigned;
}
