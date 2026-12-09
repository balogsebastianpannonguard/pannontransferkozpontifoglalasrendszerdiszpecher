"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, Banknote, CarFront, ChevronRight, Link2, Loader2, Plus, Route, UserCircle2, Users2 } from "lucide-react";
import type { RideGroupKind, SharedPriceMode } from "@/lib/ride-groups-shared";
import { RIDE_GROUP_KIND_LABEL, SHARED_PRICE_MODE_LABEL } from "@/lib/ride-groups-shared";
import { formatPrice } from "@/lib/currency";

export interface RideGroupPanelMember {
  bookingId: string;
  bookingCode: string;
  travelerName?: string;
  companyName?: string;
  pickupTime?: string;
  travelers?: number;
  status?: string;
  missing?: boolean;
}

export interface RideGroupPanelData {
  id: string;
  groupCode: string;
  kind: RideGroupKind;
  driverName?: string;
  vehicleName?: string;
  driverNotifiedAt?: number;
  warningCount: number;
  /** Bekapcsolt közös ár esetén: a teljes ár és erre a foglalásra jutó rész. */
  sharedPrice?: { total: number; currency: string; mode: SharedPriceMode; share: number | null; outOfSync: boolean; perPerson?: boolean } | null;
  members: RideGroupPanelMember[];
}

export interface SameDayGroupOption {
  id: string;
  groupCode: string;
  kind: RideGroupKind;
  size: number;
  firstTime?: string;
  names: string;
}

