import { NextResponse } from "next/server";
import { getCurrentSession } from "@/lib/auth";
import { loadWebBookingsOverview } from "@/lib/web-bookings";

export const dynamic = "force-dynamic";

export async function GET() {
  const user = await getCurrentSession();
  if (!user) return NextResponse.json({ error: "Nincs jogosultságod" }, { status: 401 });
  try {
    return NextResponse.json(await loadWebBookingsOverview());
  } catch (err) {
    console.error("[web-bookings GET error]", err);
    return NextResponse.json({ error: "Szerver hiba" }, { status: 500 });
  }
}
