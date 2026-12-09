import { NextRequest, NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { getCurrentSession, isVerifiedAdmin } from "@/lib/auth";
import { getMongoDb } from "@/lib/mongodb";

export const dynamic = "force-dynamic";

const DAY_MS = 86_400_000;

/**
 * Sofőr app tevékenységnapló (driver_app_logs) – kizárólag adminoknak.
 * A bejegyzéseket a Sofőr app írja (pannontransfersoforok: lib/activity-log.ts).
 *
 *  ?driverId=<id>   egy sofőr naplója; nélküle (vagy "all") minden sofőré együtt
 *  ?before=&beforeId=   lapozás a régebbi bejegyzések felé
 *  ?after=&afterId=     csak az ennél újabbak (élő frissítés)
 *  ?category=           szűrés fajtára
 *  ?todayStart=         a néző helyi ideje szerinti mai éjfél (összesítéshez)
 */
export async function GET(request: NextRequest) {
  const user = await getCurrentSession();
  if (!user) return NextResponse.json({ error: "Nincs bejelentkezve" }, { status: 401 });
  if (!(await isVerifiedAdmin(user))) {
    return NextResponse.json({ error: "Csak admin érheti el" }, { status: 403 });
  }
  try {
    const { searchParams } = new URL(request.url);
    const rawDriverId = searchParams.get("driverId") || "";
    const allDrivers = rawDriverId === "" || rawDriverId === "all";
    if (!allDrivers && !ObjectId.isValid(rawDriverId)) {
      return NextResponse.json({ error: "Hiányzó sofőr" }, { status: 400 });
    }
    const before = Number(searchParams.get("before")) || 0;
    const beforeId = searchParams.get("beforeId") || "";
    const after = Number(searchParams.get("after")) || 0;
    const afterId = searchParams.get("afterId") || "";
    const limit = Math.min(Math.max(Number(searchParams.get("limit")) || 300, 1), 500);
    const category = searchParams.get("category") || "";
    const now = Date.now();
    const todayStartParam = Number(searchParams.get("todayStart")) || 0;
    const todayStart =
      todayStartParam > now - 2 * DAY_MS && todayStartParam <= now ? todayStartParam : now - DAY_MS;

    const db = await getMongoDb();

    let driver: { id: string; name: string; email: string } | null = null;
    const scope: Record<string, unknown>[] = [];
    if (!allDrivers) {
      const staff = await db
        .collection("staff_users")
        .findOne({ _id: new ObjectId(rawDriverId) }, { projection: { email: 1, name: 1 } });
      if (!staff) return NextResponse.json({ error: "A sofőr nem található" }, { status: 404 });
      const email = String(staff.email || "").trim().toLowerCase();
      driver = { id: rawDriverId, name: String(staff.name || ""), email };
      scope.push({ $or: [{ driverId: rawDriverId }, ...(email ? [{ driverEmail: email }] : [])] });
    }

    const conditions: Record<string, unknown>[] = [...scope];
    // Lapozás: az azonos ezredmásodpercre eső bejegyzések se maradjanak ki.
    if (before > 0) {
      conditions.push(
        ObjectId.isValid(beforeId)
          ? { $or: [{ at: { $lt: before } }, { at: before, _id: { $lt: new ObjectId(beforeId) } }] }
          : { at: { $lt: before } }
      );
    }
    if (after > 0) {
      conditions.push(
        ObjectId.isValid(afterId)
          ? { $or: [{ at: { $gt: after } }, { at: after, _id: { $gt: new ObjectId(afterId) } }] }
          : { at: { $gt: after } }
      );
    }
    if (category) conditions.push({ category });
    const query = conditions.length > 0 ? { $and: conditions } : {};

    const col = db.collection("driver_app_logs");
    const scoped = (extra: Record<string, unknown>) => ({ $and: [...scope, extra] });
    const weekAgo = now - 7 * DAY_MS;

    const [rows, latest, today, logins7, failed7, trips7, waybills7, total] = await Promise.all([
      col.find(query).sort({ at: -1, _id: -1 }).limit(limit + 1).toArray(),
      col.find(scope.length ? { $and: scope } : {}).sort({ at: -1 }).limit(1).project({ at: 1 }).toArray(),
      col.countDocuments(scoped({ at: { $gte: todayStart } })),
      col.countDocuments(scoped({ at: { $gte: weekAgo }, action: "login.success" })),
      col.countDocuments(
        scoped({ at: { $gte: weekAgo }, action: { $regex: "^(login\\.(?!success)|device\\.(session_denied|pair_failed))" } })
      ),
      col.countDocuments(scoped({ at: { $gte: weekAgo }, category: "trip", source: "server" })),
      col.countDocuments(scoped({ at: { $gte: weekAgo }, action: "waybill.saved" })),
      col.countDocuments(scope.length ? { $and: scope } : {}),
    ]);

    const hasMore = rows.length > limit;
    const logs = rows.slice(0, limit).map((r) => ({
      id: r._id.toString(),
      at: Number(r.at) || 0,
      category: String(r.category || ""),
      action: String(r.action || ""),
      label: String(r.label || ""),
      detail: String(r.detail || ""),
      source: String(r.source || ""),
      userAgent: String(r.userAgent || ""),
      driverId: String(r.driverId || ""),
      driverName: String(r.driverName || ""),
      driverEmail: String(r.driverEmail || ""),
      ip: String(r.ip || ""),
      deviceKeyId: String(r.deviceKeyId || ""),
    }));

    return NextResponse.json({
      driver,
      logs,
      hasMore,
      summary: {
        lastActivityAt: latest[0]?.at ? Number(latest[0].at) : null,
        today,
        logins7,
        failed7,
        trips7,
        waybills7,
        total,
      },
      serverNow: now,
    });
  } catch (err) {
    console.error("[driver-app logs] hiba", err);
    return NextResponse.json({ error: "Nem sikerült betölteni a naplót" }, { status: 500 });
  }
}
