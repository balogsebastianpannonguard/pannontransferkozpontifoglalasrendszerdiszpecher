import { ObjectId } from "mongodb";
import {
  ADDRESS_FIELDS,
  addressOf,
  addressTypeOf,
  isAddressFieldResolved,
  type AddressField,
  type AddressRequestState,
} from "./address-check";
import { createAuditLog } from "./audit-logs";
import { getBookingById, getBookingsCollection, type Booking } from "./bookings";

/**
 * Pontos cím bekérése az utastól – diszpécser oldali rész.
 *
 * A cég arculatú levelet és a címmegadó oldalt a partnerportál alkalmazás adja (ott vannak a sablonok),
 * ezért az indítás / újraküldés és az emlékeztetők futtatása azt hívja meg a közös INTERNAL_API_SECRET-tel.
 * A leállítás és a "cím így jó" elfogadás itt, közvetlenül az adatbázisban történik.
 */

function partnerBase(): string {
  return (process.env.PARTNER_APP_URL || "https://pannontransferkomplexxpartnerceg.vercel.app").replace(/\/$/, "");
}

export type AddressRequestResult =
  | { ok: true; booking: Booking; sent?: string[]; failed?: string[] }
  | { ok: false; status: number; message: string };

function trailEntry(at: number, action: string, actor: string, message: string) {
  return { timestamp: at, action, actor, details: JSON.stringify({ message, changes: [] }) };
}

async function logAudit(bookingId: string, actor: string, event: string, message: string, at: number) {
  await createAuditLog({
    timestamp: at,
    action: "booking.address_request",
    actor,
    targetType: "booking",
    targetId: bookingId,
    details: { message, event, changes: [] },
  }).catch((err) => console.error("[address-request] audit napló hiba", err));
}

/** Címbekérés indítása, vagy futó bekérésnél azonnali újraküldés (a partnerportál küldi a levelet). */
export async function startAddressRequest(bookingId: string, fields: AddressField[] | undefined, actor: string): Promise<AddressRequestResult> {
  const secret = process.env.INTERNAL_API_SECRET;
  if (!secret) {
    return { ok: false, status: 500, message: "A levélküldés nincs beállítva (hiányzik az INTERNAL_API_SECRET)." };
  }
  try {
    const res = await fetch(`${partnerBase()}/api/internal/address-request`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-internal-secret": secret },
      body: JSON.stringify({ bookingId, fields, actor }),
      signal: AbortSignal.timeout(45_000),
    });
    const data = (await res.json().catch(() => ({}))) as { success?: boolean; message?: string; sent?: string[]; failed?: string[] };
    if (!res.ok || !data.success) {
      return { ok: false, status: res.status >= 400 ? res.status : 502, message: data.message || "A címbekérő levél küldése nem sikerült." };
    }
    const booking = await getBookingById(bookingId);
    if (!booking) return { ok: false, status: 404, message: "Foglalás nem található" };
    return { ok: true, booking, sent: data.sent, failed: data.failed };
  } catch (err) {
    console.error("[address-request] indítás hiba", err);
    return { ok: false, status: 502, message: "A levélküldő szolgáltatás most nem érhető el. Próbálja újra pár perc múlva." };
  }
}

/** A diszpécser leállítja a futó bekérést (pl. telefonon megtudta a címet): több emlékeztető nem megy ki. */
export async function stopAddressRequest(bookingId: string, actor: string): Promise<AddressRequestResult> {
  if (!ObjectId.isValid(bookingId)) return { ok: false, status: 400, message: "Érvénytelen foglalás" };
  const col = await getBookingsCollection();
  const now = Date.now();
  const message = "Címbekérés leállítva – több emlékeztető nem megy ki";
  const res = await col.findOneAndUpdate(
    { _id: new ObjectId(bookingId), "addressRequest.status": "active" } as never,
    {
      $set: {
        "addressRequest.status": "stopped",
        "addressRequest.stoppedAt": now,
        "addressRequest.stoppedBy": actor,
        "addressRequest.stopReason": "A diszpécser leállította",
        updatedAt: now,
      },
      $unset: { "addressRequest.nextSendAt": "" },
      $push: { auditTrail: trailEntry(now, "address_request_stopped", actor, message) },
    } as never,
    { returnDocument: "after" }
  );
  if (res) await logAudit(bookingId, actor, "address_request_stopped", message, now); // ha már nem futott, nincs teendő
  const booking = await getBookingById(bookingId);
  if (!booking) return { ok: false, status: 404, message: "Foglalás nem található" };
  return { ok: true, booking };
}

/**
 * "Ez a cím így jó": a diszpécser elfogadja a házszám nélküli címet (a pontos szöveghez kötve – ha a cím
 * később megváltozik, újra vizsgáljuk). A futó bekérés ezzel leáll.
 */
