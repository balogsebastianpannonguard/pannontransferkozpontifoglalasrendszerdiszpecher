"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  CarFront,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  ExternalLink,
  History,
  Link2,
  Loader2,
  Luggage,
  Phone,
  Plus,
  Route,
  Save,
  Send,
  Split,
  StickyNote,
  Trash2,
  UserCircle2,
  Users2,
} from "lucide-react";
import type { Booking } from "@/lib/bookings";
import type { ExtraPickup } from "@/lib/passengers";
import { getStatusDisplay } from "@/lib/booking-status";
import {
  perPersonMembers,
  RIDE_GROUP_KIND_HINT,
  RIDE_GROUP_KIND_LABEL,
  sumPricesByCurrency,
  type DriverBatch,
  type ExternalConflict,
  type GroupWarning,
  type RideGroup,
  type RideGroupKind,
  type SharedPriceState,
  type SharedPriceSuggestion,
} from "@/lib/ride-groups-shared";
import { formatPrice } from "@/lib/currency";
import SharedPriceCard from "./SharedPriceCard";
import NiPricingCard from "./NiPricingCard";
import MemberOwnPanel, { type MemberOwnDraft } from "./MemberOwnPanel";
import type { NiPriceRow } from "@/lib/ni-pricing-shared";
import {
  cardClass,
  dangerBtn,
  formatHuDay,
  formatPriceTotals,
  formatTs,
  GroupCodeChip,
  inputClass,
  KindBadge,
  labelClass,
  Modal,
  PageShell,
  primaryBtn,
  secondaryBtn,
  shiftDay,
  Toasts,
  useToasts,
  WarningList,
} from "../ui";

export interface DriverOption {
  id: string;
  name: string;
  status?: string;
  phone?: string;
}

export interface VehicleOption {
  id: string;
  name: string;
  plates?: string;
  seats?: number;
  condition?: string;
  type?: string;
}

interface View {
  group: RideGroup;
  bookings: (Booking | null)[];
  warnings: GroupWarning[];
  conflicts: ExternalConflict[];
  changedSinceNotify: boolean;
  sharedPriceState: SharedPriceState | null;
  sharedPriceSuggestion?: SharedPriceSuggestion | null;
  niPricing?: NiPriceRow[];
  driverBatches?: DriverBatch[];
  unassignedCodes?: string[];
}

interface ActionErrorData {
  error?: string;
  warnings?: GroupWarning[];
}

class ActionError extends Error {
  status: number;
  data: ActionErrorData;
  constructor(status: number, message: string, data: ActionErrorData) {
    super(message);
    this.status = status;
    this.data = data;
  }
}

const HISTORY_LABEL: Record<string, string> = {
  created: "Létrehozva",
  members_added: "Út hozzáadva",
  member_removed: "Út kivéve",
  reordered: "Sorrend módosítva",
  time_changed: "Időpont módosítva",
  stops_changed: "Felvételi pontok módosítva",
  note: "Megjegyzés",
  kind: "Típus módosítva",
  assigned: "Sofőr és autó kiosztva",
  unassigned: "Kiosztás visszavonva",
  driver_notified: "Kiküldve a sofőrnek",
  dissolved: "Szétbontva",
  shared_price: "Közös ár",
  shared_price_off: "Közös ár kikapcsolva",
  ni_prices: "NI árak frissítve",
  member_assigned: "Külön kiosztva (egy út)",
  member_unassigned: "Egy út kiosztása visszavonva",
  member_price: "Egy út ára beírva",
  member_driver_notified: "Kiküldve a sofőrnek (egy út)",
  member_passenger_notified: "Kiküldve az utasnak",
};

interface StopsDraft {
  passengerTimes: Record<number, string>;
  extras: Array<{ address: string; time: string; note: string }>;
}

function stopsDraftOf(b: Booking): StopsDraft {
  const passengerTimes: Record<number, string> = {};
  (b.additionalPassengers || []).forEach((p, i) => {
    if (p.pickupAddress) passengerTimes[i] = p.pickupTime || "";
  });
  return {
    passengerTimes,
    extras: (b.extraPickups || []).map((e: ExtraPickup) => ({ address: e.address, time: e.time || "", note: e.note || "" })),
  };
}

const stopTimeInput =
  "w-[96px] shrink-0 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-center font-mono text-sm font-black tabular-nums text-indigo-700 outline-none focus:border-indigo-400 focus:ring-4 focus:ring-indigo-100 disabled:bg-slate-50";
const stopTextInput =
  "min-w-0 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[13px] font-semibold text-slate-800 outline-none placeholder:font-medium placeholder:text-slate-400 focus:border-indigo-400 focus:ring-4 focus:ring-indigo-100 disabled:bg-slate-50";

/**
 * Egy foglalás további felvételi pontjai a közös fuvarban: az utasok saját felvételi címei (csak az idő adható meg)
 * és a diszpécser által felvett további címek. A sofőr levelében az összes cím időrendben jelenik meg.
 */
function MemberStops({
  booking,
  readOnly,
  saving,
  locked,
  onSave,
}: {
  booking: Booking;
  readOnly: boolean;
  saving: boolean;
  locked: boolean;
  onSave: (draft: StopsDraft) => Promise<boolean>;
}) {
  const saved = useMemo(() => stopsDraftOf(booking), [booking]);
  const [draft, setDraft] = useState<StopsDraft>(saved);
  const savedKey = JSON.stringify(saved);
  const lastSavedKey = useRef(savedKey);
  useEffect(() => {
    // A szerverről friss adat jött (mentés vagy frissítés után): a szerkesztő ehhez igazodik.
    if (lastSavedKey.current !== savedKey) {
      lastSavedKey.current = savedKey;
      setDraft(saved);
    }
  }, [saved, savedKey]);

  const passengerStops = (booking.additionalPassengers || [])
    .map((p, i) => ({ p, i }))
    .filter((x) => !!x.p.pickupAddress);
  const dirty = JSON.stringify(draft) !== savedKey;
  if (readOnly && passengerStops.length === 0 && draft.extras.length === 0) return null;

  const setExtra = (index: number, patch: Partial<StopsDraft["extras"][number]>) =>
    setDraft((d) => ({ ...d, extras: d.extras.map((e, i) => (i === index ? { ...e, ...patch } : e)) }));

  return (
    <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[9.5px] font-black uppercase tracking-wider text-slate-500">További felvételi pontok</span>
        {!readOnly && (
          <button
            type="button"
            onClick={() => setDraft((d) => ({ ...d, extras: [...d.extras, { address: "", time: "", note: "" }] }))}
            disabled={locked || draft.extras.length >= 20}
            className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[12px] font-black text-indigo-600 hover:bg-indigo-50 disabled:opacity-40"
          >
            <Plus className="h-3.5 w-3.5" /> Felvételi pont
          </button>
        )}
      </div>

      {passengerStops.length === 0 && draft.extras.length === 0 && (
        <p className="mt-1 text-[12px] font-semibold text-slate-500">
          Ha ebből a foglalásból több címről kell felvenni az utasokat, itt add meg a többi címet a saját idejével. A fenti idő az első
          címre („Honnan”) vonatkozik.
        </p>
      )}

      <div className="mt-2 space-y-2">
        {passengerStops.map(({ p, i }) => (
          <div key={`p-${i}`} className="flex items-center gap-2">
            <input
              type="time"
              aria-label={`Felvételi idő – ${p.name}`}
              value={draft.passengerTimes[i] ?? ""}
              disabled={readOnly || locked}
              onChange={(e) => setDraft((d) => ({ ...d, passengerTimes: { ...d.passengerTimes, [i]: e.target.value } }))}
              className={stopTimeInput}
            />
            <div className="min-w-0 flex-1 text-[13px] font-semibold text-slate-700">
              <div className="break-words">{p.pickupAddress}</div>
              <div className="text-[11.5px] font-bold text-slate-500">{p.name} · a megrendelő adta meg</div>
            </div>
          </div>
        ))}
        {draft.extras.map((e, i) => (
          <div key={`e-${i}`} className="flex flex-wrap items-center gap-2 sm:flex-nowrap">
            <input
              type="time"
              aria-label="Felvételi idő"
              value={e.time}
              disabled={readOnly || locked}
              onChange={(ev) => setExtra(i, { time: ev.target.value })}
              className={stopTimeInput}
            />
            <input
              type="text"
              aria-label="Felvételi cím"
              placeholder="Felvételi cím"
              value={e.address}
              maxLength={500}
              disabled={readOnly || locked}
              onChange={(ev) => setExtra(i, { address: ev.target.value })}
              className={`${stopTextInput} flex-[2] basis-40`}
            />
            <input
              type="text"
              aria-label="Kit kell felvenni"
              placeholder="Kit kell felvenni (nem kötelező)"
              value={e.note}
              maxLength={300}
              disabled={readOnly || locked}
              onChange={(ev) => setExtra(i, { note: ev.target.value })}
              className={`${stopTextInput} flex-1 basis-32`}
            />
            {!readOnly && (
              <button
                type="button"
                onClick={() => setDraft((d) => ({ ...d, extras: d.extras.filter((_, x) => x !== i) }))}
                disabled={locked}
                className="shrink-0 rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-40"
                title="Felvételi pont törlése"
                aria-label="Felvételi pont törlése"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            )}
          </div>
        ))}
      </div>

      {dirty && !readOnly && (
        <div className="mt-2.5 flex items-center gap-2">
          <button type="button" onClick={() => void onSave(draft)} disabled={locked} className={`${primaryBtn} px-3 py-1.5`}>
            {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />} Felvételi pontok mentése
          </button>
          <button type="button" onClick={() => setDraft(saved)} disabled={locked} className={`${secondaryBtn} px-3 py-1.5`}>
            Mégse
          </button>
        </div>
      )}
    </div>
  );
}

