"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Loader2, Route } from "lucide-react";
import type { Booking } from "@/lib/bookings";
import { autoRouteLabel, normalizeRouteLabel, ROUTE_LABEL_MAX, ROUTE_LABEL_PRESETS } from "@/lib/route-label";

/**
 * Rövid útvonal (pl. "Db-Bp") megadása – ez jelenik meg a diszpécseri naptár csempéjén.
 * Üresen hagyva a címekből kitalált automatikus rövidítés látszik (ha van ilyen).
 */
export default function RouteLabelEditor({
  booking,
  onSaved,
  onError,
}: {
  booking: Booking;
  onSaved: (booking: Booking) => void;
  onError: (message?: string) => void;
}) {
  const saved = booking.routeLabel || "";
  const auto = autoRouteLabel(booking.fromAddress, booking.toAddress);
  const [draft, setDraft] = useState(saved);
  const [saving, setSaving] = useState(false);
  const [justSaved, setJustSaved] = useState(false);
  const focusedRef = useRef(false);

  useEffect(() => {
    if (!focusedRef.current) setDraft(saved);
  }, [saved]);

  async function save(value: string) {
    const next = normalizeRouteLabel(value);
    setDraft(next);
    if (next === saved) return;
    try {
      setSaving(true);
      const res = await fetch(`/api/bookings/${booking._id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ routeLabel: next }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.booking) throw new Error(data?.error || "Hiba");
      onSaved(data.booking);
      setJustSaved(true);
      setTimeout(() => setJustSaved(false), 1800);
    } catch (err) {
      setDraft(saved);
      onError(err instanceof Error ? err.message : undefined);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mb-6 rounded-2xl border border-slate-200 bg-slate-50/70 p-3">
      <div className="mb-2 flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider text-slate-600">
          <Route className="h-3.5 w-3.5" /> Útvonal a naptárban
        </span>
        {saving ? (
          <Loader2 className="h-3.5 w-3.5 animate-spin text-slate-500" />
        ) : justSaved ? (
          <Check className="h-3.5 w-3.5 text-emerald-600" />
        ) : null}
      </div>
      <input
        value={draft}
        maxLength={ROUTE_LABEL_MAX}
        placeholder={auto ? `Automatikus: ${auto}` : "pl. Db-Bp"}
        aria-label="Útvonal rövidítése a naptárban"
        onFocus={() => (focusedRef.current = true)}
        onBlur={() => {
          focusedRef.current = false;
          void save(draft);
        }}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            (e.target as HTMLInputElement).blur();
          } else if (e.key === "Escape") {
            setDraft(saved);
            (e.target as HTMLInputElement).blur();
          }
        }}
        className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-[14px] font-black text-slate-900 placeholder:font-semibold placeholder:text-slate-400 focus:border-slate-500 focus:outline-none focus:ring-4 focus:ring-slate-100"
      />
      <div className="mt-2 flex flex-wrap gap-1.5">
        {ROUTE_LABEL_PRESETS.map((p) => (
          <button
            key={p}
            type="button"
            disabled={saving}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => void save(p)}
            className={`rounded-lg border px-2 py-1 text-[11px] font-black transition ${
              saved === p
                ? "border-slate-800 bg-slate-800 text-white"
                : "border-slate-200 bg-white text-slate-700 hover:border-slate-400"
            }`}
          >
            {p}
          </button>
        ))}
        {saved && (
          <button
            type="button"
            disabled={saving}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => void save("")}
            className="rounded-lg px-2 py-1 text-[11px] font-bold text-slate-500 underline-offset-2 hover:underline"
          >
            Törlés{auto ? ` (vissza: ${auto})` : ""}
          </button>
        )}
      </div>
    </div>
  );
}