export async function acceptAddress(bookingId: string, fields: AddressField[], actor: string): Promise<AddressRequestResult> {
  const booking = await getBookingById(bookingId);
  if (!booking) return { ok: false, status: 404, message: "Foglalás nem található" };
  const wanted = fields.filter((f) => ADDRESS_FIELDS.includes(f));
  if (wanted.length === 0) return { ok: false, status: 400, message: "Nincs megjelölve cím" };

  const col = await getBookingsCollection();
  const now = Date.now();
  const set: Record<string, unknown> = { updatedAt: now };
  for (const f of wanted) set[`addressOk.${f}`] = addressOf(booking, f);
  const labels = wanted.map((f) => (f === "from" ? "felvételi cím" : "érkezési cím")).join(" és ");
  const message = `A diszpécser elfogadta házszám nélkül: ${labels}`;
  const update: Record<string, unknown> = {
    $set: set,
    $push: { auditTrail: trailEntry(now, "address_accepted", actor, message) },
  };
  if (booking.addressRequest?.status === "active") {
    Object.assign(set, {
      "addressRequest.status": "stopped",
      "addressRequest.stoppedAt": now,
      "addressRequest.stoppedBy": actor,
      "addressRequest.stopReason": "A diszpécser elfogadta a címet",
    });
    update.$unset = { "addressRequest.nextSendAt": "" };
  }
  await col.updateOne({ _id: new ObjectId(bookingId) } as never, update as never);
  await logAudit(bookingId, actor, "address_accepted", message, now);
  const fresh = await getBookingById(bookingId);
  return fresh ? { ok: true, booking: fresh } : { ok: false, status: 404, message: "Foglalás nem található" };
}

/** Az elfogadás visszavonása: a cím újra hiányosnak számít. */
export async function unacceptAddress(bookingId: string, fields: AddressField[], actor: string): Promise<AddressRequestResult> {
  if (!ObjectId.isValid(bookingId)) return { ok: false, status: 400, message: "Érvénytelen foglalás" };
  const wanted = fields.filter((f) => ADDRESS_FIELDS.includes(f));
  if (wanted.length === 0) return { ok: false, status: 400, message: "Nincs megjelölve cím" };
  const col = await getBookingsCollection();
  const now = Date.now();
  const message = "Házszám nélküli cím elfogadása visszavonva";
  await col.updateOne(
    { _id: new ObjectId(bookingId) } as never,
    {
      $unset: Object.fromEntries(wanted.map((f) => [`addressOk.${f}`, ""])),
      $set: { updatedAt: now },
      $push: { auditTrail: trailEntry(now, "address_accept_revoked", actor, message) },
    } as never
  );
  await logAudit(bookingId, actor, "address_accept_revoked", message, now);
  const fresh = await getBookingById(bookingId);
  return fresh ? { ok: true, booking: fresh } : { ok: false, status: 404, message: "Foglalás nem található" };
}

/**
 * A diszpécser átírta a címet: ha fut címbekérés, és minden bekért cím megváltozott és már pontos,
 * a bekérés lezárul (több emlékeztető nem megy ki). Visszaadja a friss foglalást, ha most zárult le.
 */
export async function settleAddressRequestAfterEdit(booking: Booking, actor: string): Promise<Booking | null> {
  try {
    const state: AddressRequestState | undefined = booking.addressRequest;
    if (!state || state.status !== "active" || !booking._id) return null;
    const allResolved = state.fields.every((f) =>
      isAddressFieldResolved(state.snapshot?.[f], addressOf(booking, f), addressTypeOf(booking, f))
    );
    if (!allResolved) return null;
    const col = await getBookingsCollection();
    const now = Date.now();
    const message = "A diszpécser beírta a pontos címet – a címbekérés lezárult, több emlékeztető nem megy ki";
    const res = await col.updateOne(
      { _id: new ObjectId(booking._id), "addressRequest.status": "active" } as never,
      {
        $set: {
          "addressRequest.status": "resolved",
          "addressRequest.resolvedAt": now,
          "addressRequest.resolvedVia": "dispatcher",
          "addressRequest.resolvedBy": actor,
        },
        $unset: { "addressRequest.nextSendAt": "" },
        $push: { auditTrail: trailEntry(now, "address_request_resolved", actor, message) },
      } as never
    );
    if (res.modifiedCount === 0) return null;
    await logAudit(booking._id, actor, "address_request_resolved", message, now);
    return await getBookingById(booking._id);
  } catch (err) {
    console.error("[address-request] lezárás ellenőrzése sikertelen", err);
    return null;
  }
}

const runState = globalThis as unknown as { __addressReminderRunAt?: number };
const RUN_EVERY_MS = 60_000;

/**
 * Az esedékes emlékeztetők kiküldésének elindítása a partnerportálon. A diszpécser felület értesítés-lekérdezése
 * hívja (15 mp-enként fut), de példányonként legfeljebb percenként megy tovább. A partnerportál oldalán atomi
 * foglalás véd a dupla küldés ellen, így több diszpécser / több példány sem okoz ismétlést.
 */
export async function triggerAddressReminderRun(): Promise<void> {
  const secret = process.env.INTERNAL_API_SECRET;
  if (!secret) return;
  const now = Date.now();
  if (runState.__addressReminderRunAt && now - runState.__addressReminderRunAt < RUN_EVERY_MS) return;
  runState.__addressReminderRunAt = now;
  try {
    const col = await getBookingsCollection();
    const active = await col.countDocuments({ "addressRequest.status": "active" } as never, { limit: 1 });
    if (active === 0) return; // nincs futó bekérés → nem hívjuk a másik alkalmazást
    const res = await fetch(`${partnerBase()}/api/internal/address-request/run`, {
      method: "POST",
      headers: { "x-internal-secret": secret },
      signal: AbortSignal.timeout(55_000),
    });
    if (!res.ok) console.error("[address-request] emlékeztető futtatás sikertelen:", res.status);
  } catch (err) {
    console.error("[address-request] emlékeztető futtatás hiba", err);
  }
}
