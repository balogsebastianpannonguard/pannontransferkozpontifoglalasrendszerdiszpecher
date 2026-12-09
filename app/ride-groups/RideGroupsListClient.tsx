"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  CarFront,
  ChevronRight,
  Link2,
  Loader2,
  Plus,
  RefreshCw,
  Send,
  UserCircle2,
  X,
} from "lucide-react";
import type { RideGroup } from "@/lib/ride-groups-shared";
import { sumPricesByCurrency } from "@/lib/ride-groups-shared";
import { getStatusDisplay, type BookingStatus } from "@/lib/booking-status";
import {
  cardClass,
  formatHuDay,
  formatPriceTotals,
  formatTs,
  GroupCodeChip,
  KindBadge,
  PageShell,
  primaryBtn,
  secondaryBtn,
  shiftDay,
  todayKey,
} from "./ui";

interface MiniBooking {
  _id: string;
  bookingCode: string;
  travelerName: string;
  companyName?: string;
  pickupDate: string;
  pickupTime: string;
  fromAddress: string;
  toAddress: string;
  travelers: number;
  luggage: number;
  status: BookingStatus;
  price?: number;
  priceCurrency?: string;
}

type Tab = "upcoming" | "past" | "dissolved";

const TABS: { id: Tab; label: string }[] = [
  { id: "upcoming", label: "Közelgő" },
  { id: "past", label: "Korábbi" },
  { id: "dissolved", label: "Szétbontott" },
];