function sortKey(b: Pick<Booking, "pickupDate" | "pickupTime">) {
  return `${b.pickupDate || "9999-99-99"} ${b.pickupTime || "99:99"}`;
}

export default function RideGroupDetailClient({
  initialView,
  drivers,
  vehicles,
  viewerName,
  justCreated,
}: {
  initialView: View;
  drivers: DriverOption[];
  vehicles: VehicleOption[];
  viewerName: string;
  justCreated: "created" | "joined" | null;
}) {
  const router = useRouter();
  const toasts = useToasts();
  const [view, setView] = useState<View>(initialView);
  const { group, bookings, warnings } = view;
  const groupId = String(group._id);
  const readOnly = group.status !== "active";
  const [busy, setBusy] = useState<string | null>(null);

  // Kiosztás
  const [driverId, setDriverId] = useState(group.driverId || "");
  const [vehicleId, setVehicleId] = useState(group.vehicleId || "");
  // Előnézet: a kulcs mutatja, melyik sofőr/autó párosra vonatkozik.
  const [previewResult, setPreviewResult] = useState<{ key: string; warnings: GroupWarning[] } | null>(null);
  const [ackWarnings, setAckWarnings] = useState<GroupWarning[] | null>(null);
  const [ackChecked, setAckChecked] = useState(false);
  // Ha a tudomásulvétel EGY út külön kiosztásához kell (nem a csoportos kiosztáshoz).
  const [ackMember, setAckMember] = useState<{ booking: Booking; draft: MemberOwnDraft } | null>(null);

  // Időpontok szerkesztése
  const [timeDrafts, setTimeDrafts] = useState<Record<string, string>>({});

  // Kivétel / szétbontás / hozzáadás
  const [removeTarget, setRemoveTarget] = useState<Booking | { _id: string; bookingCode: string; missing: true } | null>(null);
  const [removeRelease, setRemoveRelease] = useState(true);
  const [removeRestorePrice, setRemoveRestorePrice] = useState(true);
  const [dissolveOpen, setDissolveOpen] = useState(false);
  const [dissolveRelease, setDissolveRelease] = useState(false);
  const [dissolveRestorePrices, setDissolveRestorePrices] = useState(true);
  const [addOpen, setAddOpen] = useState(false);
  const [addDate, setAddDate] = useState(group.date);
  const [addResult, setAddResult] = useState<{ date: string; list: Booking[] } | null>(null);
  const [addSelected, setAddSelected] = useState<Set<string>>(new Set());

  const [note, setNote] = useState(group.note || "");

  useEffect(() => {
    if (justCreated) {
      if (justCreated === "joined") {
        toasts.push(
          "success",
          "Hozzáadva a meglévő közös fuvarhoz",
          group.driverId ? "Az új utak is megkapták a csoport sofőrjét és autóját. Ellenőrizd a sorrendet és a közös árat." : "Ellenőrizd a sorrendet és a közös árat."
        );
      } else {
        toasts.push("success", "Közös fuvar létrehozva", "Állítsd be a sorrendet, az időpontokat, majd a sofőrt és az autót.");
      }
      router.replace(`/ride-groups/${groupId}`, { scroll: false });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const act = useCallback(
    async (payload: Record<string, unknown>) => {
      const res = await fetch(`/api/ride-groups/${groupId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new ActionError(res.status, data?.error || "Hiba történt.", data);
      if (data?.group) {
        setView({
          group: data.group,
          bookings: data.bookings || [],
          warnings: data.warnings || [],
          conflicts: data.conflicts || [],
          changedSinceNotify: !!data.changedSinceNotify,
          sharedPriceState: data.sharedPriceState || null,
          sharedPriceSuggestion: data.sharedPriceSuggestion || null,
          niPricing: data.niPricing || [],
          driverBatches: data.driverBatches || [],
          unassignedCodes: data.unassignedCodes || [],
        });
      }
      return data;
    },
    [groupId]
  );

  async function run<T>(key: string, fn: () => Promise<T>, success?: string, successText?: string): Promise<T | undefined> {
    setBusy(key);
    try {
      const out = await fn();
      if (success) toasts.push("success", success, successText);
      return out;
    } catch (err) {
      if (err instanceof ActionError && err.status === 409 && err.message.includes("Frissítsd")) {
        await refresh();
      }
      toasts.push("error", "Nem sikerült", err instanceof Error ? err.message : undefined);
      return undefined;
    } finally {
      setBusy(null);
    }
  }

  const refresh = useCallback(async () => {
    const res = await fetch(`/api/ride-groups/${groupId}`, { credentials: "include", cache: "no-store" });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data?.group) {
      setView({
        group: data.group,
        bookings: data.bookings || [],
        warnings: data.warnings || [],
        conflicts: data.conflicts || [],
        changedSinceNotify: !!data.changedSinceNotify,
        sharedPriceState: data.sharedPriceState || null,
        sharedPriceSuggestion: data.sharedPriceSuggestion || null,
        niPricing: data.niPricing || [],
        driverBatches: data.driverBatches || [],
        unassignedCodes: data.unassignedCodes || [],
      });
    }
  }, [groupId]);

  // Ha a csoport kiosztása más gépen/fülön megváltozott, a választó kövesse.
  const lastSyncedAssignment = useRef(`${group.driverId || ""}|${group.vehicleId || ""}`);
  useEffect(() => {
    const key = `${group.driverId || ""}|${group.vehicleId || ""}`;
    if (key !== lastSyncedAssignment.current) {
      lastSyncedAssignment.current = key;
      setDriverId(group.driverId || "");
      setVehicleId(group.vehicleId || "");
    }
  }, [group.driverId, group.vehicleId]);

  // Élő előnézet: milyen figyelmeztetések lennének a kiválasztott sofőrrel/autóval.
  const selectionDiffers = driverId !== (group.driverId || "") || vehicleId !== (group.vehicleId || "");
  const previewKey = `${driverId}|${vehicleId}|${group.updatedAt}`;
  const wantPreview = !readOnly && selectionDiffers && (!!driverId || !!vehicleId);
  const preview = wantPreview && previewResult?.key === previewKey ? previewResult.warnings : null;
  const previewLoading = wantPreview && previewResult?.key !== previewKey;
  useEffect(() => {
    if (!wantPreview) return;
    let cancelled = false;
    const t = window.setTimeout(async () => {
      let warningsOut: GroupWarning[] = [];
      try {
        const res = await fetch(`/api/ride-groups/${groupId}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({ action: "evaluate", driverId, vehicleId }),
        });
        const data = await res.json().catch(() => ({}));
        if (res.ok) warningsOut = data.warnings || [];
      } catch {}
      if (!cancelled) setPreviewResult({ key: previewKey, warnings: warningsOut });
    }, 250);
    return () => {
      cancelled = true;
      window.clearTimeout(t);
    };
  }, [wantPreview, previewKey, driverId, vehicleId, groupId]);

  const liveBookings = useMemo(() => bookings.filter((b): b is Booking => !!b && b.status !== "cancelled"), [bookings]);
  const niMembers = useMemo(() => perPersonMembers(bookings), [bookings]);
  const totals = useMemo(
    () => ({
      pax: liveBookings.reduce((s, b) => s + (Number(b.travelers) || 0), 0),
      luggage: liveBookings.reduce((s, b) => s + (Number(b.luggage) || 0), 0),
      prices: sumPricesByCurrency(liveBookings),
    }),
    [liveBookings]
  );
  const selectedVehicle = vehicles.find((v) => v.id === vehicleId);
  const warningCount = warnings.filter((w) => w.level === "warning").length;
  // A külön (utanként) kiosztott utak: saját sofőr/autó, a csoport összesítőjéből kimaradnak.
  const individualIds = useMemo(() => new Set(group.members.filter((m) => m.individual).map((m) => m.bookingId)), [group.members]);
  const notAssignedToGroup = liveBookings.filter(
    (b) => !individualIds.has(String(b._id)) && (!group.driverId || b.assignedDriverId !== group.driverId)
  );
  const groupDriverBatch = (view.driverBatches || []).find((d) => d.isGroupDriver) || null;

  function move(index: number, dir: -1 | 1) {
    const order = group.members.map((m) => m.bookingId);
    const target = index + dir;
    if (target < 0 || target >= order.length) return;
    [order[index], order[target]] = [order[target], order[index]];
    void run("reorder", () => act({ action: "reorder", order }));
  }

  function sortByTime() {
    const pairs = group.members.map((m, i) => ({ id: m.bookingId, b: bookings[i] }));
    pairs.sort((a, b) => (a.b && b.b ? sortKey(a.b).localeCompare(sortKey(b.b)) : a.b ? -1 : 1));
    void run("reorder", () => act({ action: "reorder", order: pairs.map((p) => p.id) }), "Időrendbe rendezve");
  }

  async function saveTime(b: Booking) {
    const id = String(b._id);
    const value = (timeDrafts[id] ?? b.pickupTime ?? "").trim();
    if (!value || value === b.pickupTime) {
      setTimeDrafts((d) => {
        const n = { ...d };
        delete n[id];
        return n;
      });
      return;
    }
    const data = await run("time-" + id, () => act({ action: "time", bookingId: id, time: value }));
    if (data) {
      setTimeDrafts((d) => {
        const n = { ...d };
        delete n[id];
        return n;
      });
      toasts.push(
        "success",
        `Felvételi idő: ${value}`,
        data.passengerAlreadyNotified
          ? `Az utas (#${b.bookingCode}) a korábbi időpontot ismeri. A foglalás oldalán küldd ki neki újra a véglegesítést.`
          : "A foglaláson is átvezettem."
      );
    }
  }

  async function saveStops(b: Booking, draft: StopsDraft): Promise<boolean> {
    const id = String(b._id);
    if (draft.extras.some((e) => !e.address.trim())) {
      toasts.push("error", "Hiányzó cím", "Minden további felvételi ponthoz adj meg címet, vagy töröld a sort.");
      return false;
    }
    const data = await run(
      "stops-" + id,
      () =>
        act({
          action: "stops",
          bookingId: id,
          passengerTimes: draft.passengerTimes,
          extraPickups: draft.extras.map((e) => ({ address: e.address.trim(), time: e.time, note: e.note.trim() })),
        }),
      "Felvételi pontok mentve",
      b.driverNotified ? "A sofőr a korábbi állapotot ismeri – küldd ki neki újra a fuvart." : "A sofőr levelében időrendben jelennek meg."
    );
    return !!data;
  }

  async function assign(acknowledge = false) {
    if (!driverId || !vehicleId) {
      toasts.push("error", "Válassz sofőrt és autót is.");
      return;
    }
    setBusy("assign");
    try {
      await act({ action: "assign", driverId, vehicleId, acknowledgeWarnings: acknowledge });
      setAckMember(null);
      setAckWarnings(null);
      setAckChecked(false);
      setPreviewResult(null);
      toasts.push(
        "success",
        "Kiosztva minden útra",
        acknowledge ? `Figyelmeztetések ellenére – vállalta: ${viewerName}.` : "A sofőr és az autó minden foglaláson beállítva."
      );
    } catch (err) {
      if (err instanceof ActionError && err.status === 409 && Array.isArray(err.data?.warnings)) {
        setAckChecked(false);
        setAckMember(null);
        setAckWarnings(err.data.warnings ?? []);
      } else {
        toasts.push("error", "Kiosztás sikertelen", err instanceof Error ? err.message : undefined);
      }
    } finally {
      setBusy(null);
    }
  }

  /** EGY út saját sofőrjének, autójának és árának mentése (a többi út nem változik). */
  async function saveMember(b: Booking, draft: MemberOwnDraft, acknowledge = false): Promise<boolean> {
    const id = String(b._id);
    const assignmentChanged = draft.driverId !== (b.assignedDriverId || "") || draft.vehicleId !== (b.assignedVehicleId || "");
    const priceText = draft.price.trim();
    const priceChanged =
      priceText !== (typeof b.price === "number" ? String(b.price) : "") || draft.currency !== (b.priceCurrency || "HUF");
    if (assignmentChanged && (!!draft.driverId) !== (!!draft.vehicleId)) {
      toasts.push("error", "Válassz sofőrt és autót is", "Vagy mindkettőt add meg, vagy mindkettőt hagyd üresen (visszavonás).");
      return false;
    }
    if (priceChanged && !priceText) {
      toasts.push("error", "Hiányzó ár", "Írd be az út árát (0 is lehet).");
      return false;
    }
    setBusy("member-" + id);
    try {
      const done: string[] = [];
      if (assignmentChanged) {
        await act({ action: "member_assign", bookingId: id, driverId: draft.driverId, vehicleId: draft.vehicleId, acknowledgeWarnings: acknowledge });
        done.push(draft.driverId ? "sofőr és autó beállítva" : "kiosztás visszavonva");
      }
      let pending = false;
      if (priceChanged) {
        const data = await act({ action: "member_price", bookingId: id, price: priceText, currency: draft.currency });
        pending = data?.memberPriceResult === "pending_approval";
        done.push(pending ? "az ár admin-jóváhagyásra vár" : "ár beírva");
      }
      setAckWarnings(null);
      setAckMember(null);
      setAckChecked(false);
      toasts.push(
        "success",
        `#${b.bookingCode} mentve`,
        `${done.join(", ")}.${b.driverNotified && assignmentChanged ? " A sofőr a korábbi állapotot ismeri – küldd ki újra." : ""}`
      );
      return true;
    } catch (err) {
      if (err instanceof ActionError && err.status === 409 && Array.isArray(err.data?.warnings)) {
        setAckChecked(false);
        setAckMember({ booking: b, draft });
        setAckWarnings(err.data.warnings ?? []);
      } else {
        if (err instanceof ActionError && err.status === 409 && err.message.includes("Frissítsd")) await refresh();
        toasts.push("error", "Mentés sikertelen", err instanceof Error ? err.message : undefined);
      }
      return false;
    } finally {
      setBusy(null);
    }
  }

  const driverBatches = view.driverBatches || [];
  const unassignedCodes = view.unassignedCodes || [];

  /**
   * Kiküldés EGY sofőrnek: a sofőr egyetlen e-mailt kap a fuvarban nála lévő ÖSSZES útról
   * (5 utas egy sofőrnél = 1 e-mail). Ha már a mostani állapotot ismeri, csak megerősítésre küldjük újra.
   */
  async function sendToDriver(batch: DriverBatch) {
    const codes = batch.bookingCodes.map((c) => `#${c}`).join(", ");
    const what =
      batch.bookingCodes.length > 1
        ? `EGY e-mailt kap a nála lévő ${batch.bookingCodes.length} útról (${codes}), sorrendben`
        : `egy e-mailt kap a nála lévő útról (${codes})`;
    if (!window.confirm(`Kiküldöd ${batch.driverName} sofőrnek? ${what}. Az utasok nem kapnak értesítést.`)) return;
    setBusy("dsend-" + batch.driverId);
    try {
      let data = await act({ action: "notify_driver", driverId: batch.driverId });
      if (data?.driverSend?.unchanged) {
        if (!window.confirm(`${batch.driverName} már megkapta ezt, és azóta semmi nem változott. Elküldöd neki még egyszer?`)) return;
        data = await act({ action: "notify_driver", driverId: batch.driverId, force: true });
      }
      const res = data?.driverSend as { driverName: string; count: number; warning: string | null } | undefined;
      toasts.push(
        "success",
        `Kiküldve: ${res?.driverName || batch.driverName}`,
        (res?.count || 1) > 1 ? `Egy e-mail ment a nála lévő ${res?.count} útról.` : "Egy e-mail ment az útról."
      );
      if (res?.warning) toasts.push("info", "E-mail figyelmeztetés", res.warning);
    } catch (err) {
      toasts.push("error", "Kiküldés sikertelen", err instanceof Error ? err.message : undefined);
    } finally {
      setBusy(null);
    }
  }

  /** Kiküldés MINDEN sofőrnek: sofőrönként egy e-mail; akinél nem változott semmi, nem kap újat. */
  async function sendToAllDrivers() {
    const lines = driverBatches.map((d) => `• ${d.driverName}: ${d.bookingCodes.length} út`).join("\n");
    if (
      !window.confirm(
        `Kiküldöd a fuvart minden sofőrnek? Sofőrönként EGY e-mail megy a nála lévő utakról:\n${lines}${
          unassignedCodes.length > 0 ? `\n\nSofőr nélkül marad (nem megy ki): ${unassignedCodes.map((c) => `#${c}`).join(", ")}` : ""
        }\n\nAki már a mostani állapotot ismeri, nem kap újabb levelet. Az utasok nem kapnak értesítést.`
      )
    )
      return;
    setBusy("notify-all");
    try {
      const data = await act({ action: "notify_all" });
      const results = (data?.driverSendAll?.results || []) as { driverName: string; count: number; unchanged: boolean; warning: string | null }[];
      const sent = results.filter((r) => !r.unchanged);
      const skipped = results.filter((r) => r.unchanged);
      toasts.push(
        "success",
        sent.length > 0 ? `${sent.length} sofőrnek kiküldve` : "Nem kellett újat küldeni",
        [
          sent.length > 0 ? sent.map((r) => `${r.driverName}: ${r.count} út egy e-mailben`).join("; ") : "",
          skipped.length > 0 ? `Változatlan, nem kapott újat: ${skipped.map((r) => r.driverName).join(", ")}` : "",
        ]
          .filter(Boolean)
          .join(". ")
      );
      for (const r of results) if (r.warning) toasts.push("info", "E-mail figyelmeztetés", r.warning);
    } catch (err) {
      toasts.push("error", "Kiküldés sikertelen", err instanceof Error ? err.message : undefined);
    } finally {
      setBusy(null);
    }
  }

  /** Véglegesítés egy utasnak (az utasok mindig a saját útjukról kapnak e-mailt). */
  async function sendToPassenger(b: Booking) {
    const id = String(b._id);
    const question = b.travelerEmail
      ? `Kiküldöd a véglegesítést az utasnak (#${b.bookingCode}, ${b.travelerName} – ${b.travelerEmail})? Az e-mailben a sofőr, az autó és az ár is szerepel.`
      : `A(z) #${b.bookingCode} utashoz nincs e-mail cím, ezért e-mail nem megy ki – csak a foglalás lesz „Értesítve” állapotú. Folytatod?`;
    if (!window.confirm(question)) return;
    setBusy("mpass-" + id);
    try {
      const res = await fetch(`/api/bookings/${id}/finalize`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ withDriver: false, separate: true }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || "A kiküldés nem sikerült.");
      await refresh();
      toasts.push("success", `#${b.bookingCode} kiküldve az utasnak`, b.travelerEmail || undefined);
      if (data?.warning) toasts.push("info", "E-mail figyelmeztetés", data.warning);
    } catch (err) {
      toasts.push("error", "Kiküldés sikertelen", err instanceof Error ? err.message : undefined);
    } finally {
      setBusy(null);
    }
  }

  async function unassign() {
    if (!window.confirm("Biztosan visszavonod a sofőrt és az autót a közös fuvar összes útjáról?")) return;
    const data = await run("unassign", () => act({ action: "assign", driverId: "", vehicleId: "" }), "Kiosztás visszavonva");
    if (data) {
      setDriverId("");
      setVehicleId("");
    }
  }

  async function notifyDriver() {
    if (
      !window.confirm(
        `Kiküldöd a közös fuvart ${group.driverName || "a sofőrnek"}? Egy összesítő e-mailt kap ${
          groupDriverBatch && groupDriverBatch.bookingCodes.length < liveBookings.length
            ? `a nála lévő ${groupDriverBatch.bookingCodes.length} úttal (a más sofőrhöz kiosztott utak nélkül)`
            : "az összes úttal"
        }, sorrendben. Az utasok nem kapnak értesítést.`
      )
    )
      return;
    const data = await run("notify", () => act({ action: "notify" }));
    if (data) {
      toasts.push("success", "Kiküldve a sofőrnek", "Az összesítő e-mail elment, és minden út megjelent nála.");
      if (data.warning) toasts.push("info", "E-mail figyelmeztetés", data.warning);
    }
  }

  const addLoading = addOpen && addResult?.date !== addDate;
  const addList = addResult?.date === addDate ? addResult.list : [];
  useEffect(() => {
    if (!addOpen) return;
    let ignore = false;
    (async () => {
      let list: Booking[] = [];
      try {
        const res = await fetch(`/api/bookings?fromDate=${addDate}&toDate=${addDate}`, { credentials: "include", cache: "no-store" });
        const data = await res.json().catch(() => ({}));
        list = (data.bookings || []).sort((a: Booking, b: Booking) => sortKey(a).localeCompare(sortKey(b)));
      } catch {}
      if (!ignore) setAddResult({ date: addDate, list });
    })();
    return () => {
      ignore = true;
    };
  }, [addOpen, addDate]);

  async function addSelectedBookings() {
    const ids = Array.from(addSelected);
    if (ids.length === 0) return;
    const data = await run(
      "add",
      () => act({ action: "add", bookingIds: ids }),
      `${ids.length} út hozzáadva`,
      group.driverId ? "Az új utak is megkapták a csoport sofőrjét és autóját." : undefined
    );
    if (data) {
      setAddOpen(false);
      setAddSelected(new Set());
      setAddResult(null);
    }
  }

  async function confirmRemove() {
    if (!removeTarget) return;
    const data = await run(
      "remove",
      () =>
        act({
          action: "remove",
          bookingId: String(removeTarget._id),
          releaseAssignment: "missing" in removeTarget ? false : removeRelease,
          restorePrice: !!removeShare && removeRestorePrice,
        }),
      `#${removeTarget.bookingCode} kivéve`
    );
    if (data) setRemoveTarget(null);
  }

  async function confirmDissolve() {
    const data = await run(
      "dissolve",
      () => act({ action: "dissolve", releaseAssignment: dissolveRelease, restorePrices: !!group.sharedPrice?.enabled && dissolveRestorePrices }),
      "Közös fuvar szétbontva",
      "Minden út újra önálló."
    );
    if (data) setDissolveOpen(false);
  }

  // A közös ár kártya műveletei: a jóváhagyásra küldött részeket a visszajelzésben is jelezzük.
  async function sharedPriceAct(key: string, payload: Record<string, unknown>, success?: string, successText?: string) {
    const data = (await run(key, () => act(payload))) as Record<string, unknown> | undefined;
    if (data && success) {
      const pr = data.priceResult as { pending?: string[]; skipped?: string[] } | undefined;
      const text = pr?.pending?.length
        ? `${pr.pending.length} foglalás ára admin-jóváhagyásra vár (${pr.pending.map((c) => `#${c}`).join(", ")}).`
        : pr?.skipped?.length
          ? `Nem volt korábbi ára, ezért megmaradt: ${pr.skipped.map((c) => `#${c}`).join(", ")}.`
          : successText;
      toasts.push("success", success, text);
    }
    return data;
  }

  // A kivételre jelölt foglalás közös ár szerinti része (ha van mire visszaállítani).
  const removeShare =
    removeTarget && group.sharedPrice?.enabled
      ? group.sharedPrice.shares.find((s) => s.bookingId === String(removeTarget._id) && typeof s.previousPrice === "number") || null
      : null;

  const memberIds = new Set(group.members.map((m) => m.bookingId));

  return (
    <PageShell>
      <header className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/ride-groups"
          className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-600 shadow-sm transition active:scale-95"
        >
          <ArrowLeft className="h-4 w-4" /> Összeültetés
        </Link>
        <Link href="/" className="text-xs font-bold text-slate-500 hover:text-slate-800">
          Központi naptár
        </Link>
      </header>

      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <GroupCodeChip code={group.groupCode} />
            <KindBadge kind={group.kind} />
            {readOnly && (
              <span className="rounded-full border border-slate-300 bg-slate-100 px-2.5 py-1 text-[10.5px] font-black uppercase tracking-wider text-slate-600">
                Szétbontva
              </span>
            )}
          </div>
          <h1 className="font-serif text-[28px] font-bold leading-tight tracking-tight first-letter:uppercase sm:text-[34px]">{formatHuDay(group.date)}</h1>
          <p className="mt-1 text-sm font-medium text-slate-500">
            {RIDE_GROUP_KIND_HINT[group.kind]} Létrehozta: {group.createdByName || group.createdBy}, {formatTs(group.createdAt)}.
          </p>
        </div>
        {!readOnly && (
          <div className="flex rounded-2xl border border-slate-200 bg-white p-1 shadow-sm" role="group" aria-label="Közös fuvar típusa">
            {(["shared", "chain"] as RideGroupKind[]).map((k) => {
              const Icon = k === "chain" ? Route : Users2;
              return (
                <button
                  key={k}
                  disabled={busy !== null}
                  onClick={() => k !== group.kind && void run("kind", () => act({ action: "kind", kind: k }), RIDE_GROUP_KIND_LABEL[k])}
                  aria-pressed={group.kind === k}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-[11px] font-black uppercase tracking-wider transition ${
                    group.kind === k ? "bg-indigo-600 text-white shadow" : "text-slate-500 hover:bg-slate-50"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" /> {RIDE_GROUP_KIND_LABEL[k]}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {readOnly && (
        <div className="mb-6 rounded-2xl border border-slate-300 bg-slate-100 px-4 py-3 text-sm font-semibold text-slate-700">
          Ezt a közös fuvart {group.dissolvedBy || "egy diszpécser"} szétbontotta ({formatTs(group.dissolvedAt)}). Az utak újra önállóak, ez csak az
          előzmények megtekintésére szolgál.
        </div>
      )}

      {!readOnly && view.changedSinceNotify && (
        <div className="mb-4 flex items-start gap-3 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm font-semibold text-amber-900">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
          <span>
            A sofőr kiküldése ({formatTs(group.driverNotifiedAt)}) óta változott a fuvar. A sofőr a régi adatokat ismeri – küldd ki neki újra.
          </span>
        </div>
      )}

      {!readOnly && warnings.length > 0 && (
        <section className="mb-6">
          <div className={`${labelClass} mb-2`}>
            Figyelmeztetések {warningCount > 0 && <span className="text-amber-600">({warningCount})</span>}
          </div>
          <WarningList warnings={warnings} />
        </section>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <section className={`${cardClass} p-4 sm:p-6`}>
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className={labelClass}>{group.kind === "chain" ? "Utak sorrendje" : "Felvételi sorrend"}</div>
                <div className="mt-0.5 text-lg font-black text-slate-900">
                  {group.members.length} út · {totals.pax} utas · {totals.luggage} csomag
                </div>
              </div>
              {!readOnly && (
                <div className="flex flex-wrap gap-2">
                  <button onClick={sortByTime} disabled={busy !== null || group.members.length < 2} className={secondaryBtn}>
                    <Clock className="h-4 w-4" /> Időrendbe
                  </button>
                  <button
                    onClick={() => {
                      setAddDate(group.date);
                      setAddSelected(new Set());
                      setAddOpen(true);
                    }}
                    disabled={busy !== null}
                    className={secondaryBtn}
                  >
                    <Plus className="h-4 w-4" /> Út hozzáadása
                  </button>
                </div>
              )}
            </div>

            <ol className="space-y-3">
              {group.members.map((m, i) => {
                const b = bookings[i];
                if (!b) {
                  return (
                    <li key={m.bookingId} className="flex items-center gap-3 rounded-2xl border border-rose-200 bg-rose-50 p-4">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-rose-200 text-sm font-black text-rose-800">{i + 1}</span>
                      <span className="flex-1 text-sm font-bold text-rose-800">#{m.bookingCode} – a foglalást törölték</span>
                      {!readOnly && (
                        <button
                          onClick={() => setRemoveTarget({ _id: m.bookingId, bookingCode: m.bookingCode, missing: true })}
                          className={dangerBtn}
                        >
                          <Trash2 className="h-4 w-4" /> Kivétel
                        </button>
                      )}
                    </li>
                  );
                }
                const id = String(b._id);
                const st = getStatusDisplay(b.status);
                const draft = timeDrafts[id];
                const timeValue = draft ?? b.pickupTime ?? "";
                const mismatch =
                  !!group.driverId &&
                  !m.individual &&
                  b.status !== "cancelled" &&
                  b.status !== "completed" &&
                  b.assignedDriverId !== group.driverId;
                return (
                  <li
                    key={m.bookingId}
                    className={`rounded-2xl border p-4 ${b.status === "cancelled" ? "border-slate-200 bg-slate-50" : "border-slate-200 bg-white"}`}
                  >
                    <div className="flex items-start gap-3">
                      <div className="flex shrink-0 flex-col items-center gap-1">
                        <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-600 to-violet-600 text-sm font-black text-white shadow-md shadow-indigo-600/25">
                          {i + 1}
                        </span>
                        {!readOnly && (
                          <div className="flex flex-col">
                            <button
                              onClick={() => move(i, -1)}
                              disabled={i === 0 || busy !== null}
                              aria-label="Feljebb"
                              className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-30"
                            >
                              <ArrowUp className="h-4 w-4" />
                            </button>
                            <button
                              onClick={() => move(i, 1)}
                              disabled={i === group.members.length - 1 || busy !== null}
                              aria-label="Lejjebb"
                              className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-30"
                            >
                              <ArrowDown className="h-4 w-4" />
                            </button>
                          </div>
                        )}
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className={`text-base font-black ${b.status === "cancelled" ? "text-slate-400 line-through" : "text-slate-900"}`}>
                            {b.travelerName}
                          </span>
                          {b.companyName && <span className="text-[11px] font-bold uppercase tracking-wide text-slate-400">{b.companyName}</span>}
                          <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[9.5px] font-black uppercase tracking-wider ${st.chip}`}>
                            <span className={`h-1.5 w-1.5 rounded-full ${st.dot}`} /> {st.label}
                          </span>
                          {b.driverNotified && (
                            <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[9.5px] font-black uppercase tracking-wider text-emerald-700">
                              {b.driverAcknowledged ? "Sofőr látta" : "Sofőrnek kiküldve"}
                            </span>
                          )}
                        </div>

                        <div className="mt-2 grid grid-cols-1 gap-1.5 text-[13px] font-semibold text-slate-700 sm:grid-cols-2">
                          <div className="min-w-0">
                            <span className="text-[9.5px] font-black uppercase tracking-wider text-emerald-600">Honnan</span>
                            <div className="break-words">{b.fromAddress}</div>
                          </div>
                          <div className="min-w-0">
                            <span className="text-[9.5px] font-black uppercase tracking-wider text-rose-600">Hova</span>
                            <div className="break-words">{b.toAddress}</div>
                          </div>
                        </div>

                        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] font-bold text-slate-500">
                          <span className="inline-flex items-center gap-1">
                            <Users2 className="h-3.5 w-3.5" /> {b.travelers} fő
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <Luggage className="h-3.5 w-3.5" /> {b.luggage} csomag
                          </span>
                          {b.travelerPhone && (
                            <a href={`tel:${b.travelerPhone}`} className="inline-flex items-center gap-1 hover:text-indigo-600">
                              <Phone className="h-3.5 w-3.5" /> {b.travelerPhone}
                            </a>
                          )}
                          {b.flightNumber && <span>✈ {b.flightNumber}</span>}
                          {(b.additionalPassengers?.length ?? 0) > 0 && <span>+{b.additionalPassengers!.length} további utas</span>}
                          <span>{b.pickupDate !== group.date ? formatHuDay(b.pickupDate) : ""}</span>
                        </div>

                        <MemberStops
                          booking={b}
                          readOnly={readOnly || b.status === "cancelled"}
                          saving={busy === "stops-" + id}
                          locked={busy !== null}
                          onSave={(d) => saveStops(b, d)}
                        />

                        <MemberOwnPanel
                          booking={b}
                          drivers={drivers}
                          vehicles={vehicles}
                          readOnly={readOnly}
                          individual={!!m.individual}
                          locked={busy !== null}
                          saving={busy === "member-" + id}
                          sendingDriver={!!b.assignedDriverId && busy === "dsend-" + b.assignedDriverId}
                          sendingPassenger={busy === "mpass-" + id}
                          driverTripCount={driverBatches.find((d) => d.driverId === b.assignedDriverId)?.bookingCodes.length || 1}
                          onSave={(d) => saveMember(b, d)}
                          onSendDriver={() => {
                            const batch = driverBatches.find((d) => d.driverId === b.assignedDriverId);
                            if (batch) void sendToDriver(batch);
                          }}
                          onSendPassenger={() => void sendToPassenger(b)}
                        />

                        {mismatch && (
                          <div className="mt-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-1.5 text-[12px] font-bold text-amber-800">
                            Egyedileg {b.assignedDriverName ? `${b.assignedDriverName} · ${b.assignedVehicleName}` : "nincs kiosztva"} – nem a csoport
                            sofőrje.
                          </div>
                        )}
                      </div>

                      <div className="flex shrink-0 flex-col items-end gap-2">
                        <label className="block">
                          <span className="sr-only">Felvételi idő</span>
                          <input
                            type="time"
                            value={timeValue}
                            disabled={readOnly || busy === "time-" + id}
                            onChange={(e) => setTimeDrafts((d) => ({ ...d, [id]: e.target.value }))}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") void saveTime(b);
                              if (e.key === "Escape")
                                setTimeDrafts((d) => {
                                  const n = { ...d };
                                  delete n[id];
                                  return n;
                                });
                            }}
                            className="w-[110px] rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-center font-mono text-base font-black tabular-nums text-indigo-700 outline-none focus:border-indigo-400 focus:ring-4 focus:ring-indigo-100 disabled:bg-slate-50"
                          />
                        </label>
                        {draft !== undefined && draft !== b.pickupTime && (
                          <button onClick={() => void saveTime(b)} disabled={busy !== null} className={`${primaryBtn} px-3 py-1.5`}>
                            {busy === "time-" + id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />} Mentés
                          </button>
                        )}
                        <div className="flex items-center gap-1">
                          <Link
                            href={`/bookings/${id}`}
                            className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-indigo-600"
                            title="Foglalás megnyitása"
                            aria-label="Foglalás megnyitása"
                          >
                            <ExternalLink className="h-4 w-4" />
                          </Link>
                          {!readOnly && (
                            <button
                              onClick={() => {
                                setRemoveRelease(!!b.assignedDriverId);
                                setRemoveRestorePrice(true);
                                setRemoveTarget(b);
                              }}
                              disabled={busy !== null}
                              className="rounded-lg p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                              title="Kivétel a közös fuvarból"
                              aria-label="Kivétel a közös fuvarból"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          )}
                        </div>
                        <span className="font-mono text-[10.5px] font-bold text-slate-400">#{b.bookingCode}</span>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ol>
          </section>

          <section className={`${cardClass} p-4 sm:p-6`}>
            <div className={`${labelClass} mb-3 flex items-center gap-1.5`}>
              <History className="h-3.5 w-3.5" /> Előzmények
            </div>
            <ol className="space-y-2.5">
              {[...group.history].reverse().map((h, i) => (
                <li key={`${h.timestamp}-${i}`} className="flex gap-3 text-[13px]">
                  <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-indigo-400" />
                  <div className="min-w-0">
                    <div className="font-bold text-slate-800">
                      {HISTORY_LABEL[h.action] || h.action} <span className="font-semibold text-slate-400">· {h.actor}</span>
                    </div>
                    {h.details && <div className="break-words font-medium text-slate-600">{h.details}</div>}
                    <div className="text-[11px] font-semibold text-slate-400">{formatTs(h.timestamp)}</div>
                  </div>
                </li>
              ))}
            </ol>
          </section>
        </div>

        <aside className="space-y-6">
          <section className={`${cardClass} p-5`}>
            <div className={`${labelClass} mb-3`}>Sofőr és autó</div>
            {group.driverName && (
              <div className="mb-4 rounded-2xl border-2 border-emerald-200 bg-gradient-to-br from-emerald-50 to-white p-3.5">
                <div className="flex items-center gap-2 text-[11px] font-black uppercase tracking-wider text-emerald-700">
                  <Check className="h-4 w-4" /> Kiosztva
                </div>
                <div className="mt-2 flex items-center gap-2 text-sm font-black text-slate-900">
                  <UserCircle2 className="h-4 w-4 text-indigo-600" /> {group.driverName}
                </div>
                <div className="mt-1 flex items-center gap-2 text-sm font-bold text-slate-700">
                  <CarFront className="h-4 w-4 text-emerald-600" /> {group.vehicleName}
                </div>
              </div>
            )}
            {!readOnly && (
              <>
                <label className="block">
                  <span className="mb-1 block text-[11px] font-bold text-slate-500">Sofőr</span>
                  <select value={driverId} onChange={(e) => setDriverId(e.target.value)} className={inputClass}>
                    <option value="">Válassz sofőrt…</option>
                    {drivers.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                        {d.status === "on_leave" ? " (szabadságon)" : d.status === "inactive" ? " (inaktív)" : d.status === "on_route" ? " (úton)" : ""}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="mt-3 block">
                  <span className="mb-1 block text-[11px] font-bold text-slate-500">Autó</span>
                  <select value={vehicleId} onChange={(e) => setVehicleId(e.target.value)} className={inputClass}>
                    <option value="">Válassz autót…</option>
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
                {selectedVehicle && (
                  <div className="mt-2 text-[12px] font-semibold text-slate-500">
                    Férőhely: {typeof selectedVehicle.seats === "number" ? `${selectedVehicle.seats} fő` : "nincs megadva"} · utasok:{" "}
                    {group.kind === "shared" ? `${totals.pax} fő összesen` : `max. ${Math.max(0, ...liveBookings.map((b) => b.travelers || 0))} fő egyszerre`}
                  </div>
                )}

                {selectionDiffers && (driverId || vehicleId) && (
                  <div className="mt-3">
                    {previewLoading ? (
                      <div className="flex items-center gap-2 text-[12px] font-semibold text-slate-500">
                        <Loader2 className="h-3.5 w-3.5 animate-spin" /> Ellenőrzés…
                      </div>
                    ) : preview ? (
                      <WarningList warnings={preview} emptyText="Ezzel a sofőrrel és autóval nincs probléma." compact />
                    ) : null}
                  </div>
                )}

                <button
                  onClick={() => void assign(false)}
                  disabled={busy !== null || !driverId || !vehicleId}
                  className={`${primaryBtn} mt-4 w-full py-3`}
                >
                  {busy === "assign" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
                  Kiosztás mind a(z) {liveBookings.length} útra
                </button>
                {individualIds.size > 0 && (
                  <p className="mt-2 text-[11.5px] font-medium leading-snug text-slate-400">
                    {individualIds.size} út külön van kiosztva. Ez a gomb azokat is erre a sofőrre és autóra írja át.
                  </p>
                )}
                {group.driverId && (
                  <button onClick={() => void unassign()} disabled={busy !== null} className={`${secondaryBtn} mt-2 w-full`}>
                    Kiosztás visszavonása
                  </button>
                )}
              </>
            )}
          </section>

          {!readOnly && (
            <section className={`${cardClass} p-5`}>
              <div className={`${labelClass} mb-3`}>Sofőr értesítése</div>
              {group.driverNotifiedAt ? (
                <div className="mb-3 text-[13px] font-semibold text-slate-600">
                  Utoljára kiküldve: {formatTs(group.driverNotifiedAt)}
                  {group.driverNotifiedBy ? ` (${group.driverNotifiedBy})` : ""}
                </div>
              ) : (
                <div className="mb-3 text-[13px] font-semibold text-slate-500">Még nem ment ki a sofőrnek.</div>
              )}
              {group.driverId && notAssignedToGroup.length > 0 && (
                <div className="mb-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[12px] font-bold text-amber-800">
                  {notAssignedToGroup.length} út nincs a csoport sofőrjéhez kiosztva. Nyomd meg újra a Kiosztás gombot.
                </div>
              )}
              <button
                onClick={() => void notifyDriver()}
                disabled={busy !== null || !group.driverId || notAssignedToGroup.length > 0}
                className={`${primaryBtn} w-full py-3`}
              >
                {busy === "notify" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                {group.driverNotifiedAt ? "Újraküldés a sofőrnek" : "Kiküldés sofőrnek"}
              </button>
              {(driverBatches.length > 1 || (driverBatches.length > 0 && !group.driverId) || unassignedCodes.length > 0) && (
                <div className="mt-4 border-t border-slate-100 pt-4">
                  <div className="mb-2 text-[11px] font-black uppercase tracking-wider text-slate-500">Sofőrönként – mindenki 1 e-mailt kap</div>
                  <ul className="space-y-2">
                    {driverBatches.map((d) => (
                      <li key={d.driverId} className="rounded-xl border border-slate-200 bg-slate-50/70 p-2.5">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="truncate text-[13px] font-black text-slate-900">{d.driverName}</div>
                            <div className="text-[11.5px] font-semibold text-slate-500">
                              {d.vehicleNames.join(", ") || "nincs autó"} · {d.bookingCodes.length} út egy e-mailben
                            </div>
                            <div
                              className={`mt-0.5 text-[11px] font-bold ${
                                d.state === "sent" ? "text-emerald-700" : d.state === "changed" ? "text-amber-700" : "text-slate-500"
                              }`}
                            >
                              {d.state === "sent"
                                ? `Kiküldve${d.lastSentAt ? `: ${formatTs(d.lastSentAt)}` : ""}`
                                : d.state === "changed"
                                  ? `Változott a kiküldés óta${d.lastSentAt ? ` (${formatTs(d.lastSentAt)})` : ""} – küldd újra`
                                  : "Még nem ment ki"}
                            </div>
                          </div>
                          <button
                            onClick={() => void sendToDriver(d)}
                            disabled={busy !== null}
                            className={`${secondaryBtn} shrink-0 px-2.5 py-1.5`}
                            title={`${d.driverName} egy e-mailt kap a nála lévő ${d.bookingCodes.length} útról`}
                          >
                            {busy === "dsend-" + d.driverId ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
                            {d.state === "not_sent" ? "Küldés" : "Újra"}
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                  {unassignedCodes.length > 0 && (
                    <div className="mt-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[12px] font-bold text-amber-800">
                      Sofőr nélkül: {unassignedCodes.map((c) => `#${c}`).join(", ")} – ezek nem mennek ki senkinek.
                    </div>
                  )}
                  {driverBatches.length > 0 && (
                    <button onClick={() => void sendToAllDrivers()} disabled={busy !== null} className={`${primaryBtn} mt-3 w-full py-3`}>
                      {busy === "notify-all" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                      Kiküldés minden sofőrnek ({driverBatches.length})
                    </button>
                  )}
                </div>
              )}
              <p className="mt-2 text-[11.5px] font-medium leading-snug text-slate-400">
                Egy sofőr mindig egyetlen e-mailt kap a fuvarban nála lévő összes útról (5 utas egy autóban = 1 e-mail), az utak pedig egyenként
                megjelennek a sofőri felületén. Ha az utak több sofőr között oszlanak meg, mindegyik sofőr csak a saját útjairól kap egy levelet.
                Az utasok mindig a saját útjukról kapnak értesítést.
              </p>
            </section>
          )}

          <section className={`${cardClass} p-5`}>
            <div className={`${labelClass} mb-3`}>Összesítés</div>
            <dl className="space-y-2 text-[13px]">
              <div className="flex justify-between gap-3">
                <dt className="font-semibold text-slate-500">Utak</dt>
                <dd className="font-black text-slate-900">{group.members.length} db</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="font-semibold text-slate-500">Utasok</dt>
                <dd className="font-black text-slate-900">{totals.pax} fő</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="font-semibold text-slate-500">Csomagok</dt>
                <dd className="font-black text-slate-900">{totals.luggage} db</dd>
              </div>
              <div className="flex justify-between gap-3 border-t border-slate-100 pt-2">
                <dt className="font-semibold text-slate-500">Foglalások árai összesen</dt>
                <dd className="text-right font-black text-slate-900">{formatPriceTotals(totals.prices)}</dd>
              </div>
              {group.sharedPrice?.enabled ? (
                <div className="flex justify-between gap-3">
                  <dt className="font-semibold text-slate-500">Közös ár (autónként fizetők)</dt>
                  <dd className="text-right font-black text-indigo-700">{formatPrice(group.sharedPrice.total, group.sharedPrice.currency)}</dd>
                </div>
              ) : (
                group.kind === "shared" &&
                !readOnly &&
                view.sharedPriceSuggestion && (
                  <div className="flex justify-between gap-3">
                    <dt className="font-semibold text-slate-500">1 autó ára (javasolt)</dt>
                    <dd className="text-right font-black text-indigo-700">
                      {formatPrice(view.sharedPriceSuggestion.total, view.sharedPriceSuggestion.currency)}
                    </dd>
                  </div>
                )
              )}
              {niMembers.length > 0 && (
                <div className="flex justify-between gap-3">
                  <dt className="font-semibold text-slate-500">NI (fejenként, saját ár)</dt>
                  <dd className="text-right font-black text-emerald-700">{niMembers.reduce((a, b) => a + (Number(b.travelers) || 1), 0)} fő</dd>
                </div>
              )}
            </dl>
            <p className="mt-3 text-[11.5px] font-medium leading-snug text-slate-400">
              Csak az NI fizet fejenként; minden más cég autónként fizet, közös autóban egy autó árát (lásd: Közös ár). A számla foglalásonként
              készül, a foglaláson lévő árral.
            </p>
          </section>

          <NiPricingCard
            rows={view.niPricing || []}
            kind={group.kind}
            readOnly={readOnly}
            busy={busy}
            onSync={() =>
              void run("ni_sync", () => act({ action: "ni_sync" }), "NI árak frissítve", "A tarifa szerinti árak a foglalásokra kerültek.")
            }
          />

          <SharedPriceCard
            groupId={groupId}
            group={group}
            bookings={bookings}
            state={view.sharedPriceState}
            suggestion={view.sharedPriceSuggestion || null}
            readOnly={readOnly}
            busy={busy}
            onAct={sharedPriceAct}
          />

          <section className={`${cardClass} p-5`}>
            <label htmlFor="rg-note" className={`${labelClass} mb-2 flex items-center gap-1.5`}>
              <StickyNote className="h-3.5 w-3.5" /> Megjegyzés a sofőrnek
            </label>
            <textarea
              id="rg-note"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              disabled={readOnly}
              rows={3}
              maxLength={2000}
              className={`${inputClass} resize-y disabled:bg-slate-50`}
            />
            {!readOnly && note !== (group.note || "") && (
              <button onClick={() => void run("note", () => act({ action: "note", note }), "Megjegyzés mentve")} className={`${primaryBtn} mt-2 w-full`}>
                <Save className="h-4 w-4" /> Mentés
              </button>
            )}
          </section>

          {!readOnly && (
            <section className={`${cardClass} p-5`}>
              <div className={`${labelClass} mb-2`}>Szétbontás</div>
              <p className="mb-3 text-[12.5px] font-medium text-slate-500">Minden út újra önálló lesz. A foglalások nem törlődnek.</p>
              <button
                onClick={() => {
                  setDissolveRelease(false);
                  setDissolveRestorePrices(true);
                  setDissolveOpen(true);
                }}
                disabled={busy !== null}
                className={`${dangerBtn} w-full`}
              >
                <Split className="h-4 w-4" /> Közös fuvar szétbontása
              </button>
            </section>
          )}
        </aside>
      </div>

      {/* Figyelmeztetések tudomásulvétele kiosztás előtt */}
      <Modal
        open={!!ackWarnings}
        onClose={() => setAckWarnings(null)}
        title={ackMember ? `Figyelmeztetések – #${ackMember.booking.bookingCode} külön kiosztása` : "Figyelmeztetések a kiosztás előtt"}
      >
        <WarningList warnings={ackWarnings || []} compact />
        <label className="mt-4 flex items-start gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-3 text-sm font-semibold text-slate-700">
          <input type="checkbox" checked={ackChecked} onChange={(e) => setAckChecked(e.target.checked)} className="mt-0.5 h-4 w-4 accent-indigo-600" />
          <span>
            Átnéztem, tudomásul veszem, és vállalom a kiosztást: <strong>{viewerName}</strong>
          </span>
        </label>
        <div className="mt-4 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button onClick={() => setAckWarnings(null)} className={secondaryBtn}>
            Mégse
          </button>
 <button
            onClick={() => void (ackMember ? saveMember(ackMember.booking, ackMember.draft, true) : assign(true))}
            disabled={!ackChecked || busy !== null}
            className={primaryBtn}
          >
            {busy === "assign" || (busy || "").startsWith("member-") ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />} Kiosztás így is
          </button>
        </div>
      </Modal>

      {/* Kivétel */}
      <Modal open={!!removeTarget} onClose={() => setRemoveTarget(null)} title={`#${removeTarget?.bookingCode || ""} kivétele`}>
        <p className="text-sm font-medium text-slate-600">
          A foglalás kikerül a közös fuvarból, és újra önálló út lesz. A foglalás maga megmarad.
        </p>
        {removeTarget && !("missing" in removeTarget) && removeTarget.assignedDriverId && (
          <label className="mt-4 flex items-start gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-3 text-sm font-semibold text-slate-700">
            <input
              type="checkbox"
              checked={removeRelease}
              onChange={(e) => setRemoveRelease(e.target.checked)}
              className="mt-0.5 h-4 w-4 accent-indigo-600"
            />
            <span>
              Sofőr és autó visszavonása erről az útról ({removeTarget.assignedDriverName} · {removeTarget.assignedVehicleName})
            </span>
          </label>
        )}
        {removeShare && (
          <label className="mt-3 flex items-start gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-3 text-sm font-semibold text-slate-700">
            <input
              type="checkbox"
              checked={removeRestorePrice}
              onChange={(e) => setRemoveRestorePrice(e.target.checked)}
              className="mt-0.5 h-4 w-4 accent-indigo-600"
            />
            <span>
              Eredeti ár visszaállítása: {formatPrice(removeShare.amount, group.sharedPrice?.currency)} →{" "}
              {formatPrice(removeShare.previousPrice, removeShare.previousCurrency)}
              <span className="mt-0.5 block text-[12px] font-medium text-slate-500">
                A közös ár többi része nem változik magától – utána érdemes újraosztani.
              </span>
            </span>
          </label>
        )}
        {group.members.length <= 2 && (
          <p className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[12.5px] font-semibold text-amber-800">
            Ezután csak 1 út marad a közös fuvarban. Adj hozzá újat, vagy bontsd szét.
          </p>
        )}
        <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button onClick={() => setRemoveTarget(null)} className={secondaryBtn}>
            Mégse
          </button>
          <button onClick={() => void confirmRemove()} disabled={busy !== null} className={dangerBtn}>
            {busy === "remove" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />} Kivétel
          </button>
        </div>
      </Modal>

      {/* Szétbontás */}
      <Modal open={dissolveOpen} onClose={() => setDissolveOpen(false)} title="Közös fuvar szétbontása">
        <p className="text-sm font-medium text-slate-600">
          A(z) {group.members.length} út újra önálló lesz. A foglalások és az utasok értesítései nem változnak.
        </p>
        {group.sharedPrice?.enabled && (
          <label className="mt-4 flex items-start gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-3 text-sm font-semibold text-slate-700">
            <input
              type="checkbox"
              checked={dissolveRestorePrices}
              onChange={(e) => setDissolveRestorePrices(e.target.checked)}
              className="mt-0.5 h-4 w-4 accent-indigo-600"
            />
            <span>Az eredeti (közös ár előtti) árak visszaállítása minden úton</span>
          </label>
        )}
        <label className="mt-4 flex items-start gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-3 text-sm font-semibold text-slate-700">
          <input
            type="checkbox"
            checked={dissolveRelease}
            onChange={(e) => setDissolveRelease(e.target.checked)}
            className="mt-0.5 h-4 w-4 accent-indigo-600"
          />
          <span>A sofőr és az autó visszavonása is minden útról (különben megmaradnak a mostani kiosztások)</span>
        </label>
        <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button onClick={() => setDissolveOpen(false)} className={secondaryBtn}>
            Mégse
          </button>
          <button onClick={() => void confirmDissolve()} disabled={busy !== null} className={dangerBtn}>
            {busy === "dissolve" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Split className="h-4 w-4" />} Szétbontás
          </button>
        </div>
      </Modal>

      {/* Út hozzáadása */}
      <Modal open={addOpen} onClose={() => setAddOpen(false)} title="Út hozzáadása a közös fuvarhoz" wide>
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <button onClick={() => setAddDate(shiftDay(addDate, -1))} className={`${secondaryBtn} px-3`} aria-label="Előző nap">
            <ChevronLeft className="h-4 w-4" />
          </button>
          <input type="date" value={addDate} onChange={(e) => e.target.value && setAddDate(e.target.value)} className={`${inputClass} w-auto`} />
          <button onClick={() => setAddDate(shiftDay(addDate, 1))} className={`${secondaryBtn} px-3`} aria-label="Következő nap">
            <ChevronRight className="h-4 w-4" />
          </button>
          <span className="text-sm font-bold text-slate-600">{formatHuDay(addDate)}</span>
        </div>
        {addLoading ? (
          <div className="flex items-center justify-center gap-2 py-10 text-sm font-semibold text-slate-500">
            <Loader2 className="h-5 w-5 animate-spin" /> Betöltés…
          </div>
        ) : (
          <ul className="max-h-[50dvh] space-y-2 overflow-y-auto pr-1">
            {addList.filter((b) => !memberIds.has(String(b._id))).length === 0 && (
              <li className="rounded-2xl border border-dashed border-slate-300 py-8 text-center text-sm font-semibold text-slate-500">
                Ezen a napon nincs hozzáadható foglalás.
              </li>
            )}
            {addList
              .filter((b) => !memberIds.has(String(b._id)))
              .map((b) => {
                const id = String(b._id);
                // Másik közös fuvarban lévő út is betehető: onnan átkerül ide (a 2-nél kevesebb útra fogyó fuvar beleolvad ebbe).
                const disabled = b.status === "cancelled";
                const inOther = !!b.rideGroupId && b.rideGroupId !== groupId;
                const sel = addSelected.has(id);
                return (
                  <li key={id}>
                    <button
                      type="button"
                      disabled={disabled}
                      onClick={() =>
                        setAddSelected((prev) => {
                          const n = new Set(prev);
                          if (n.has(id)) n.delete(id);
                          else n.add(id);
                          return n;
                        })
                      }
                      className={`flex w-full items-center gap-3 rounded-2xl border p-3 text-left transition ${
                        sel ? "border-indigo-400 bg-indigo-50" : disabled ? "cursor-not-allowed border-slate-200 bg-slate-50 opacity-60" : "border-slate-200 hover:bg-slate-50"
                      }`}
                    >
                      <span
                        className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border-2 ${sel ? "border-indigo-600 bg-indigo-600 text-white" : "border-slate-300"}`}
                      >
                        {sel && <Check className="h-3.5 w-3.5" strokeWidth={3} />}
                      </span>
                      <span className="font-mono font-black text-indigo-700">{b.pickupTime}</span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-bold text-slate-900">
                          {b.travelerName} {b.companyName && <span className="text-[11px] uppercase text-slate-400">· {b.companyName}</span>}
                        </span>
                        <span className="block truncate text-[12px] font-semibold text-slate-500">
                          {b.fromAddress} → {b.toAddress} · {b.travelers} fő
                        </span>
                      </span>
                      {inOther && b.rideGroupCode && (
                        <span className="flex shrink-0 flex-col items-end gap-0.5">
                          <GroupCodeChip code={b.rideGroupCode} />
                          <span className="text-[10.5px] font-bold text-indigo-600">{sel ? "átkerül ide" : "másik fuvarban"}</span>
                        </span>
                      )}
                      {b.status === "cancelled" && <span className="text-[11px] font-bold text-slate-500">Lemondva</span>}
                    </button>
                  </li>
                );
              })}
          </ul>
        )}
        <div className="mt-4 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button onClick={() => setAddOpen(false)} className={secondaryBtn}>
            Mégse
          </button>
          <button onClick={() => void addSelectedBookings()} disabled={addSelected.size === 0 || busy !== null} className={primaryBtn}>
            {busy === "add" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Link2 className="h-4 w-4" />} {addSelected.size || ""} út hozzáadása
          </button>
        </div>
      </Modal>

      <Toasts items={toasts.items} onDismiss={toasts.dismiss} />
    </PageShell>
  );
}
