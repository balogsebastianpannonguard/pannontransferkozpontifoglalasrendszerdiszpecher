import { NextRequest, NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { getCurrentSession, isVerifiedAdmin } from "@/lib/auth";
import { getMongoDb } from "@/lib/mongodb";

export const dynamic = "force-dynamic";

/**
 * Egy sofőr Sofőr app tevékenységnaplója (driver_app_logs) – kizárólag adminoknak.
 * A bejegyzéseket a Sofőr app írja (pannontransfersoforok: lib/activity-log.ts).
 * Lapozás: ?before=<időbélyeg> a régebbi bejegyzésekhez.
 */
export async function GET(request: NextRequest) {
  const user = await getCurrentSession();
  if (!user) return NextResponse.json({ error: "Nincs bejelentkezve" }, { status: 401 });
  if (!(await isVerifiedAdmin(user))) {
    return NextResponse.json({ error: "Csak admin érheti el" }, { status: 403 });
  }
  try {
    const { searchParams } = new URL(request.url);
    const driverId = searchParams.get("driverId") || "";
    if (!ObjectId.isValid(driverId)) return NextResponse.json({ error: "Hiányzó sofőr" }, { status: 400 });
    const before = Number(searchParams.get("before")) || 0;
    const beforeId = searchParams.get("beforeId") || "";
    const limit = Math.min(Math.max(Number(searchParams.get("limit")) || 200, 1), 500);
    const category = searchParams.get("category") || "";

    const db = await getMongoDb();
    const staff = await db
      .collection("staff_users")
      .findOne({ _id: new ObjectId(driverId) }, { projection: { email: 1, name: 1 } });
    if (!staff) return NextResponse.json({ error: "A sofőr nem található" }, { status: 404 });

    const email = String(staff.email || "").trim().toLowerCase();
    const conditions: Record<string, unknown>[] = [
      { $or: [{ driverId }, ...(email ? [{ driverEmail: email }] : [])] },
    ];
    // Lapozás: az azonos ezredmásodpercre eső bejegyzések se maradjanak ki.
    if (before > 0) {
      conditions.push(
        ObjectId.isValid(beforeId)
          ? { $or: [{ at: { $lt: before } }, { at: before, _id: { $lt: new ObjectId(beforeId) } }] }
          : { at: { $lt: before } }
      );
    }
    if (category) conditions.push({ category });
    const query = { $and: conditions };

    const col = db.collection("driver_app_logs");
    const rows = await col.find(query).sort({ at: -1, _id: -1 }).limit(limit + 1).toArray();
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
    }));
    return NextResponse.json({ driver: { id: driverId, name: String(staff.name || ""), email }, logs, hasMore });
  } catch (err) {
    console.error("[driver-app logs] hiba", err);
    return NextResponse.json({ error: "Nem sikerült betölteni a naplót" }, { status: 500 });
  }
}
