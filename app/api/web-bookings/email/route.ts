import { NextRequest, NextResponse } from "next/server";
import { getCurrentSession } from "@/lib/auth";
import { getWebBookingEmailHtml } from "@/lib/web-bookings";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const user = await getCurrentSession();
  if (!user) return NextResponse.json({ error: "Nincs jogosultságod" }, { status: 401 });
  const { searchParams } = new URL(request.url);
  const id = searchParams.get("id") || "";
  const type = searchParams.get("type") === "admin" ? "admin" : "customer";
  const collection = searchParams.get("kind") === "car-rental" ? "car_rental_bookings" : "bookings";
  try {
    const html = await getWebBookingEmailHtml(id, type, collection);
    if (!html) return NextResponse.json({ error: "Ehhez a foglaláshoz nincs eltárolt e-mail." }, { status: 404 });
    return NextResponse.json({ html });
  } catch (err) {
    console.error("[web-bookings email error]", err);
    return NextResponse.json({ error: "Szerver hiba" }, { status: 500 });
  }
}
