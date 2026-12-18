import { NextResponse } from "next/server";
import { getCurrentSession } from "@/lib/auth";
import { listScheduleLogs } from "@/lib/driver-schedule";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const user = await getCurrentSession();
  if (!user || (user.role !== "dispatcher" && user.role !== "admin")) {
    return NextResponse.json({ error: "Nincs jogosultságod" }, { status: 401 });
  }
  const { searchParams } = new URL(req.url);
  const limit = Math.min(Math.max(parseInt(searchParams.get("limit") || "100", 10) || 100, 1), 300);
  const skip = Math.max(parseInt(searchParams.get("skip") || "0", 10) || 0, 0);
  const entryId = searchParams.get("entryId") || undefined;
  try {
    const logs = await listScheduleLogs(limit, skip, entryId);
    return NextResponse.json({ logs });
  } catch (err) {
    console.error("[driver-schedule logs]", err);
    return NextResponse.json({ error: "Szerver hiba" }, { status: 500 });
  }
}
