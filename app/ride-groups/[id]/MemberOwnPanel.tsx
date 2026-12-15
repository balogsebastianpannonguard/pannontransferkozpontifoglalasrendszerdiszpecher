"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { CarFront, Loader2, Mail, Save, Send, UserCircle2 } from "lucide-react";
import type { Booking } from "@/lib/bookings";
import { CURRENCIES, formatPrice, normalizeCurrency } from "@/lib/currency";
import { primaryBtn, secondaryBtn } from "../ui";

export interface MemberOwnDraft {
  driverId: string;
  vehicleId: string;
  price: string;
  currency: string;
}

interface DriverOption {
  id: string;
  name: string;
  status?: string;
}

interface VehicleOption {
  id: string;
  name: string;
  plates?: string;
  seats?: number;
  condition?: string;
}

function draftOf(b: Booking): MemberOwnDraft {
  return {
    driverId: b.assignedDriverId || "",
    vehicleId: b.assignedVehicleId || "",
    price: typeof b.price === "number" ? String(b.price) : "",
    currency: normalizeCurrency(b.priceCurrency),
  };
}

const fieldClass =
  "w-full min-w-0 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-[13px] font-semibold text-slate-800 outline-none focus:border-indigo-400 focus:ring-4 focus:ring-indigo-100 disabled:bg-slate-50 disabled:text-slate-500";
const smallLabel = "mb-1 block text-[9.5px] font-black uppercase tracking-wider text-slate-500";

/**
 * Egy út SAJÁT sofőrje, autója és ára a közös fuvaron belül. A kiküldés sofőrönként történik:
 * egy sofőr mindig egyetlen e-mailt kap a fuvarban nála lévő összes útról.
 * A csoportos kiosztás, a közös ár és az összesítő kiküldés ettől függetlenül ugyanúgy működik.
 */