export default function RideGroupsListClient() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const driverId = searchParams.get("driverId") || "";
  const vehicleId = searchParams.get("vehicleId") || "";
  const [tab, setTab] = useState<Tab>("upcoming");
  const [groups, setGroups] = useState<RideGroup[]>([]);
  const [bookings, setBookings] = useState<Record<string, MiniBooking>>({});
  const [error, setError] = useState<string | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);
  // Melyik lekérdezés eredménye látszik – ha eltér a mostanitól, töltünk.
  const [loadedKey, setLoadedKey] = useState<string | null>(null);

  const query = useMemo(() => {
    const qs = new URLSearchParams();
    const today = todayKey();
    if (tab === "dissolved") qs.set("status", "dissolved");
    else if (tab === "upcoming") qs.set("fromDate", today);
    else qs.set("toDate", shiftDay(today, -1));
    if (driverId) qs.set("driverId", driverId);
    if (vehicleId) qs.set("vehicleId", vehicleId);
    return qs.toString();
  }, [tab, driverId, vehicleId]);
  const requestKey = `${query}#${refreshTick}`;
  const loading = loadedKey !== requestKey;

  useEffect(() => {
    let ignore = false;
    (async () => {
      let nextGroups: RideGroup[] = [];
      let nextBookings: Record<string, MiniBooking> = {};
      let nextError: string | null = null;
      try {
        const res = await fetch(`/api/ride-groups?${query}`, { credentials: "include", cache: "no-store" });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data?.error || "Nem sikerült betölteni a közös fuvarokat.");
        const list: RideGroup[] = data.groups || [];
        // Korábbiaknál a legutóbbi elöl.
        nextGroups = tab === "past" ? [...list].reverse() : list;
        nextBookings = data.bookings || {};
      } catch (err) {
        nextError = err instanceof Error ? err.message : "Hiba történt.";
      }
      if (ignore) return;
      setGroups(nextGroups);
      setBookings(nextBookings);
      setError(nextError);
      setLoadedKey(requestKey);
    })();
    return () => {
      ignore = true;
    };
  }, [query, requestKey, tab]);

  const load = useCallback(() => setRefreshTick((t) => t + 1), []);

  const byDay = useMemo(() => {
    const map = new Map<string, RideGroup[]>();
    for (const g of groups) {
      const key = g.date || "Ismeretlen nap";
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(g);
    }
    return Array.from(map.entries());
  }, [groups]);

  const filterLabel = useMemo(() => {
    if (!driverId && !vehicleId) return null;
    const g = groups.find((x) => (driverId && x.driverId === driverId) || (vehicleId && x.vehicleId === vehicleId));
    if (driverId) return `Sofőr: ${g?.driverName || "kiválasztott sofőr"}`;
    return `Autó: ${g?.vehicleName || "kiválasztott autó"}`;
  }, [driverId, vehicleId, groups]);

  return (
    <PageShell>
      <header className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/"
          className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-600 shadow-sm transition active:scale-95"
        >
          <ArrowLeft className="h-4 w-4" /> Központi naptár
        </Link>
        <div className="flex items-center gap-2">
          <button onClick={load} className={secondaryBtn}>
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} /> Frissítés
          </button>
          <button onClick={() => router.push("/ride-groups/new")} className={primaryBtn}>
            <Plus className="h-4 w-4" /> Új összeültetés
          </button>
        </div>
      </header>

      <div className="mb-6">
        <div className="mb-1 flex items-center gap-2 text-[10px] font-black uppercase tracking-[0.22em] text-slate-400">
          <Link2 className="h-3.5 w-3.5 text-indigo-600" /> Pannon Transfer · Diszpécser Központ
        </div>
        <h1 className="font-serif text-[30px] font-bold leading-tight tracking-tight sm:text-[36px]">Összeültetés</h1>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-500">
          Itt kötheted össze az utakat, vagy ültetheted össze több foglalás utasait egy autóba. Minden kézzel történik, a rendszer csak
          figyelmeztet, ha valami nem stimmel (férőhely, időpont, ütközés).
        </p>
      </div>

      <div className="mb-5 flex flex-wrap items-center gap-2">
        {TABS.map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={`rounded-2xl border px-4 py-2 text-xs font-black uppercase tracking-wider transition ${
              tab === t.id
                ? "border-indigo-600 bg-indigo-600 text-white shadow-lg shadow-indigo-600/25"
                : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
            }`}
          >
            {t.label}
          </button>
        ))}
        {filterLabel && (
          <button
            onClick={() => router.push("/ride-groups")}
            className="inline-flex items-center gap-1.5 rounded-2xl border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs font-bold text-indigo-700"
          >
            {filterLabel} <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {error && (
        <div className="mb-5 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-700">{error}</div>
      )}

      {loading && groups.length === 0 ? (
        <div className={`${cardClass} flex items-center justify-center gap-2 py-16 text-sm font-semibold text-slate-500`}>
          <Loader2 className="h-5 w-5 animate-spin" /> Betöltés…
        </div>
      ) : groups.length === 0 ? (
        <div className={`${cardClass} px-6 py-16 text-center`}>
          <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-3xl border border-indigo-100 bg-indigo-50">
            <Link2 className="h-8 w-8 text-indigo-400" />
          </div>
          <div className="font-serif text-xl font-bold text-slate-700">Nincs közös fuvar</div>
          <p className="mx-auto mt-2 max-w-md text-sm text-slate-500">
            {tab === "upcoming"
              ? "Jelölj ki több foglalást, és ültesd össze őket, vagy kösd össze az utakat."
              : "Ebben a nézetben nincs megjeleníthető közös fuvar."}
          </p>
          {tab === "upcoming" && (
            <button onClick={() => router.push("/ride-groups/new")} className={`${primaryBtn} mt-6`}>
              <Plus className="h-4 w-4" /> Új összeültetés
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-8">
          {byDay.map(([day, list]) => (
            <section key={day}>
              <h2 className="mb-3 text-sm font-black tracking-tight text-slate-700 first-letter:uppercase">{formatHuDay(day)}</h2>
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                {list.map((g) => {
                  const members = g.members.map((m) => bookings[m.bookingId]).filter(Boolean) as MiniBooking[];
                  const live = members.filter((b) => b.status !== "cancelled");
                  const pax = live.reduce((s, b) => s + (Number(b.travelers) || 0), 0);
                  const luggage = live.reduce((s, b) => s + (Number(b.luggage) || 0), 0);
                  const missing = g.members.length - members.length;
                  return (
                    <Link
                      key={g._id}
                      href={`/ride-groups/${g._id}`}
                      className={`${cardClass} group block p-5 transition hover:-translate-y-0.5 hover:shadow-2xl ${
                        g.status === "dissolved" ? "opacity-70" : ""
                      }`}
                    >
                      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <GroupCodeChip code={g.groupCode} />
                          <KindBadge kind={g.kind} size="sm" />
                          {g.status === "dissolved" && (
                            <span className="rounded-full border border-slate-300 bg-slate-100 px-2 py-0.5 text-[9.5px] font-black uppercase tracking-wider text-slate-600">
                              Szétbontva
                            </span>
                          )}
                        </div>
                        <ChevronRight className="h-5 w-5 text-slate-300 transition group-hover:translate-x-0.5 group-hover:text-indigo-500" />
                      </div>

                      <ol className="space-y-1.5">
                        {g.members.map((m, i) => {
                          const b = bookings[m.bookingId];
                          if (!b) {
                            return (
                              <li key={m.bookingId} className="flex items-center gap-2 text-[13px] font-semibold text-rose-600">
                                <span className="w-5 text-right font-mono text-[11px] text-slate-400">{i + 1}.</span>
                                #{m.bookingCode} – törölt foglalás
                              </li>
                            );
                          }
                          const st = getStatusDisplay(b.status);
                          return (
                            <li key={m.bookingId} className="flex min-w-0 items-center gap-2 text-[13px]">
                              <span className="w-5 shrink-0 text-right font-mono text-[11px] text-slate-400">{i + 1}.</span>
                              <span className="shrink-0 font-mono font-black tabular-nums text-indigo-700">{b.pickupTime || "--:--"}</span>
                              <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${st.dot}`} title={st.label} />
                              <span className={`min-w-0 truncate font-bold ${b.status === "cancelled" ? "text-slate-400 line-through" : "text-slate-800"}`}>
                                {b.travelerName}
                              </span>
                              {b.companyName && <span className="hidden shrink-0 truncate text-[11px] font-bold uppercase text-slate-400 sm:inline">{b.companyName}</span>}
                              <span className="ml-auto shrink-0 text-[11px] font-bold text-slate-500">{b.travelers} fő</span>
                            </li>
                          );
                        })}
                      </ol>

                      <div className="mt-4 grid grid-cols-2 gap-3 border-t border-slate-100 pt-3 text-[12px] font-semibold text-slate-600 sm:grid-cols-4">
                        <div>
                          <div className="text-[9.5px] font-black uppercase tracking-wider text-slate-400">Utak</div>
                          {g.members.length} db{missing > 0 && <span className="text-rose-600"> ({missing} törölt)</span>}
                        </div>
                        <div>
                          <div className="text-[9.5px] font-black uppercase tracking-wider text-slate-400">Utas / csomag</div>
                          {pax} fő · {luggage} db
                        </div>
                        <div className="col-span-2">
                          <div className="text-[9.5px] font-black uppercase tracking-wider text-slate-400">Összesen (tájékoztató)</div>
                          {formatPriceTotals(sumPricesByCurrency(members))}
                        </div>
                      </div>

                      <div className="mt-3 flex flex-wrap items-center gap-2 text-[12px] font-bold">
                        {g.driverName || g.vehicleName ? (
                          <>
                            <span className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2 py-1 text-slate-700">
                              <UserCircle2 className="h-3.5 w-3.5" /> {g.driverName || "–"}
                            </span>
                            <span className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2 py-1 text-slate-700">
                              <CarFront className="h-3.5 w-3.5" /> {g.vehicleName || "–"}
                            </span>
                          </>
                        ) : (
                          <span className="rounded-lg border border-dashed border-slate-300 px-2 py-1 italic text-slate-500">Még nincs kiosztva</span>
                        )}
                        {g.driverNotifiedAt ? (
                          <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2 py-1 text-emerald-700" title={formatTs(g.driverNotifiedAt)}>
                            <Send className="h-3.5 w-3.5" /> Sofőr értesítve
                          </span>
                        ) : null}
                      </div>
                    </Link>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}
    </PageShell>
  );
}
