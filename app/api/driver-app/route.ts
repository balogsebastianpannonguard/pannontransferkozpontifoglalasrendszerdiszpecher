import { NextRequest, NextResponse } from "next/server";
import { getCurrentSession, isVerifiedAdmin } from "@/lib/auth";
import { getDriverAppOverview, setDriverAppAccess } from "@/lib/driver-app-overview";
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
    const body = (await request.json().catch(() => ({}))) as { driverId?: unknown; enabled?: unknown };
    const driverId = typeof body.driverId === "string" ? body.driverId : "";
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
    return NextResponse.json({ success: true, enabled: body.enabled });
  } catch (err) {
    console.error("[driver-app] kapcsoló hiba", err);
    return NextResponse.json({ error: "Nem sikerült menteni" }, { status: 500 });
  }
}