export default function MemberOwnPanel({
  booking,
  drivers,
  vehicles,
  readOnly,
  individual,
  locked,
  saving,
  sendingDriver,
  sendingPassenger,
  driverTripCount,
  onSave,
  onSendDriver,
  onSendPassenger,
}: {
  booking: Booking;
  drivers: DriverOption[];
  vehicles: VehicleOption[];
  readOnly: boolean;
  /** Az út külön (nem a csoport sofőrjéhez) van kiosztva. */
  individual: boolean;
  locked: boolean;
  saving: boolean;
  sendingDriver: boolean;
  sendingPassenger: boolean;
  /** Hány útja van ennek az útnak a sofőrjénél a fuvarban – ezekről EGY e-mailt kap. */
  driverTripCount: number;
  onSave: (draft: MemberOwnDraft) => Promise<boolean>;
  onSendDriver: () => void;
  onSendPassenger: () => void;
}) {
  const saved = useMemo(() => draftOf(booking), [booking]);
  const savedKey = JSON.stringify(saved);
  const [draft, setDraft] = useState<MemberOwnDraft>(saved);
  const lastSavedKey = useRef(savedKey);
  useEffect(() => {
    // A szerverről friss adat jött (mentés, csoportos kiosztás, közös ár): a mezők ehhez igazodnak.
    if (lastSavedKey.current !== savedKey) {
      lastSavedKey.current = savedKey;
      setDraft(saved);
    }
  }, [saved, savedKey]);

  const closed = booking.status === "cancelled" || booking.status === "completed";
  const disabled = readOnly || locked || booking.status === "cancelled";
  const assignDisabled = disabled || closed;
  const assignmentDirty = draft.driverId !== saved.driverId || draft.vehicleId !== saved.vehicleId;
  const priceDirty = draft.price.trim() !== saved.price || draft.currency !== saved.currency;
  const dirty = assignmentDirty || priceDirty;
  const hasPrice = typeof booking.price === "number";

  // A listában már nem szereplő (pl. törölt/inaktivált) sofőr vagy autó is látszódjon, ha épp ez van kiosztva.
  const driverMissing = !!saved.driverId && !drivers.some((d) => d.id === saved.driverId);
  const vehicleMissing = !!saved.vehicleId && !vehicles.some((v) => v.id === saved.vehicleId);

  return (
    <div className="mt-3 rounded-xl border border-indigo-100 bg-indigo-50/40 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[9.5px] font-black uppercase tracking-wider text-indigo-700">Sofőr, autó és ár ehhez az úthoz</span>
        <span className="flex flex-wrap items-center gap-1.5">
          {individual && (
            <span className="rounded-full border border-indigo-200 bg-white px-2 py-0.5 text-[9.5px] font-black uppercase tracking-wider text-indigo-700">
              Külön kiosztva
            </span>
          )}
          {booking.passengerNotified && (
            <span className="rounded-full border border-sky-200 bg-sky-50 px-2 py-0.5 text-[9.5px] font-black uppercase tracking-wider text-sky-700">
              Utas értesítve
            </span>
          )}
        </span>
      </div>

      <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[12.5px] font-bold text-slate-700">
        <span className="inline-flex items-center gap-1">
          <UserCircle2 className="h-3.5 w-3.5 text-indigo-600" />
          {booking.assignedDriverName || <span className="italic text-slate-400">Nincs sofőr</span>}
        </span>
        <span className="inline-flex items-center gap-1">
          <CarFront className="h-3.5 w-3.5 text-emerald-600" />
          {booking.assignedVehicleName || <span className="italic text-slate-400">Nincs autó</span>}
        </span>
        <span className="font-black text-slate-900">
          {hasPrice ? formatPrice(booking.price, booking.priceCurrency) : <span className="italic font-bold text-slate-400">Nincs ár</span>}
        </span>
      </div>

      {!readOnly && booking.status !== "cancelled" && (
        <>
          <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
            <label className="block min-w-0">
              <span className={smallLabel}>Sofőr</span>
              <select
                value={draft.driverId}
                disabled={assignDisabled}
                onChange={(e) => setDraft((d) => ({ ...d, driverId: e.target.value }))}
                className={fieldClass}
              >
                <option value="">Nincs sofőr</option>
                {driverMissing && <option value={saved.driverId}>{booking.assignedDriverName || "Jelenlegi sofőr"}</option>}
                {drivers.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                    {d.status === "on_leave" ? " (szabadságon)" : d.status === "inactive" ? " (inaktív)" : d.status === "on_route" ? " (úton)" : ""}
                  </option>
                ))}
              </select>
            </label>
            <label className="block min-w-0">
              <span className={smallLabel}>Autó</span>
              <select
                value={draft.vehicleId}
                disabled={assignDisabled}
                onChange={(e) => setDraft((d) => ({ ...d, vehicleId: e.target.value }))}
                className={fieldClass}
              >
                <option value="">Nincs autó</option>
                {vehicleMissing && <option value={saved.vehicleId}>{booking.assignedVehicleName || "Jelenlegi autó"}</option>}
                {vehicles.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name}
                    {v.plates ? ` · ${v.plates}` : ""}
                    {typeof v.seats === "number" ? ` · ${v.seats} hely` : ""}
                    {v.condition === "not_working" ? " (szervizben)" : ""}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="mt-2 flex flex-wrap items-end gap-2">
            <label className="block w-[150px]">
              <span className={smallLabel}>Ár</span>
              <input
                type="text"
                inputMode="numeric"
                value={draft.price}
                disabled={disabled}
                placeholder="pl. 45000"
                onChange={(e) => setDraft((d) => ({ ...d, price: e.target.value.replace(/[^\d.,\s]/g, "") }))}
                className={`${fieldClass} text-right font-mono font-black tabular-nums`}
              />
            </label>
            <label className="block w-[92px]">
              <span className={smallLabel}>Pénznem</span>
              <select
                value={draft.currency}
                disabled={disabled}
                onChange={(e) => setDraft((d) => ({ ...d, currency: e.target.value }))}
                className={fieldClass}
              >
                {CURRENCIES.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.value}
                  </option>
                ))}
              </select>
            </label>
            {dirty && (
              <>
                <button type="button" onClick={() => void onSave(draft)} disabled={locked} className={`${primaryBtn} px-3 py-2`}>
                  {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />} Mentés
                </button>
                <button type="button" onClick={() => setDraft(saved)} disabled={locked} className={`${secondaryBtn} px-3 py-2`}>
                  Mégse
                </button>
              </>
            )}
          </div>

          <div className="mt-2.5 flex flex-wrap items-center gap-2 border-t border-indigo-100 pt-2.5">
            <button
              type="button"
              onClick={onSendDriver}
              disabled={locked || dirty || !booking.assignedDriverId}
              title={
                dirty
                  ? "Előbb mentsd a módosítást"
                  : !booking.assignedDriverId
                    ? "Előbb rendelj sofőrt és autót ehhez az úthoz"
                    : driverTripCount > 1
                      ? `${booking.assignedDriverName || "A sofőr"} EGY e-mailt kap a nála lévő ${driverTripCount} útról`
                      : "A sofőr egy e-mailt kap erről az útról"
              }
              className={`${primaryBtn} px-3 py-2`}
            >
              {sendingDriver ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
              {booking.driverNotified ? "Újraküldés a sofőrnek" : "Kiküldés a sofőrnek"}
              {driverTripCount > 1 ? ` (${driverTripCount} út, 1 e-mail)` : ""}
            </button>
            <button
              type="button"
              onClick={onSendPassenger}
              disabled={locked || dirty}
              title={dirty ? "Előbb mentsd a módosítást" : "Véglegesítés: az utas értesítése erről az útról"}
              className={`${secondaryBtn} px-3 py-2`}
            >
              {sendingPassenger ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Mail className="h-3.5 w-3.5" />}
              {booking.passengerNotified ? "Utas újraértesítése" : "Kiküldés az utasnak"}
            </button>
          </div>
        </>
      )}
    </div>
  );
}
