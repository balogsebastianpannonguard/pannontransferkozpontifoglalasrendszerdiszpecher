"use client";

import { useState } from "react";
import { AlertTriangle, BellRing, Check, CheckCircle2, Loader2, MailQuestion, Phone, Send, Square } from "lucide-react";
import type { Booking } from "@/lib/bookings";
import {
  addressRequestDeadline,
  incompleteAddressFields,
  isAddressAccepted,
  needsHouseNumber,
  type AddressField,
} from "@/lib/address-check";

/**
 * "Pontos cím bekérése" panel a foglalás részleteinél (Indulás · Cél oszlop).
 * Jelzi a házszám nélküli címet, egy kattintással kiküldi az utasnak a cég arculatú címbekérő levelet
 * (utána 3 óránként emlékeztető megy), mutatja a bekérés állapotát, és leállítható / elfogadható a cím.
 */

const FIELD_LABEL: Record<AddressField, string> = { from: "Honnan (felvételi cím)", to: "Hova (érkezési cím)" };
const FIELD_SHORT: Record<AddressField, string> = { from: "felvételi cím", to: "érkezési cím" };
const CLOSED = ["cancelled", "completed", "in-progress"];
const VIA_LABEL: Record<string, string> = {
  link: "az utas a levélben kapott oldalon adta meg",
  portal: "a céges portálon módosították",
  track: "az utas a követési linken módosította",
  dispatcher: "a diszpécser írta be",
  auto: "a cím időközben pontos lett",
};

