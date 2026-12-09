import { NextRequest, NextResponse } from "next/server";
import { getCurrentSession, isVerifiedAdmin } from "@/lib/auth";
import { ADDRESS_FIELDS, type AddressField } from "@/lib/address-check";
import { acceptAddress, startAddressRequest, stopAddressRequest, unacceptAddress } from "@/lib/address-request";
import { getBookingById } from "@/lib/bookings";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Pontos cím bekérése az utastól.
 *  - start:    bekérő levél kiküldése (cég arculattal), utána 3 óránként emlékeztető, amíg a cím nem pontos
 *  - resend:   futó bekérésnél azonnali újraküldés
 *  - stop:     a bekérés leállítása (több emlékeztető nem megy ki)
 *  - accept:   "ez a cím így jó" – a házszám nélküli cím elfogadása
 *  - unaccept: az elfogadás visszavonása
 */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentSession();
  if (!user) {
    return NextResponse.json({ error: "Nincs jogosultságod" }, { status: 401 });
  }

  try {
    const { id } = await params;
    const existing = await getBookingById(id);
    if (!existing || (existing.isTest && !(await isVerifiedAdmin(user)))) {
      return NextResponse.json({ error: "Foglalás nem található" }, { status: 404 });
    }

    const body = (await request.json().catch(() => ({}))) as { action?: string; fields?: unknown };
    const fields = Array.isArray(body.fields)
      ? (body.fields.filter((f) => ADDRESS_FIELDS.includes(f as AddressField)) as AddressField[])
      : [];

    let result;
    switch (body.action) {
      case "start":
      case "resend":
        result = await startAddressRequest(id, fields.length > 0 ? fields : undefined, user.email);
        break;
      case "stop":
        result = await stopAddressRequest(id, user.email);
        break;
      case "accept":
        result = await acceptAddress(id, fields, user.email);
        break;
      case "unaccept":
        result = await unacceptAddress(id, fields, user.email);
        break;
      default:
        return NextResponse.json({ error: "Ismeretlen művelet" }, { status: 400 });
    }

    if (!result.ok) return NextResponse.json({ error: result.message }, { status: result.status });
    return NextResponse.json({ booking: result.booking, sent: result.sent || [], failed: result.failed || [] });
  } catch (err) {
    console.error("[booking address-request error]", err);
    return NextResponse.json({ error: "Szerver hiba" }, { status: 500 });
  }
}
