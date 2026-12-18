import { NextResponse } from "next/server";
import { getCurrentSession } from "@/lib/auth";
import { findDriverScheduleConflicts, type DriverScheduleConflict } from "@/lib/driver-schedule";
import { isDateKey } from "@/lib/driver-schedule-shared";

export const dynamic = "force-dynamic";

/**
 * Egy út idején ki nem elérhető a beosztás szerint (szabadnap, szabadság, különjárat).
 * ?date=YYYY-MM-DD&time=HH:MM[&category=…&from=…&to=…] → { conflicts: { [driverId]: DriverScheduleConflict[] } }
 */
export async function GET(req: Request) {
  const user = await getCurrentSession();
  if (!user || (user.role !== "dispatcher" && user.role !== "admin")) {
    return NextResponse.json({ error: "Nincs jogosultságod" }, { status: 401 });
  }
  const sp = new URL(req.url).searchParams;
  const date = sp.get("date") || "";
  if (!isDateKey(date)) return NextResponse.json({ conflicts: {} });
  try {
    const list = await findDriverScheduleConflicts([
      {
        pickupDate: date,
        pickupTime: sp.get("time") || "",
        category: sp.get("category") || undefined,
        fromAddress: sp.get("from") || undefined,
        toAddress: sp.get("to") || undefined,
      },
    ]);
    const conflicts: Record<string, DriverScheduleConflict[]> = {};
    for (const c of list) (conflicts[c.driverId] ||= []).push(c);
    return NextResponse.json({ conflicts });
  } catch (err) {
    console.error("[driver-schedule availability]", err);
    return NextResponse.json({ conflicts: {}, error: "Szerver hiba" }, { status: 500 });
  }
}
