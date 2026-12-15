import { NextRequest, NextResponse } from "next/server";
import { getCurrentSession } from "@/lib/auth";
import {
  addMembers,
  applySharedPrice,
  assignGroup,
  assignMember,
  setMemberPrice,
  changeKind,
  disableSharedPrice,
  dissolveGroup,
  evaluateGroup,
  getRideGroup,
  getRideGroupView,
  notifyAllGroupDrivers,
  notifyGroupDriver,
  notifyGroupDriverBatch,
  previewSharedPrice,
  removeMember,
  reorderMembers,
  RideGroupError,
  setMemberStops,
  setMemberTime,
  syncGroupNiPrices,
  updateNote,
} from "@/lib/ride-groups";

export const dynamic = "force-dynamic";

function isStaff(role?: string) {
  return role === "dispatcher" || role === "admin";
}

/** A közös fuvar teljes nézete: csoport, tagok (sorrendben), figyelmeztetések. */
export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentSession();
  if (!user || !isStaff(user.role)) {
    return NextResponse.json({ error: "Nincs jogosultságod" }, { status: 401 });
  }
  try {
    const { id } = await params;
    const view = await getRideGroupView(id);
    if (!view) return NextResponse.json({ error: "A közös fuvar nem található." }, { status: 404 });
    return NextResponse.json(view);
  } catch (err) {
    console.error("[ride-group GET error]", err);
    return NextResponse.json({ error: "Szerver hiba" }, { status: 500 });
  }
}

type ActionBody = {
  action?: string;
  bookingIds?: unknown;
  bookingId?: string;
  order?: unknown;
  time?: unknown;
  passengerTimes?: unknown;
  extraPickups?: unknown;
  note?: unknown;
  kind?: unknown;
  driverId?: string;
  vehicleId?: string;
  acknowledgeWarnings?: boolean;
  releaseAssignment?: boolean;
  restorePrice?: boolean;
  restorePrices?: boolean;
  total?: unknown;
  currency?: unknown;
  mode?: unknown;
  amounts?: unknown;
  price?: unknown;
  force?: boolean;
};

/**
 * Műveletek egy közös fuvaron (action):
 *  member_assign (sofőr + autó EGY útra), member_price (EGY út ára),
 *  notify_driver (EGY sofőrnek egy e-mail a nála lévő utakról), notify_all (minden sofőrnek, sofőrönként egy e-mail),
 *  add, remove, reorder, time, stops (további felvételi pontok és idejük), note, kind, assign, evaluate, notify, dissolve,
 *  price_preview (közös ár előnézet, nem ment), price_apply (közös ár beírása), price_disable (kikapcsolás).
 * Minden sikeres művelet után a friss teljes nézetet adja vissza.
 */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentSession();
  if (!user || !isStaff(user.role)) {
    return NextResponse.json({ error: "Nincs jogosultságod" }, { status: 401 });
  }
  const actor = { email: user.email, name: user.name, role: user.role };
  try {
    const { id } = await params;
    const body = (await request.json().catch(() => ({}))) as ActionBody;
    const extra: Record<string, unknown> = {};

    switch (body.action) {
      case "add":
        await addMembers(id, body.bookingIds, actor);
        break;
      case "remove":
        await removeMember(
          id,
          String(body.bookingId || ""),
          { releaseAssignment: body.releaseAssignment === true, restorePrice: body.restorePrice === true },
          actor
        );
        break;
      case "reorder":
        await reorderMembers(id, body.order, actor);
        break;
      case "time": {
        const res = await setMemberTime(id, String(body.bookingId || ""), body.time, actor);
        extra.passengerAlreadyNotified = res.passengerAlreadyNotified;
        break;
      }
      case "stops":
        await setMemberStops(
          id,
          String(body.bookingId || ""),
          { passengerTimes: body.passengerTimes, extraPickups: body.extraPickups },
          actor
        );
        break;
      case "note":
        await updateNote(id, body.note, actor);
        break;
      case "kind":
        await changeKind(id, body.kind, actor);
        break;
      case "assign": {
        const res = await assignGroup(
          id,
          { driverId: body.driverId, vehicleId: body.vehicleId, acknowledgeWarnings: body.acknowledgeWarnings === true },
          actor
        );
        extra.assignWarnings = res.warnings;
        break;
      }
      case "member_assign": {
        const res = await assignMember(
          id,
          String(body.bookingId || ""),
          { driverId: body.driverId, vehicleId: body.vehicleId, acknowledgeWarnings: body.acknowledgeWarnings === true },
          actor
        );
        extra.assignWarnings = res.warnings;
        break;
      }
      case "member_price": {
        const res = await setMemberPrice(id, String(body.bookingId || ""), { price: body.price, currency: body.currency }, actor);
        extra.memberPriceResult = res.result;
        break;
      }
      case "evaluate": {
        // Előnézet: milyen figyelmeztetések lennének a kiválasztott sofőrrel/autóval (nem ment semmit).
        const group = await getRideGroup(id);
        if (!group) return NextResponse.json({ error: "A közös fuvar nem található." }, { status: 404 });
        const res = await evaluateGroup(group, undefined, { driverId: body.driverId, vehicleId: body.vehicleId });
        return NextResponse.json(res);
      }
      case "notify": {
        const res = await notifyGroupDriver(id, actor);
        extra.warning = res.warning;
        break;
      }
      case "notify_driver": {
        extra.driverSend = await notifyGroupDriverBatch(id, { driverId: body.driverId, bookingId: body.bookingId, force: body.force === true }, actor);
        break;
      }
      case "notify_all": {
        extra.driverSendAll = await notifyAllGroupDrivers(id, actor);
        break;
      }
      case "dissolve":
        await dissolveGroup(id, { releaseAssignment: body.releaseAssignment === true, restorePrices: body.restorePrices === true }, actor);
        break;
      case "price_preview": {
        const preview = await previewSharedPrice(id, body, actor);
        return NextResponse.json({ preview });
      }
      case "price_apply": {
        const res = await applySharedPrice(id, body, actor);
        extra.priceResult = { applied: res.applied, pending: res.pending };
        break;
      }
      case "price_disable": {
        const res = await disableSharedPrice(id, { restorePrices: body.restorePrices === true }, actor);
        extra.priceResult = { restored: res.restored, skipped: res.skipped };
        break;
      }
      case "ni_sync": {
        const changed = await syncGroupNiPrices(id, actor);
        extra.niResult = { changed: changed.map((r) => ({ bookingCode: r.bookingCode, expected: r.expected })) };
        break;
      }
      default:
        return NextResponse.json({ error: "Ismeretlen művelet." }, { status: 400 });
    }

    const view = await getRideGroupView(id);
    return NextResponse.json({ ...view, ...extra });
  } catch (err) {
    if (err instanceof RideGroupError) {
      return NextResponse.json({ error: err.message, ...(err.extra || {}) }, { status: err.status });
    }
    console.error("[ride-group POST error]", err);
    return NextResponse.json({ error: "Szerver hiba" }, { status: 500 });
  }
}