export default function RideGroupPanel({
  bookingId,
  pickupDate,
  bookingStatus,
  group,
  sameDayGroups,
}: {
  bookingId: string;
  pickupDate: string;
  bookingStatus: string;
  group: RideGroupPanelData | null;
  sameDayGroups: SameDayGroupOption[];
}) {
  const router = useRouter();
  const [adding, setAdding] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const closed = bookingStatus === "cancelled" || bookingStatus === "completed";

  async function addTo(groupId: string) {
    setAdding(groupId);
    setError(null);
    try {
      const res = await fetch(`/api/ride-groups/${groupId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ action: "add", bookingIds: [bookingId] }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || "Nem sikerült hozzáadni.");
      router.push(`/ride-groups/${groupId}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Hiba történt.");
      setAdding(null);
    }
  }

  return (
    <section className="rounded-3xl bg-white shadow-2xl shadow-slate-900/[0.05] border border-slate-200/80 overflow-hidden">
      <div className="px-7 py-5 border-b border-slate-200/80 flex items-center gap-3.5">
        <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-indigo-600 to-violet-600 text-white shadow-sm flex items-center justify-center">
          <Link2 className="w-5 h-5" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="text-[10px] font-black tracking-[0.24em] uppercase text-slate-400 mb-0.5">Összeültetés</div>
          <h2 className="font-sans font-black text-[21px] tracking-tight text-slate-900 leading-none">
            {group ? "Közös fuvar része" : "Önálló út"}
          </h2>
        </div>
        {group && (
          <Link
            href={`/ride-groups/${group.id}`}
            className="inline-flex items-center gap-1.5 rounded-2xl bg-gradient-to-r from-indigo-600 to-violet-600 px-4 py-2.5 text-[11px] font-black uppercase tracking-wider text-white shadow-lg shadow-indigo-600/25 hover:-translate-y-0.5 transition"
          >
            Megnyitás <ChevronRight className="w-4 h-4" />
          </Link>
        )}
      </div>

      <div className="p-7">
        {group ? (
          <>
            <div className="mb-4 flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-2.5 py-1 font-mono text-[11px] font-black tracking-wider text-indigo-700">
                <Link2 className="h-3.5 w-3.5" /> {group.groupCode}
              </span>
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10.5px] font-black uppercase tracking-wider ${
                  group.kind === "chain" ? "border-sky-200 bg-sky-50 text-sky-700" : "border-violet-200 bg-violet-50 text-violet-700"
                }`}
              >
                {group.kind === "chain" ? <Route className="h-3.5 w-3.5" /> : <Users2 className="h-3.5 w-3.5" />}
                {RIDE_GROUP_KIND_LABEL[group.kind]}
              </span>
              {group.warningCount > 0 && (
                <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1 text-[10.5px] font-black uppercase tracking-wider text-amber-700">
                  <AlertTriangle className="h-3.5 w-3.5" /> {group.warningCount} figyelmeztetés
                </span>
              )}
            </div>

            <ol className="space-y-1.5">
              {group.members.map((m, i) => {
                const self = m.bookingId === bookingId;
                return (
                  <li key={m.bookingId}>
                    {m.missing ? (
                      <div className="flex items-center gap-2 rounded-xl px-3 py-2 text-[13px] font-semibold text-rose-600">
                        <span className="w-5 text-right font-mono text-[11px] text-slate-400">{i + 1}.</span>#{m.bookingCode} – törölt foglalás
                      </div>
                    ) : (
                      <Link
                        href={`/bookings/${m.bookingId}`}
                        aria-current={self ? "page" : undefined}
                        className={`flex items-center gap-2 rounded-xl px-3 py-2 text-[13px] transition ${
                          self ? "bg-indigo-50 ring-1 ring-indigo-200" : "hover:bg-slate-50"
                        }`}
                      >
                        <span className="w-5 shrink-0 text-right font-mono text-[11px] text-slate-400">{i + 1}.</span>
                        <span className="shrink-0 font-mono font-black tabular-nums text-indigo-700">{m.pickupTime || "--:--"}</span>
                        <span className={`min-w-0 truncate font-bold ${m.status === "cancelled" ? "text-slate-400 line-through" : "text-slate-800"}`}>
                          {m.travelerName}
                        </span>
                        {m.companyName && <span className="hidden shrink-0 text-[11px] font-bold uppercase text-slate-400 sm:inline">{m.companyName}</span>}
                        {self && <span className="shrink-0 text-[10px] font-black uppercase tracking-wider text-indigo-600">ez az út</span>}
                        <span className="ml-auto shrink-0 text-[11px] font-bold text-slate-500">{m.travelers ?? 0} fő</span>
                      </Link>
                    )}
                  </li>
                );
              })}
            </ol>

            <div className="mt-4 flex flex-wrap items-center gap-2 text-[12px] font-bold">
              {group.driverName ? (
                <>
                  <span className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2 py-1 text-slate-700">
                    <UserCircle2 className="h-3.5 w-3.5" /> {group.driverName}
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2 py-1 text-slate-700">
                    <CarFront className="h-3.5 w-3.5" /> {group.vehicleName}
                  </span>
                </>
              ) : (
                <span className="rounded-lg border border-dashed border-slate-300 px-2 py-1 italic text-slate-500">A közös fuvarnak még nincs sofőrje</span>
              )}
            </div>
            {group.sharedPrice && (
              <div className="mt-4 rounded-2xl border border-indigo-200 bg-indigo-50/60 p-3">
                <div className="flex items-center gap-2 text-[12.5px] font-bold text-indigo-900">
                  <Banknote className="h-4 w-4 shrink-0" />
                  <span className="min-w-0 flex-1">
                    Közös ár: {formatPrice(group.sharedPrice.total, group.sharedPrice.currency)} ({SHARED_PRICE_MODE_LABEL[group.sharedPrice.mode].toLowerCase()})
                  </span>
                  {group.sharedPrice.share != null && (
                    <span className="shrink-0 font-black tabular-nums">ebből: {formatPrice(group.sharedPrice.share, group.sharedPrice.currency)}</span>
                  )}
                </div>
                {group.sharedPrice.perPerson ? (
                  <p className="mt-1 text-[11.5px] font-medium leading-snug text-indigo-800/80">
                    Ez NI foglalás: az NI fejenként fizet, ezért ez az út a saját árát fizeti, a közös árból nem kap részt.
                  </p>
                ) : (
                  <p className="mt-1 text-[11.5px] font-medium leading-snug text-indigo-800/80">
                    Ennek az útnak az ára a közös árból jön. Ha itt kézzel átírod, a közös fuvarnál eltérés jelenik meg – az árat inkább a közös fuvar
                    oldalán oszd újra.
                  </p>
                )}
                {!group.sharedPrice.perPerson && group.sharedPrice.outOfSync && (
                  <p className="mt-1.5 text-[11.5px] font-bold text-amber-700">A közös ár szétosztása nem friss – nézd meg a közös fuvar oldalán.</p>
                )}
              </div>
            )}
            <p className="mt-3 text-[12px] font-medium leading-snug text-slate-500">
              A sofőrt és az autót, a sorrendet és az időpontokat a közös fuvar oldalán állítsd, így minden útra egyszerre érvényes. Az utas
              értesítése (Véglegesítés) továbbra is itt, foglalásonként történik.
            </p>
          </>
        ) : (
          <>
            <p className="text-[13px] font-medium leading-snug text-slate-600">
              Ez az út most önálló. Összeköthetsz vele más utakat, vagy összeültetheted az utasait másokkal egy autóba.
            </p>
            {closed ? (
              <p className="mt-3 text-[12px] font-semibold text-slate-400">Lezárt (befejezett vagy lemondott) foglalás nem ültethető össze.</p>
            ) : (
              <>
                <Link
                  href={`/ride-groups/new?date=${encodeURIComponent(pickupDate)}&with=${bookingId}`}
                  className="mt-4 inline-flex items-center gap-1.5 rounded-2xl border border-indigo-200 bg-indigo-50 px-4 py-2.5 text-[11px] font-black uppercase tracking-wider text-indigo-700 hover:bg-indigo-100 transition"
                >
                  <Plus className="h-4 w-4" /> Összeültetés más úttal
                </Link>
                {sameDayGroups.length > 0 && (
                  <div className="mt-5">
                    <div className="mb-2 text-[10px] font-black uppercase tracking-[0.18em] text-slate-400">Aznapi közös fuvarok</div>
                    <ul className="space-y-2">
                      {sameDayGroups.map((g) => (
                        <li key={g.id} className="flex items-center gap-3 rounded-2xl border border-slate-200 p-3">
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2 text-[12px] font-black text-slate-800">
                              <span className="font-mono text-indigo-700">{g.groupCode}</span>
                              <span className="text-slate-400">·</span>
                              <span>{RIDE_GROUP_KIND_LABEL[g.kind]}</span>
                              <span className="text-slate-400">·</span>
                              <span>{g.size} út{g.firstTime ? `, ${g.firstTime}-tól` : ""}</span>
                            </div>
                            <div className="truncate text-[12px] font-semibold text-slate-500">{g.names}</div>
                          </div>
                          <button
                            onClick={() => void addTo(g.id)}
                            disabled={adding !== null}
                            className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-indigo-600 px-3 py-2 text-[10.5px] font-black uppercase tracking-wider text-white disabled:opacity-50"
                          >
                            {adding === g.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />} Hozzáadás
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {error && <div className="mt-3 text-[12.5px] font-bold text-rose-600">{error}</div>}
              </>
            )}
          </>
        )}
      </div>
    </section>
  );
}
