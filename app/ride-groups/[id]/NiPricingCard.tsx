"use client";

import { Loader2, RefreshCw, User } from "lucide-react";
import { formatPrice } from "@/lib/currency";
import { NI_PRICE_STATUS_HINT, niSizeBandLabel, type NiPriceRow } from "@/lib/ni-pricing-shared";
import { cardClass, labelClass, secondaryBtn } from "../ui";

/**
 * NI fejenkénti árak a közös fuvarban. A rendszer minden változáskor (út be/ki, lemondás, utasszám) magától
 * átvezeti őket; ez a kártya megmutatja az alapját, és ha valamit a partnerportálon módosítottak, egy gombbal frissít.
 */
export default function NiPricingCard({
  rows,
  kind,
  readOnly,
  busy,
  onSync,
}: {
  rows: NiPriceRow[];
  kind: "shared" | "chain";
  readOnly: boolean;
  busy: string | null;
  onSync: () => void;
}) {
  if (rows.length === 0) return null;
  const pending = rows.filter((r) => r.status === "update");
  const carPax = rows.find((r) => r.status !== "vip" && r.status !== "closed")?.carPax;

  return (
    <section className={`${cardClass} p-5`}>
      <div className={`${labelClass} mb-1 flex items-center gap-1.5`}>
        <User className="h-3.5 w-3.5" /> NI · fejenkénti árak
      </div>
      <p className="mb-3 text-[12px] font-medium leading-snug text-slate-500">
        {kind === "shared" && carPax
          ? `Az autóban ${carPax} NI-s utas ül → ${niSizeBandLabel(carPax)}-s fejenkénti tarifa. `
          : "Összekötött utak: minden NI-út a saját létszáma szerint fizet. "}
        Ha valaki csatlakozik vagy lemond, a rendszer magától átírja az árakat.
      </p>
      <ul className="space-y-1.5">
        {rows.map((r) => (
          <li key={r.bookingId} className="rounded-xl bg-slate-50 px-3 py-2 text-[12px]">
            <div className="flex items-center gap-2">
              <span className="min-w-0 flex-1 truncate font-bold text-slate-800">
                {r.travelerName || `#${r.bookingCode}`} · {r.travelers} fő
              </span>
              <span className="shrink-0 font-black tabular-nums text-slate-900">{formatPrice(r.current, "HUF") || "nincs ár"}</span>
            </div>
            <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[11px] font-semibold text-slate-500">
              {r.routeLabel && <span>{r.routeLabel}</span>}
              {r.perPerson !== null && (
                <span>
                  {formatPrice(r.perPerson, "HUF")}/fő × {r.travelers}
                </span>
              )}
              <span
                className={
                  r.status === "ok"
                    ? "text-emerald-700"
                    : r.status === "update"
                      ? "font-black text-amber-700"
                      : "text-slate-400"
                }
              >
                {r.status === "update" && r.expected !== null
                  ? `frissítendő → ${formatPrice(r.expected, "HUF")}`
                  : r.status === "manual" && r.expected !== null
                    ? `kézi ár (tarifa szerint ${formatPrice(r.expected, "HUF")})`
                    : NI_PRICE_STATUS_HINT[r.status]}
              </span>
            </div>
          </li>
        ))}
      </ul>
      {!readOnly && pending.length > 0 && (
        <button onClick={onSync} disabled={busy !== null} className={`${secondaryBtn} mt-3 w-full`}>
          {busy === "ni_sync" ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />} NI árak frissítése ({pending.length})
        </button>
      )}
      <p className="mt-2 text-[11px] font-medium leading-snug text-slate-400">
        A kézzel beírt egyedi árakat és a VIP (fix autóár) utakat a rendszer nem írja át.
      </p>
    </section>
  );
}
