"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  Link2,
  Loader2,
  Route,
  Search,
  Users2,
} from "lucide-react";
import type { Booking } from "@/lib/bookings";
import { getStatusDisplay } from "@/lib/booking-status";
import {
  computeGroupWarnings,
  RIDE_GROUP_KIND_HINT,
  RIDE_GROUP_KIND_LABEL,
  type RideGroupKind,
} from "@/lib/ride-groups-shared";
import {
  cardClass,
  formatHuDay,
  GroupCodeChip,
  inputClass,
  labelClass,
  PageShell,
  primaryBtn,
  secondaryBtn,
  shiftDay,
  todayKey,
  Toasts,
  useToasts,
  WarningList,
} from "../ui";

function sortKey(b: Pick<Booking, "pickupDate" | "pickupTime">) {
  return `${b.pickupDate || "9999-99-99"} ${b.pickupTime || "99:99"}`;
}

export default function NewRideGroupClient({
  initialDate,
  initialSelected,
  initialKind,
}: {
  initialDate: string;
  initialSelected: string[];
  initialKind: RideGroupKind;
}) {
  const router = useRouter();
  const toasts = useToasts();
  const [kind, setKind] = useState<RideGroupKind>(initialKind);
  const [date, setDate] = useState(initialDate || todayKey());
  const [dayBookings, setDayBookings] = useState<Booking[]>([]);
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);
  const [query, setQuery] = useState("");
  // A kijelölés napváltáskor is megmarad (így éjfélen átnyúló utak is összeköthetők).
  const [selected, setSelected] = useState<Map<string, Booking>>(new Map());
  // Az URL-ben érkező (pl. a foglalás oldaláról indított) foglalásokat az első betöltéskor jelöljük ki.
  const pendingInitial = useRef<string[]>(initialSelected);
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const requestKey = `${date}#${reloadTick}`;
  const loading = loadedKey !== requestKey;
  const { push: pushToast } = toasts;

  useEffect(() => {
    let ignore = false;
    (async () => {
      let list: Booking[] = [];
      try {
        const res = await fetch(`/api/bookings?fromDate=${date}&toDate=${date}`, { credentials: "include", cache: "no-store" });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data?.error || "Nem sikerült betölteni a foglalásokat.");
        list = (data.bookings || []).sort((a: Booking, b: Booking) => sortKey(a).localeCompare(sortKey(b)));
      } catch (err) {
        if (!ignore) pushToast("error", "Betöltési hiba", err instanceof Error ? err.message : undefined);
      }
      if (ignore) return;
      setDayBookings(list);
      setLoadedKey(requestKey);
      if (pendingInitial.current.length > 0) {
        const wanted = pendingInitial.current;
        pendingInitial.current = [];
        const found = list.filter((b) => b._id && wanted.includes(b._id) && b.status !== "cancelled");
        if (found.length > 0) {
          setSelected((prev) => {
            const next = new Map(prev);
            for (const b of found) next.set(b._id!, b);
            return next;
          });
        }
      }
    })();
    return () => {
      ignore = true;
    };
  }, [date, requestKey, pushToast]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return dayBookings;
    return dayBookings.filter((b) =>
      [b.bookingCode, b.travelerName, b.companyName, b.fromAddress, b.toAddress, b.assignedDriverName, b.assignedVehicleName, b.pickupTime]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q))
    );
  }, [dayBookings, query]);

  const selectedList = useMemo(
    () => Array.from(selected.values()).sort((a, b) => sortKey(a).localeCompare(sortKey(b))),
    [selected]
  );

  // Ha a kijelöltek közül valamelyik már közös fuvarban van, nem új fuvar készül: a többi abba kerül
  // (több érintett fuvarnál a legtöbb utat tartalmazóba, a többi beleolvad). A szerver ugyanígy dönt.
  const joinGroups = useMemo(() => {
    const byId = new Map<string, { id: string; code: string; count: number }>();
    for (const b of selectedList) {
      if (!b.rideGroupId) continue;
      const g = byId.get(b.rideGroupId) || { id: b.rideGroupId, code: b.rideGroupCode || "", count: 0 };
      g.count = Math.max(g.count, Number(b.rideGroupSize) || 0);
      byId.set(b.rideGroupId, g);
    }
    return Array.from(byId.values()).sort((a, b) => b.count - a.count);
  }, [selectedList]);
  const joinTarget = joinGroups[0] || null;
  const newForTarget = joinTarget ? selectedList.filter((b) => b.rideGroupId !== joinTarget.id).length : 0;

  const previewWarnings = useMemo(
    () => (selectedList.length >= 2 ? computeGroupWarnings({ kind, bookings: selectedList }) : []),
    [kind, selectedList]
  );

  const totals = useMemo(() => {
    const live = selectedList.filter((b) => b.status !== "cancelled");
    return {
      pax: live.reduce((s, b) => s + (Number(b.travelers) || 0), 0),
      luggage: live.reduce((s, b) => s + (Number(b.luggage) || 0), 0),
    };
  }, [selectedList]);

  function toggle(b: Booking) {
    if (!b._id) return;
    setSelected((prev) => {
      const next = new Map(prev);
      if (next.has(b._id!)) next.delete(b._id!);
      else next.set(b._id!, b);
      return next;
    });
  }

  async function create() {
    if (selectedList.length < 2) {
      toasts.push("error", "Legalább 2 foglalást jelölj ki.");
      return;
    }
    setSaving(true);
    try {
      const res = await fetch("/api/ride-groups", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ kind, bookingIds: selectedList.map((b) => b._id), note }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.group?._id) throw new Error(data?.error || "Nem sikerült létrehozni a közös fuvart.");
      router.push(`/ride-groups/${data.group._id}?${data.joined ? "joined=1" : "created=1"}`);
    } catch (err) {
      toasts.push("error", "Összeültetés sikertelen", err instanceof Error ? err.message : undefined);
      setSaving(false);
      setReloadTick((t) => t + 1);
    }
  }

  return (
    <PageShell>
      <header className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/ride-groups"
          className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-600 shadow-sm transition active:scale-95"
        >
          <ArrowLeft className="h-4 w-4" /> Összeültetés
        </Link>
      </header>

      <div className="mb-6">
        <div className="mb-1 flex items-center gap-2 text-[10px] font-black uppercase tracking-[0.22em] text-slate-400">
          <Link2 className="h-3.5 w-3.5 text-indigo-600" /> Új közös fuvar
        </div>
        <h1 className="font-serif text-[28px] font-bold leading-tight tracking-tight sm:text-[34px]">Összeültetés</h1>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-500">
          Válaszd ki, mit szeretnél, majd jelöld ki a foglalásokat. A sorrendet, az időpontokat, a sofőrt és az autót a következő lépésben
          állíthatod be.
        </p>
      </div>

      <div className="mb-6 grid grid-cols-1 gap-3 sm:grid-cols-2">
        {(["shared", "chain"] as RideGroupKind[]).map((k) => {
          const Icon = k === "chain" ? Route : Users2;
          const active = kind === k;
          return (
            <button
              key={k}
              type="button"
              onClick={() => setKind(k)}
              aria-pressed={active}
              className={`flex items-start gap-3 rounded-3xl border-2 bg-white p-5 text-left transition ${
                active ? "border-indigo-500 shadow-xl shadow-indigo-600/10 ring-4 ring-indigo-100" : "border-slate-200 hover:border-slate-300"
              }`}
            >
              <span
                className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl ${
                  active ? "bg-gradient-to-br from-indigo-600 to-violet-600 text-white" : "bg-slate-100 text-slate-500"
                }`}
              >
                <Icon className="h-5 w-5" />
              </span>
              <span className="min-w-0">
                <span className="block text-base font-black text-slate-900">{RIDE_GROUP_KIND_LABEL[k]}</span>
                <span className="mt-1 block text-[13px] font-medium leading-snug text-slate-500">{RIDE_GROUP_KIND_HINT[k]}</span>
              </span>
              {active && <Check className="ml-auto h-5 w-5 shrink-0 text-indigo-600" />}
            </button>
          );
        })}
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <section className={`${cardClass} p-4 sm:p-5 lg:col-span-2`}>
          <div className="mb-4 flex flex-wrap items-center gap-2">
            <button onClick={() => setDate(shiftDay(date, -1))} className={`${secondaryBtn} px-3`} aria-label="Előző nap">
              <ChevronLeft className="h-4 w-4" />
            </button>
            <label className="relative">
              <span className="sr-only">Nap</span>
              <CalendarDays className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="date"
                value={date}
                onChange={(e) => e.target.value && setDate(e.target.value)}
                className={`${inputClass} pl-9`}
              />
            </label>
            <button onClick={() => setDate(shiftDay(date, 1))} className={`${secondaryBtn} px-3`} aria-label="Következő nap">
              <ChevronRight className="h-4 w-4" />
            </button>
            <div className="relative min-w-[180px] flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Keresés: név, cég, cím, kód…"
                className={`${inputClass} pl-9`}
              />
            </div>
          </div>
          <div className="mb-3 text-sm font-black text-slate-700 first-letter:uppercase">{formatHuDay(date)}</div>

          {loading ? (
            <div className="flex items-center justify-center gap-2 py-12 text-sm font-semibold text-slate-500">
              <Loader2 className="h-5 w-5 animate-spin" /> Foglalások betöltése…
            </div>
          ) : visible.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 py-12 text-center text-sm font-semibold text-slate-500">
              Ezen a napon nincs {query ? "a keresésnek megfelelő " : ""}foglalás.
            </div>
          ) : (
            <ul className="space-y-2">
              {visible.map((b) => {
                const id = b._id || "";
                const isSel = selected.has(id);
                const inOther = !!b.rideGroupId;
                const cancelled = b.status === "cancelled";
                // A már közös fuvarban lévő út is kijelölhető: ekkor a többi kijelölt út ahhoz a fuvarhoz kerül.
                const disabled = cancelled;
                const st = getStatusDisplay(b.status);
                return (
                  <li key={id}>
                    <button
                      type="button"
                      onClick={() => !disabled && toggle(b)}
                      disabled={disabled}
                      aria-pressed={isSel}
                      className={`flex w-full items-start gap-3 rounded-2xl border p-3 text-left transition ${
                        isSel
                          ? "border-indigo-400 bg-indigo-50/70 ring-2 ring-indigo-100"
                          : disabled
                            ? "cursor-not-allowed border-slate-200 bg-slate-50 opacity-70"
                            : "border-slate-200 bg-white hover:border-indigo-200 hover:bg-indigo-50/30"
                      }`}
                    >
                      <span
                        className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border-2 ${
                          isSel ? "border-indigo-600 bg-indigo-600 text-white" : "border-slate-300 bg-white"
                        }`}
                      >
                        {isSel && <Check className="h-3.5 w-3.5" strokeWidth={3} />}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-[15px] font-black tabular-nums text-indigo-700">{b.pickupTime || "--:--"}</span>
                          <span className={`text-sm font-black ${cancelled ? "text-slate-400 line-through" : "text-slate-900"}`}>{b.travelerName}</span>
                          {b.companyName && <span className="text-[11px] font-bold uppercase tracking-wide text-slate-400">{b.companyName}</span>}
                          <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[9.5px] font-black uppercase tracking-wider ${st.chip}`}>
                            {st.label}
                          </span>
                          {inOther && b.rideGroupCode && <GroupCodeChip code={b.rideGroupCode} />}
                        </span>
                        <span className="mt-1 block truncate text-[12.5px] font-semibold text-slate-600">
                          {b.fromAddress} → {b.toAddress}
                        </span>
                        <span className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-[11.5px] font-bold text-slate-500">
                          <span>{b.travelers} fő · {b.luggage} csomag</span>
                          <span>#{b.bookingCode}</span>
                          {b.assignedDriverName ? (
                            <span>
                              {b.assignedDriverName} · {b.assignedVehicleName}
                            </span>
                          ) : (
                            <span className="italic">Nincs kiosztva</span>
                          )}
                          {inOther && (
                            <span className="text-indigo-600">
                              {isSel ? "Ehhez a közös fuvarhoz kerülnek a kijelöltek" : `Közös fuvarban (${b.rideGroupSize || "?"} út) – kijelölhető, a többi hozzá kerül`}
                            </span>
                          )}
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <aside className="space-y-4 lg:sticky lg:top-4 lg:self-start">
          <section className={`${cardClass} p-5`}>
            <div className={labelClass}>Kijelölve</div>
            <div className="mt-1 text-3xl font-black tabular-nums text-slate-900">
              {selectedList.length} <span className="text-base font-bold text-slate-400">út</span>
            </div>
            <div className="mt-1 text-sm font-semibold text-slate-500">
              {totals.pax} utas · {totals.luggage} csomag
            </div>
            {selectedList.length > 0 && (
              <ol className="mt-4 space-y-1.5 border-t border-slate-100 pt-3">
                {selectedList.map((b, i) => (
                  <li key={b._id} className="flex items-center gap-2 text-[13px]">
                    <span className="w-4 text-right font-mono text-[11px] text-slate-400">{i + 1}.</span>
                    <span className="font-mono font-black text-indigo-700">{b.pickupTime}</span>
                    <span className="min-w-0 flex-1 truncate font-bold text-slate-800">{b.travelerName}</span>
                    {b.pickupDate !== date && <span className="text-[10px] font-bold text-slate-400">{b.pickupDate.slice(5)}</span>}
                    <button
                      onClick={() => toggle(b)}
                      className="rounded-lg px-1.5 text-xs font-black text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                      aria-label={`${b.travelerName} kivétele`}
                    >
                      ✕
                    </button>
                  </li>
                ))}
              </ol>
            )}
          </section>

          {selectedList.length >= 2 && (
            <section className={`${cardClass} p-5`}>
              <div className={`${labelClass} mb-3`}>Előzetes ellenőrzés</div>
              <WarningList warnings={previewWarnings} emptyText="Nem találtam problémát." compact />
              <p className="mt-3 text-[11.5px] font-medium leading-snug text-slate-400">
                A férőhelyet és a sofőr ütközéseit a sofőr és az autó kiválasztása után ellenőrzöm.
              </p>
            </section>
          )}

          <section className={`${cardClass} p-5`}>
            <label className={labelClass} htmlFor="rg-note">
              Megjegyzés a fuvarhoz (opcionális)
            </label>
            <textarea
              id="rg-note"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              rows={3}
              maxLength={2000}
              placeholder="Pl. a 2. utast a hátsó bejáratnál kell felvenni."
              className={`${inputClass} mt-2 resize-y`}
            />
            <p className="mt-1 text-[11.5px] font-medium text-slate-400">A sofőr megkapja az összesítő e-mailben.</p>
            {joinTarget && newForTarget > 0 && (
              <div className="mt-4 rounded-2xl border border-indigo-200 bg-indigo-50 px-3 py-2.5 text-[12px] font-semibold leading-snug text-indigo-900">
                <div className="mb-1 flex items-center gap-2">
                  <GroupCodeChip code={joinTarget.code} />
                </div>
                {newForTarget} út bekerül ebbe a meglévő közös fuvarba. Az eddigi útjai, a sofőr, az autó és a típusa megmarad
                {joinGroups.length > 1 ? `; a(z) ${joinGroups.slice(1).map((g) => g.code).join(", ")} kijelölt útjai is ide kerülnek` : ""}.
              </div>
            )}
            <button
              onClick={() => void create()}
              disabled={saving || selectedList.length < 2 || (!!joinTarget && newForTarget === 0)}
              className={`${primaryBtn} mt-4 w-full py-3`}
            >
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Link2 className="h-4 w-4" />}
              {joinTarget ? `Hozzáadás: ${joinTarget.code}` : kind === "chain" ? "Utak összekötése" : "Utasok összeültetése"}
            </button>
            {selectedList.length < 2 && (
              <p className="mt-2 text-center text-[11.5px] font-semibold text-slate-400">Legalább 2 foglalást jelölj ki.</p>
            )}
            {!!joinTarget && newForTarget === 0 && selectedList.length >= 2 && (
              <p className="mt-2 text-center text-[11.5px] font-semibold text-slate-400">Ezek már mind ugyanabban a közös fuvarban vannak.</p>
            )}
          </section>
        </aside>
      </div>

      <Toasts items={toasts.items} onDismiss={toasts.dismiss} />
    </PageShell>
  );
}
