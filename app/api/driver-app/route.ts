import { NextRequest, NextResponse } from "next/server";
import { getCurrentSession, isVerifiedAdmin } from "@/lib/auth";
import {
  createDevicePairingCode,
  getDriverAppOverview,
  logDriverAppAdminEvent,
  removeDriverDevice,
  setDriverAppAccess,
  setDriverDeviceLock,
} from "@/lib/driver-app-overview";
import { createAuditLog } from "@/lib/audit-logs";

export const dynamic = "force-dynamic";

/** Sofőr applikáció áttekintés – kizárólag adminoknak (diszpécser nem). */
export async function GET() {
  const user = await getCurrentSession();
  if (!user) return NextResponse.json({ error: "Nincs bejelentkezve" }, { status: 401 });
  if (!(await isVerifiedAdmin(user))) {
    return NextResponse.json({ error: "Csak admin érheti el" }, { status: 403 });
  }
  try {
    return NextResponse.json(await getDriverAppOverview());
  } catch (err) {
    console.error("[driver-app] hiba", err);
    return NextResponse.json({ error: "Nem sikerült betölteni" }, { status: 500 });
  }
}

/** Sofőr app hozzáférés ki/bekapcsolása egy sofőrnek – kizárólag admin. */
export async function PATCH(request: NextRequest) {
  const user = await getCurrentSession();
  if (!user) return NextResponse.json({ error: "Nincs bejelentkezve" }, { status: 401 });
  if (!(await isVerifiedAdmin(user))) {
    return NextResponse.json({ error: "Csak admin érheti el" }, { status: 403 });
  }
  try {
    const body = (await request.json().catch(() => ({}))) as {
      driverId?: unknown;
      enabled?: unknown;
      action?: unknown;
      deviceId?: unknown;
    };
    const driverId = typeof body.driverId === "string" ? body.driverId : "";
    const action = typeof body.action === "string" ? body.action : "";

    // --- Készülékhez kötés ---
    if (action.startsWith("device.")) {
      if (!driverId) return NextResponse.json({ error: "Hiányzó adat" }, { status: 400 });
      const audit = (name: string, driver: { name: string; email: string }, extra: Record<string, unknown> = {}) =>
        createAuditLog({
          timestamp: Date.now(),
          action: name,
          actor: user.email,
          targetType: "driver",
          targetId: driverId,
          details: JSON.stringify({ name: driver.name, email: driver.email, ...extra }),
        });

      if (action === "device.pairing") {
        const res = await createDevicePairingCode(driverId, user.email);
        if (!res) return NextResponse.json({ error: "A sofőr nem található" }, { status: 404 });
        await audit("driver_app.device_pairing_created", res);
        await logDriverAppAdminEvent({ driverId, driver: res, category: "device", action: "device.pairing_created", label: "Admin párosító kódot kért ehhez a fiókhoz (15 percig érvényes)", actorEmail: user.email });
        return NextResponse.json({ success: true, code: res.code, expiresAt: res.expiresAt });
      }
      if (action === "device.lock") {
        if (typeof body.enabled !== "boolean") return NextResponse.json({ error: "Hiányzó adat" }, { status: 400 });
        const res = await setDriverDeviceLock(driverId, body.enabled, user.email);
        if (res === "no-device") {
          return NextResponse.json({ error: "Előbb párosíts egy készüléket – enélkül a sofőr sehonnan nem tudna belépni." }, { status: 409 });
        }
        if (!res) return NextResponse.json({ error: "A sofőr nem található" }, { status: 404 });
        await audit(body.enabled ? "driver_app.device_lock_enabled" : "driver_app.device_lock_disabled", res);
        await logDriverAppAdminEvent({
          driverId,
          driver: res,
          category: "device",
          action: body.enabled ? "device.lock_enabled" : "device.lock_disabled",
          label: body.enabled
            ? "Admin bekapcsolta a készülékzárat – csak a párosított készülékről lehet belépni"
            : "Admin feloldotta a készülékzárat – bármilyen készülékről be lehet lépni",
          actorEmail: user.email,
        });
        return NextResponse.json({ success: true, enabled: body.enabled });
      }
      if (action === "device.remove") {
        const deviceId = typeof body.deviceId === "string" ? body.deviceId : "";
        const res = await removeDriverDevice(driverId, deviceId);
        if (!res) return NextResponse.json({ error: "A készülék nem található" }, { status: 404 });
        await audit("driver_app.device_removed", res, { deviceId });
        await logDriverAppAdminEvent({ driverId, driver: res, category: "device", action: "device.removed", label: "Admin eltávolította a párosított készüléket – arról többé nem lehet belépni", actorEmail: user.email });
        return NextResponse.json({ success: true });
      }
      return NextResponse.json({ error: "Ismeretlen művelet" }, { status: 400 });
    }

    if (!driverId || typeof body.enabled !== "boolean") {
      return NextResponse.json({ error: "Hiányzó adat" }, { status: 400 });
    }
    const driver = await setDriverAppAccess(driverId, body.enabled, user.email);
    if (!driver) return NextResponse.json({ error: "A sofőr nem található" }, { status: 404 });
    await createAuditLog({
      timestamp: Date.now(),
      action: body.enabled ? "driver_app.access_enabled" : "driver_app.access_disabled",
      actor: user.email,
      targetType: "driver",
      targetId: driverId,
      details: JSON.stringify({ name: driver.name, email: driver.email }),
    });
    await logDriverAppAdminEvent({
      driverId,
      driver,
      category: "auth",
      action: body.enabled ? "access.enabled" : "access.disabled",
      label: body.enabled ? "Admin bekapcsolta a Sofőr app hozzáférést" : "Admin kikapcsolta a Sofőr app hozzáférést",
      actorEmail: user.email,
    });
    return NextResponse.json({ success: true, enabled: body.enabled });
  } catch (err) {
    console.error("[driver-app] kapcsoló hiba", err);
    return NextResponse.json({ error: "Nem sikerült menteni" }, { status: 500 });
  }
}