function fmt(ms?: number): string {
  if (!ms) return "—";
  return new Date(ms).toLocaleString("hu-HU", {
    timeZone: "Europe/Budapest",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function AddressRequestPanel({
  booking,
  onUpdated,
  onToast,
}: {
  booking: Booking;
  onUpdated: (booking: Booking) => void;
  onToast: (type: "success" | "error", title: string, message?: string) => void;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  const [composing, setComposing] = useState(false);
  const [picked, setPicked] = useState<AddressField[]>([]);

  const state = booking.addressRequest;
  const incomplete = incompleteAddressFields(booking);
  const acceptedFields = (["from", "to"] as AddressField[]).filter(
    (f) =>
      isAddressAccepted(booking, f) &&
      needsHouseNumber(f === "from" ? booking.fromAddress : booking.toAddress, f === "from" ? booking.fromType : booking.toType)
  );
  const closed = CLOSED.includes(booking.status);
  const active = state?.status === "active";

  async function call(action: string, fields?: AddressField[]): Promise<boolean> {
    if (busy) return false;
    setBusy(action);
    try {
      const res = await fetch(`/api/bookings/${booking._id}/address-request`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, fields }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.booking) throw new Error(data?.error || "Hiba történt");
      onUpdated(data.booking);
      const sent: string[] = Array.isArray(data.sent) ? data.sent : [];
      const failed: string[] = Array.isArray(data.failed) ? data.failed : [];
      if (action === "start") {
        onToast("success", "Címbekérő levél elküldve", `${sent.join(", ")} · 3 óránként emlékeztető megy, amíg a cím nem pontos.`);
      } else if (action === "resend") {
        onToast("success", "Emlékeztető újraküldve", sent.join(", "));
      } else if (action === "stop") {
        onToast("success", "Címbekérés leállítva", "Több emlékeztető nem megy ki.");
      } else if (action === "accept") {
        onToast("success", "Cím elfogadva", "A cím házszám nélkül is rendben van.");
      } else if (action === "unaccept") {
        onToast("success", "Elfogadás visszavonva");
      }
      if (failed.length > 0) onToast("error", "Egy címzettnek nem ment ki", failed.join(", "));
      return true;
    } catch (err) {
      const titles: Record<string, string> = {
        start: "A címbekérés nem sikerült",
        resend: "Az újraküldés nem sikerült",
        stop: "A leállítás nem sikerült",
        accept: "Az elfogadás nem sikerült",
        unaccept: "A visszavonás nem sikerült",
      };
      onToast("error", titles[action] || "Hiba", err instanceof Error ? err.message : undefined);
      return false;
    } finally {
      setBusy(null);
    }
  }

  function openComposer() {
    setPicked(incomplete.length > 0 ? incomplete : ["from"]);
    setComposing(true);
  }

  const recipients = [booking.travelerEmail, booking.portal === "ni" ? booking.adminEmail || booking.userEmail : booking.userEmail]
    .filter((e): e is string => typeof e === "string" && e.includes("@"))
    .filter((e, i, arr) => arr.findIndex((x) => x.toLowerCase() === e.toLowerCase()) === i);

  const btnBase =
    "inline-flex items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-[10px] font-black tracking-[0.12em] uppercase transition disabled:opacity-60";

  // ── 1) Fut a bekérés ───────────────────────────────────────────────────────
  if (active && state) {
    const deadline = addressRequestDeadline(booking, state.requestedAt);
    const reminders = Math.max(0, (state.sentCount || 0) - 1);
    return (
      <div className="rounded-2xl border border-amber-300 bg-amber-50 p-3.5">
        <div className="flex items-center gap-2 text-[11px] font-black tracking-wide uppercase text-amber-800">
          <BellRing className="w-4 h-4" /> Címbekérés folyamatban
        </div>
        <div className="mt-2 space-y-1 text-[12px] leading-snug text-amber-900">
          <div>
            Bekérve: <b>{state.fields.map((f) => FIELD_SHORT[f]).join(" és ")}</b>
          </div>
          <div>
            Első levél: <b>{fmt(state.requestedAt)}</b>
            {reminders > 0 && (
              <>
                {" "}
                · <b>{reminders}</b> emlékeztető (utolsó: {fmt(state.lastSentAt)})
              </>
            )}
          </div>
          <div>
            Következő emlékeztető: <b>{state.nextSendAt && state.nextSendAt < deadline ? fmt(state.nextSendAt) : "nem lesz több"}</b>
          </div>
          <div className="text-amber-700">3 óránként megy (7–21 óra között), legkésőbb {fmt(deadline)}-ig.</div>
          {state.recipients?.length > 0 && <div className="break-all text-amber-700">Címzett: {state.recipients.join(", ")}</div>}
          {state.lastSendFailed && (
            <div className="flex items-start gap-1.5 font-bold text-rose-700">
              <AlertTriangle className="mt-0.5 w-3.5 h-3.5 shrink-0" /> Az utolsó emlékeztető küldése nem sikerült, fél óra múlva újrapróbáljuk.
            </div>
          )}
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void call("resend")}
            disabled={!!busy}
            className={`${btnBase} bg-amber-600 text-white hover:bg-amber-700`}
          >
            {busy === "resend" ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
            Újraküldés most
          </button>
          <button
            type="button"
            onClick={() => void call("stop")}
            disabled={!!busy}
            className={`${btnBase} border border-amber-300 bg-white text-amber-800 hover:bg-amber-100`}
          >
            {busy === "stop" ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Square className="w-3.5 h-3.5" />}
            Leállítás
          </button>
        </div>
      </div>
    );
  }

  // ── 2) Levél összeállítása (megerősítés) ────────────────────────────────────
  if (composing) {
    return (
      <div className="rounded-2xl border border-sky-200 bg-sky-50 p-3.5">
        <div className="flex items-center gap-2 text-[11px] font-black tracking-wide uppercase text-sky-800">
          <MailQuestion className="w-4 h-4" /> Pontos cím bekérése
        </div>
        <div className="mt-2.5 space-y-1.5">
          {(["from", "to"] as AddressField[]).map((f) => (
            <label key={f} className="flex cursor-pointer items-center gap-2 text-[12px] font-bold text-slate-800">
              <input
                type="checkbox"
                checked={picked.includes(f)}
                onChange={(e) => setPicked((prev) => (e.target.checked ? [...prev.filter((x) => x !== f), f] : prev.filter((x) => x !== f)))}
                className="h-4 w-4 rounded border-slate-300 accent-sky-600"
              />
              {FIELD_LABEL[f]}
            </label>
          ))}
        </div>
        <div className="mt-2.5 text-[12px] leading-snug text-sky-900">
          {recipients.length > 0 ? (
            <>
              A levél a cég arculatával megy ki: <b className="break-all">{recipients.join(", ")}</b>. Utána 3 óránként emlékeztető megy
              (7–21 óra között), amíg a cím nem pontos, legkésőbb az indulás előtt 2 óráig.
            </>
          ) : (
            <span className="font-bold text-rose-700">A foglaláson nincs e-mail cím – a címet telefonon kell egyeztetni.</span>
          )}
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={async () => {
              if (await call("start", picked)) setComposing(false);
            }}
            disabled={!!busy || picked.length === 0 || recipients.length === 0}
            className={`${btnBase} bg-sky-600 text-white hover:bg-sky-700`}
          >
            {busy === "start" ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
            Levél küldése
          </button>
          <button
            type="button"
            onClick={() => setComposing(false)}
            disabled={!!busy}
            className={`${btnBase} border border-slate-200 bg-white text-slate-500 hover:bg-slate-50`}
          >
            Mégse
          </button>
        </div>
      </div>
    );
  }

  const phoneHref = (booking.travelerPhone || "").replace(/[^+\d]/g, "");
  const unanswered = state?.status === "expired" && incomplete.length > 0;

  // ── 3) Hiányos cím, nincs futó bekérés ──────────────────────────────────────
  if (incomplete.length > 0) {
    return (
      <div className={`rounded-2xl border p-3.5 ${unanswered ? "border-rose-300 bg-rose-50" : "border-amber-300 bg-amber-50"}`}>
        <div className={`flex items-center gap-2 text-[11px] font-black tracking-wide uppercase ${unanswered ? "text-rose-800" : "text-amber-800"}`}>
          <AlertTriangle className="w-4 h-4" /> Hiányzik a házszám
        </div>
        <div className={`mt-1.5 text-[12px] leading-snug ${unanswered ? "text-rose-900" : "text-amber-900"}`}>
          Házszám nélküli: <b>{incomplete.map((f) => FIELD_SHORT[f]).join(" és ")}</b>. A sofőr így nem tudja, pontosan hová menjen.
        </div>
        {unanswered && (
          <div className="mt-2 text-[12px] font-bold leading-snug text-rose-800">
            Az utas {state?.sentCount || 0} levélre sem válaszolt – hívd fel telefonon
            {booking.travelerPhone && (
              <>
                :{" "}
                <a href={`tel:${phoneHref}`} className="inline-flex items-center gap-1 underline">
                  <Phone className="w-3 h-3" />
                  {booking.travelerPhone}
                </a>
              </>
            )}
            .
          </div>
        )}
        {state?.status === "stopped" && (
          <div className="mt-2 text-[11px] text-amber-700">
            Az előző bekérést {state.stoppedBy || "valaki"} leállította ({fmt(state.stoppedAt)}).
          </div>
        )}
        {!closed && (
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" onClick={openComposer} disabled={!!busy} className={`${btnBase} bg-slate-800 text-white hover:bg-slate-900`}>
              <MailQuestion className="w-3.5 h-3.5" />
              {state ? "Bekérés újra" : "Pontos cím bekérése"}
            </button>
            <button
              type="button"
              onClick={() => void call("accept", incomplete)}
              disabled={!!busy}
              title="A cím házszám nélkül is egyértelmű – ne jelezze a rendszer hiányosnak"
              className={`${btnBase} border border-slate-200 bg-white text-slate-600 hover:bg-slate-50`}
            >
              {busy === "accept" ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
              A cím így jó
            </button>
          </div>
        )}
      </div>
    );
  }

  // ── 4) Nincs hiányos cím ────────────────────────────────────────────────────
  return (
    <div className="space-y-2">
      {state?.status === "resolved" && (
        <div className="flex items-start gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-[12px] leading-snug text-emerald-900">
          <CheckCircle2 className="mt-0.5 w-4 h-4 shrink-0 text-emerald-600" />
          <span>
            <b>A pontos cím megérkezett</b> ({fmt(state.resolvedAt)}) – {VIA_LABEL[state.resolvedVia || ""] || "a cím pontos lett"}.
          </span>
        </div>
      )}
      {acceptedFields.length > 0 && (
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-slate-500">
          <span>Házszám nélkül elfogadva: {acceptedFields.map((f) => FIELD_SHORT[f]).join(" és ")}.</span>
          {!closed && (
            <button
              type="button"
              onClick={() => void call("unaccept", acceptedFields)}
              disabled={!!busy}
              className="font-bold text-slate-600 underline hover:text-slate-900 disabled:opacity-60"
            >
              Visszavonás
            </button>
          )}
        </div>
      )}
      {!closed && (
        <button
          type="button"
          onClick={openComposer}
          className="inline-flex items-center gap-1.5 text-[11px] font-bold text-slate-500 underline-offset-2 hover:text-sky-700 hover:underline"
        >
          <MailQuestion className="w-3.5 h-3.5" /> Pontosabb cím kérése az utastól
        </button>
      )}
    </div>
  );
}
