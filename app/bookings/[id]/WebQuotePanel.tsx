"use client";

import { useEffect, useState } from "react";
import type { Booking } from "@/lib/bookings";
import { webKindLabel } from "@/lib/partner-meta";

type Mode = null | "quote" | "final" | "reject" | "email";

const STEP_BASE = "flex-1 min-w-[150px] rounded-xl border px-3 py-2.5";

/**
 * A pannontransfer.eu weboldalról érkezett foglalás folyamata a foglalás oldalán:
 * ár kiküldése → az ügyfél elfogadja / elutasítja → végleges visszaigazolás a sofőr adataival.
 * A levelek a weboldal saját sablonjaival, a weboldal feladójától mennek ki.
 */
export default function WebQuotePanel({
  booking,
  onChanged,
  notify,
}: {
  booking: Booking;
  onChanged: () => void | Promise<void>;
  notify: (type: "success" | "error", title: string, message?: string) => void;
}) {
  const [mode, setMode] = useState<Mode>(null);
  const [busy, setBusy] = useState(false);
  const [price, setPrice] = useState("");
  const [reason, setReason] = useState("");
  const [driverPhone, setDriverPhone] = useState("");
  const [licensePlate, setLicensePlate] = useState("");
  const [pickupDate, setPickupDate] = useState("");
  const [pickupTime, setPickupTime] = useState("");
  const [pickupAddress, setPickupAddress] = useState("");
  const [emailHtml, setEmailHtml] = useState<string | null>(null);

  const webId = booking.webBookingId || "";
  const kind = booking.webKind || "transfer";
  const quote = booking.webQuote?.status;
  const quotePrice = booking.webQuote?.price || "";
  const finalSent = Boolean(booking.webFinalConfirmationSentAt);
  const closed = quote === "admin_rejected";

  useEffect(() => {
    if (!mode) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !busy) setMode(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mode, busy]);

  async function post(path: string, body: Record<string, unknown>, okTitle: string, okMessage: string) {
    setBusy(true);
    try {
      const res = await fetch(`/api/web-bookings/${path}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bookingId: webId, ...body }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        notify("error", "Nem sikerült", data?.error || "A művelet nem sikerült, próbáld újra.");
        return;
      }
      setMode(null);
      notify("success", okTitle, okMessage);
      await onChanged();
    } catch {
      notify("error", "Hálózati hiba", "A művelet nem sikerült, próbáld újra.");
    } finally {
      setBusy(false);
    }
  }

  async function openFinal() {
    setDriverPhone(booking.webDriver?.phone || "");
    setLicensePlate(booking.webDriver?.licensePlate || "");
    setPickupDate(booking.pickupDate || "");
    setPickupTime(booking.pickupTime || "");
    setPickupAddress(booking.fromAddress || "");
    setMode("final");
    try {
      const res = await fetch(`/api/web-bookings/driver?id=${encodeURIComponent(String(booking._id || ""))}`);
      const data = await res.json().catch(() => null);
      if (data?.driverPhone) setDriverPhone((prev) => prev || data.driverPhone);
      if (data?.licensePlate) setLicensePlate((prev) => prev || data.licensePlate);
    } catch {}
  }

  async function openEmail(type: "customer" | "admin") {
    setEmailHtml(null);
    setMode("email");
    try {
      const res = await fetch(
        `/api/web-bookings/email?id=${encodeURIComponent(webId)}&type=${type}${kind === "car-rental" ? "&kind=car-rental" : ""}`
      );
      const data = await res.json().catch(() => null);
      if (res.ok && data?.html) setEmailHtml(data.html);
      else {
        setMode(null);
        notify("error", "Nincs e-mail", data?.error || "Ehhez a foglaláshoz nincs eltárolt e-mail.");
      }
    } catch {
      setMode(null);
      notify("error", "Hálózati hiba");
    }
  }

  const stepState = (n: 1 | 2 | 3): "done" | "active" | "todo" | "bad" => {
    if (closed) return "bad";
    if (n === 1) return quote ? "done" : "active";
    if (n === 2) return quote === "accepted" ? "done" : quote === "rejected" ? "bad" : quote === "sent" ? "active" : "todo";
    return finalSent ? "done" : quote === "accepted" ? "active" : "todo";
  };
  const stepClass = (s: ReturnType<typeof stepState>) =>
    s === "done"
      ? "border-emerald-400/50 bg-emerald-400/10"
      : s === "active"
        ? "border-[#F5C518] bg-[#F5C518]/15"
        : s === "bad"
          ? "border-rose-400/50 bg-rose-400/10"
          : "border-white/10 bg-white/5 opacity-60";
  const stepMark = (s: ReturnType<typeof stepState>, n: number) => (s === "done" ? "✓" : s === "bad" ? "✕" : String(n));

  const btn = "inline-flex items-center justify-center rounded-xl px-4 py-2.5 text-[11px] font-black uppercase tracking-wider transition-colors disabled:opacity-50";
  const input = "w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-[14px] font-semibold text-slate-900 outline-none focus:border-[#0B3FA8] focus:ring-2 focus:ring-[#0B3FA8]/15";
  const label = "mb-1.5 block text-[10.5px] font-black uppercase tracking-widest text-slate-500";

  return (
    <div className="mt-6 relative overflow-hidden rounded-2xl border border-[#F5C518]/50 bg-gradient-to-r from-[#0B1A2A] via-[#112A44] to-[#0B1A2A] px-5 py-4 text-white shadow-lg">
      <div className="absolute inset-y-0 left-0 w-1.5 bg-[#F5C518]" aria-hidden />
      <div className="flex flex-wrap items-center gap-2">
        <span className="inline-flex items-center rounded-md bg-[#F5C518] px-2 py-0.5 text-[10px] font-black uppercase tracking-widest text-[#0B1A2A]">
          {webKindLabel(booking)}
        </span>
        <span className="text-[13px] font-extrabold">A pannontransfer.eu weboldalról érkezett foglalás</span>
        <a href="/web-bookings" className="ml-auto text-[11px] font-bold text-white/70 underline underline-offset-2 hover:text-white">
          Összes weboldalas foglalás →
        </a>
      </div>

      {kind === "car-rental" && (
        <p className="mt-2 text-[12.5px] font-medium text-white/80">
          Autóbérlés: {booking.webRental?.carName || "bérautó"}
          {booking.webRental?.licensePlate ? ` (${booking.webRental.licensePlate})` : ""} · {booking.webRental?.startDate || booking.pickupDate} →{" "}
          {booking.webRental?.endDate || "?"}
          {booking.webRental?.days ? ` (${booking.webRental.days} nap)` : ""}
        </p>
      )}
      {kind === "last-minute" && (
        <p className="mt-2 text-[12.5px] font-medium text-white/80">Last minute jelentkezés – az időpontot egyeztetni kell az ügyféllel.</p>
      )}

      {kind === "transfer" && (
        <>
          <div className="mt-3 flex flex-wrap gap-2">
            {(
              [
                [1, "Árajánlat", quote ? `Kiküldve: ${quotePrice || "-"}` : "Még nincs kiküldve"],
                [
                  2,
                  "Ügyfél válasza",
                  quote === "accepted"
                    ? "Elfogadta"
                    : quote === "rejected"
                      ? "Elutasította – új ár küldhető"
                      : quote === "sent"
                        ? "Válaszra várunk"
                        : "—",
                ],
                [3, "Végleges visszaigazolás", finalSent ? "Elküldve a sofőr adataival" : quote === "accepted" ? "Küldhető" : "—"],
              ] as Array<[1 | 2 | 3, string, string]>
            ).map(([n, title, text]) => {
              const s = stepState(n);
              return (
                <div key={n} className={`${STEP_BASE} ${stepClass(s)}`}>
                  <div className="flex items-center gap-2">
                    <span className="flex h-5 w-5 items-center justify-center rounded-full bg-white/15 text-[10px] font-black">{stepMark(s, n)}</span>
                    <span className="text-[10.5px] font-black uppercase tracking-widest">{title}</span>
                  </div>
                  <div className="mt-1 text-[12px] font-semibold text-white/80">{closed ? "Elutasítva / lemondva" : text}</div>
                </div>
              );
            })}
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-2">
            {!closed && (!quote || quote === "rejected") && (
              <button
                type="button"
                className={`${btn} bg-amber-500 text-white hover:bg-amber-600`}
                onClick={() => {
                  setPrice(quotePrice);
                  setMode("quote");
                }}
              >
                Ár kiküldése
              </button>
            )}
            {!closed && quote === "accepted" && !finalSent && (
              <button type="button" className={`${btn} bg-emerald-500 text-white hover:bg-emerald-600`} onClick={openFinal}>
                Véglegesítés (sofőr adatok)
              </button>
            )}
            {!closed && (
              <button
                type="button"
                className={`${btn} ${!quote || quote === "rejected" ? "bg-rose-500 text-white hover:bg-rose-600" : "border border-rose-300/60 text-rose-200 hover:bg-rose-500/20"}`}
                onClick={() => {
                  setReason("");
                  setMode("reject");
                }}
              >
                {quote && quote !== "rejected" ? "Foglalás lemondása" : "Elutasítás"}
              </button>
            )}
            <button type="button" className={`${btn} bg-white/10 text-white hover:bg-white/20`} onClick={() => openEmail("customer")}>
              Ügyfél e-mail
            </button>
            <button type="button" className={`${btn} bg-white/10 text-white hover:bg-white/20`} onClick={() => openEmail("admin")}>
              Admin e-mail
            </button>
          </div>
        </>
      )}

      {kind === "car-rental" && (
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" className={`${btn} bg-white/10 text-white hover:bg-white/20`} onClick={() => openEmail("customer")}>
            Ügyfél e-mail
          </button>
          <button type="button" className={`${btn} bg-white/10 text-white hover:bg-white/20`} onClick={() => openEmail("admin")}>
            Admin e-mail
          </button>
        </div>
      )}

      {mode && (
        <div
          className="fixed inset-0 z-[200] flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-sm"
          onClick={() => !busy && setMode(null)}
        >
          <div
            className={`w-full ${mode === "email" ? "max-w-3xl" : "max-w-md"} max-h-[90vh] overflow-y-auto rounded-3xl bg-white p-6 text-slate-900 shadow-2xl`}
            onClick={(e) => e.stopPropagation()}
          >
            {mode === "quote" && (
              <>
                <h3 className="text-[18px] font-black">Árajánlat küldése</h3>
                <p className="mt-1 text-[13px] font-medium text-slate-500">
                  {booking.travelerName} ({booking.travelerEmail || booking.userEmail}) e-mailt kap az árral, amelyet egy kattintással elfogadhat vagy elutasíthat.
                </p>
                <label className={`${label} mt-4`}>Ár (pl. 45.000 Ft vagy 120 EUR)</label>
                <input className={input} value={price} onChange={(e) => setPrice(e.target.value)} placeholder="45.000 Ft" autoFocus />
                <div className="mt-5 flex justify-end gap-2">
                  <button type="button" className={`${btn} bg-slate-100 text-slate-700 hover:bg-slate-200`} disabled={busy} onClick={() => setMode(null)}>
                    Mégse
                  </button>
                  <button
                    type="button"
                    className={`${btn} bg-amber-500 text-white hover:bg-amber-600`}
                    disabled={busy || !price.trim()}
                    onClick={() => post("quote", { price: price.trim() }, "Árajánlat elküldve", "Az ügyfél e-mailben megkapta az árat.")}
                  >
                    {busy ? "Küldés…" : "Ár kiküldése"}
                  </button>
                </div>
              </>
            )}
            {mode === "final" && (
              <>
                <h3 className="text-[18px] font-black">Végleges visszaigazolás</h3>
                <p className="mt-1 text-[13px] font-medium text-slate-500">
                  Az ügyfél megkapja a sofőr telefonszámát, a rendszámot és a felvétel pontos adatait. A foglalás „Értesítve” státuszba kerül.
                </p>
                <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className={label}>Sofőr telefonszáma</label>
                    <input className={input} value={driverPhone} onChange={(e) => setDriverPhone(e.target.value)} placeholder="+36 30 …" />
                  </div>
                  <div>
                    <label className={label}>Rendszám</label>
                    <input className={input} value={licensePlate} onChange={(e) => setLicensePlate(e.target.value)} placeholder="ABC-123" />
                  </div>
                  <div>
                    <label className={label}>Felvétel dátuma</label>
                    <input type="date" className={input} value={pickupDate} onChange={(e) => setPickupDate(e.target.value)} />
                  </div>
                  <div>
                    <label className={label}>Felvétel ideje</label>
                    <input type="time" className={input} value={pickupTime} onChange={(e) => setPickupTime(e.target.value)} />
                  </div>
                  <div className="sm:col-span-2">
                    <label className={label}>Felvétel helye</label>
                    <input className={input} value={pickupAddress} onChange={(e) => setPickupAddress(e.target.value)} />
                  </div>
                </div>
                <div className="mt-5 flex justify-end gap-2">
                  <button type="button" className={`${btn} bg-slate-100 text-slate-700 hover:bg-slate-200`} disabled={busy} onClick={() => setMode(null)}>
                    Mégse
                  </button>
                  <button
                    type="button"
                    className={`${btn} bg-emerald-500 text-white hover:bg-emerald-600`}
                    disabled={busy || !driverPhone.trim() || !licensePlate.trim() || !pickupDate || !pickupTime || !pickupAddress.trim()}
                    onClick={() =>
                      post(
                        "final-confirmation",
                        {
                          driverPhone: driverPhone.trim(),
                          licensePlate: licensePlate.trim(),
                          pickupDate,
                          pickupTime,
                          pickupAddress: pickupAddress.trim(),
                        },
                        "Visszaigazolás elküldve",
                        "Az ügyfél megkapta a sofőr adatait."
                      )
                    }
                  >
                    {busy ? "Küldés…" : "Visszaigazolás küldése"}
                  </button>
                </div>
              </>
            )}
            {mode === "reject" && (
              <>
                <h3 className="text-[18px] font-black">{quote && quote !== "rejected" ? "Foglalás lemondása" : "Foglalás elutasítása"}</h3>
                <p className="mt-1 text-[13px] font-medium text-slate-500">
                  Az indoklás szerepelni fog az ügyfélnek küldött e-mailben. A foglalás „Lemondott” státuszba kerül.
                </p>
                <label className={`${label} mt-4`}>Indoklás (az ügyfél látni fogja)</label>
                <textarea className={`${input} min-h-[110px]`} value={reason} onChange={(e) => setReason(e.target.value)} autoFocus />
                <div className="mt-5 flex justify-end gap-2">
                  <button type="button" className={`${btn} bg-slate-100 text-slate-700 hover:bg-slate-200`} disabled={busy} onClick={() => setMode(null)}>
                    Mégse
                  </button>
                  <button
                    type="button"
                    className={`${btn} bg-rose-500 text-white hover:bg-rose-600`}
                    disabled={busy || !reason.trim()}
                    onClick={() => post("rejection", { reason: reason.trim() }, "Elküldve", "Az ügyfél e-mailben értesítést kapott.")}
                  >
                    {busy ? "Küldés…" : "E-mail küldése"}
                  </button>
                </div>
              </>
            )}
            {mode === "email" && (
              <>
                <div className="flex items-center justify-between">
                  <h3 className="text-[18px] font-black">Kiküldött e-mail</h3>
                  <button type="button" className={`${btn} bg-slate-100 text-slate-700 hover:bg-slate-200`} onClick={() => setMode(null)}>
                    Bezárás
                  </button>
                </div>
                {emailHtml ? (
                  <iframe title="E-mail előnézet" sandbox="" srcDoc={emailHtml} className="mt-4 h-[65vh] w-full rounded-2xl border border-slate-200 bg-white" />
                ) : (
                  <p className="mt-6 text-[13px] font-semibold text-slate-500">Betöltés…</p>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
