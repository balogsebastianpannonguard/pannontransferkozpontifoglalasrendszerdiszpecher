import { NextRequest, NextResponse } from "next/server";
import { sendEmail } from "@/lib/nodemailer";
import { getWebsiteDb } from "@/lib/web-bookings";

export const dynamic = "force-dynamic";

/** Az iroda / diszpécserek közös postafiókja – a címzett rögzített, a hívó nem adhat meg mást. */
const OFFICE_EMAIL = "pannontransfer@pannonguard.hu";
const TICKET_MAX_AGE_MS = 2 * 60 * 1000;
const MAX_HTML_LENGTH = 600_000;

/**
 * A pannontransfer.eu weboldal irodának szóló értesítőit (új foglalás, autóbérlés, last minute,
 * árajánlatra adott válasz) a diszpécser rendszer küldi ki a saját feladójáról.
 * A weboldal egyszer használatos jegyet ír a közös adatbázisba, és azt küldi a fejlécben.
 */
export async function POST(request: NextRequest) {
  const ticket = (request.headers.get("x-pt-internal-ticket") || "").trim();
  if (!/^[a-f0-9]{48,128}$/.test(ticket)) return NextResponse.json({ error: "Nincs jogosultság" }, { status: 401 });

  try {
    const db = await getWebsiteDb();
    const found = await db.collection("internal_call_tickets").findOneAndDelete({ _id: ticket as any, purpose: "office-mail" });
    const doc = (found && "value" in (found as any) ? (found as any).value : found) as { createdAt?: number } | null;
    if (!doc || typeof doc.createdAt !== "number" || Date.now() - doc.createdAt > TICKET_MAX_AGE_MS) {
      return NextResponse.json({ error: "Nincs jogosultság" }, { status: 401 });
    }
  } catch (err) {
    console.error("[office-mail] jegy ellenőrzése sikertelen", err);
    return NextResponse.json({ error: "Szerver hiba" }, { status: 500 });
  }

  const body = (await request.json().catch(() => ({}))) as { subject?: unknown; html?: unknown };
  const subject = typeof body.subject === "string" ? body.subject.trim().slice(0, 300) : "";
  const html = typeof body.html === "string" ? body.html : "";
  if (!subject || !html || html.length > MAX_HTML_LENGTH) {
    return NextResponse.json({ error: "Hiányzó vagy túl nagy tartalom" }, { status: 400 });
  }

  const result = await sendEmail({ to: OFFICE_EMAIL, subject, html, kind: "weboldal-iroda-ertesito" });
  if (!result.success) return NextResponse.json({ error: result.error || "A küldés nem sikerült" }, { status: 502 });
  return NextResponse.json({ success: true });
}
