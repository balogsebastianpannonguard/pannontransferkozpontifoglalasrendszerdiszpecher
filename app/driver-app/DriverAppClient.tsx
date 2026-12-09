"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  CheckCircle2,
  ExternalLink,
  EyeOff,
  FlaskConical,
  KeyRound,
  Loader2,
  Mail,
  Phone,
  RefreshCw,
  ScrollText,
  ShieldAlert,
  Smartphone,
  XCircle,
} from "lucide-react";
import type { DriverAppDriver, DriverAppOverview } from "@/lib/driver-app-overview";
import { getStatusDisplay, type BookingStatus } from "@/lib/booking-status";
import DriverLogsModal from "./DriverLogsModal";
import DeviceLockSection from "./DeviceLockSection";
import { cardClass, formatHuDay, formatTs, labelClass, PageShell, secondaryBtn } from "../ride-groups/ui";

function Pill({ ok, children }: { ok: boolean; children: React.ReactNode }) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-bold ${
        ok ? "border-emerald-200 bg-emerald-50 text-emerald-700" : "border-slate-200 bg-slate-100 text-slate-500"
      }`}
    >
      {ok ? <CheckCircle2 className="h-3.5 w-3.5" /> : <XCircle className="h-3.5 w-3.5" />}
      {children}
    </span>
  );
}

function canLogIn(d: DriverAppDriver) {
  return d.appAccessEnabled && !d.blocked && (d.hasAttendancePassword || d.hasOwnPassword || d.hasDirectLink);
}

function DriverCard({
  d,
  attendanceConnected,
  saving,
  onToggle,
  onOpenLogs,
  appUrl,
  onChanged,
  onOpenDeviceLogs,
}: {
  d: DriverAppDriver;
  attendanceConnected: boolean;
  saving: boolean;
  onToggle: (enabled: boolean) => void;
  onOpenLogs: () => void;
  appUrl: string;
  onChanged: () => void;
  onOpenDeviceLogs: () => void;
}) {
  const initials = d.name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join("");
  return (
    <div className={`${cardClass} p-5`}>
      <div className="flex items-start gap-4">
        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-slate-700 to-slate-950 text-sm font-black text-white">
          {initials}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-serif text-lg font-bold tracking-tight text-slate-900">{d.name}</h3>
            {!d.appAccessEnabled ? (
              <span className="rounded-full bg-rose-100 px-2.5 py-0.5 text-[11px] font-black uppercase tracking-wider text-rose-700">
                Kikapcsolva
              </span>
            ) : d.blocked ? (
              <span className="rounded-full bg-rose-100 px-2.5 py-0.5 text-[11px] font-black uppercase tracking-wider text-rose-700">
                Letiltva
              </span>
            ) : canLogIn(d) ? (
              <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-black uppercase tracking-wider text-emerald-700">
                Be tud lépni
              </span>
            ) : !attendanceConnected ? (
              <span className="rounded-full bg-slate-200 px-2.5 py-0.5 text-[11px] font-black uppercase tracking-wider text-slate-600">
                Nem ellenőrizhető
              </span>
            ) : (
              <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-black uppercase tracking-wider text-amber-700">
                Nincs belépési mód
              </span>
            )}
          </div>
          <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-[13px] font-medium text-slate-500">
            <span className="inline-flex items-center gap-1">
              <Mail className="h-3.5 w-3.5" />
              {d.email}
            </span>
            {d.phone && (
              <span className="inline-flex items-center gap-1">
                <Phone className="h-3.5 w-3.5" />
                {d.phone}
              </span>
            )}
          </div>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1">
          <button
            type="button"
            role="switch"
            aria-checked={d.appAccessEnabled}
            aria-label={`${d.name} – Sofőr app hozzáférés`}
            disabled={saving}
            onClick={() => onToggle(!d.appAccessEnabled)}
            className={`relative h-8 w-14 rounded-full transition-colors disabled:opacity-60 ${
              d.appAccessEnabled ? "bg-emerald-500" : "bg-slate-300"
            }`}
          >
            <span
              className={`absolute top-1 flex h-6 w-6 items-center justify-center rounded-full bg-white shadow transition-all ${
                d.appAccessEnabled ? "left-7" : "left-1"
              }`}
            >
              {saving && <Loader2 className="h-3.5 w-3.5 animate-spin text-slate-400" />}
            </span>
          </button>
          <span className={`text-[10px] font-black uppercase tracking-wider ${d.appAccessEnabled ? "text-emerald-700" : "text-slate-500"}`}>
            {d.appAccessEnabled ? "App bekapcsolva" : "App kikapcsolva"}
          </span>
        </div>
      </div>

      {!d.appAccessEnabled && (
        <div className="mt-3 rounded-2xl border border-rose-200 bg-rose-50 px-3 py-2 text-[12px] font-medium text-rose-800">
          Ez a sofőr most semmilyen módon nem tud belépni a Sofőr appba (a Jelenléti ívet ez nem érinti).
          {d.appAccessChangedAt ? ` Kikapcsolva: ${formatTs(d.appAccessChangedAt)}${d.appAccessChangedBy ? ` · ${d.appAccessChangedBy}` : ""}` : ""}
        </div>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <Pill ok={d.hasAttendancePassword}>Jelenléti ív jelszó</Pill>
        <Pill ok={d.hasOwnPassword}>Saját jelszó</Pill>
        <Pill ok={d.hasDirectLink}>Egyedi belépési link</Pill>
        <button
          type="button"
          onClick={onOpenLogs}
          className="ml-auto inline-flex items-center gap-1.5 rounded-full border border-indigo-200 bg-indigo-50 px-3.5 py-1.5 text-[11px] font-black uppercase tracking-wider text-indigo-700 transition hover:bg-indigo-100"
        >
          <ScrollText className="h-3.5 w-3.5" /> Logok
        </button>
      </div>

      <DeviceLockSection d={d} appUrl={appUrl} onChanged={onChanged} onOpenLogs={onOpenDeviceLogs} />

      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-2xl border border-slate-200/80 bg-slate-50/80 px-3 py-2.5">
          <div className={labelClass}>Utolsó belépés</div>
          <div className="mt-1 text-[13px] font-bold text-slate-800">{d.lastLoginAt ? formatTs(d.lastLoginAt) : "Még soha"}</div>
        </div>
        <div className="rounded-2xl border border-slate-200/80 bg-slate-50/80 px-3 py-2.5">
          <div className={labelClass}>Appban látható</div>
          <div className="mt-1 text-[13px] font-bold text-slate-800">{d.visibleTrips.length} fuvar</div>
        </div>
        <div className="rounded-2xl border border-slate-200/80 bg-slate-50/80 px-3 py-2.5">
          <div className={labelClass}>Rejtett éles fuvar</div>
          <div className="mt-1 text-[13px] font-bold text-slate-800">{d.hiddenUpcomingLiveTrips} közelgő</div>
        </div>
        <div className="rounded-2xl border border-slate-200/80 bg-slate-50/80 px-3 py-2.5">
          <div className={labelClass}>Folyamatban</div>
          <div className="mt-1 text-[13px] font-bold text-slate-800">
            {d.inProgressTrip ? `#${d.inProgressTrip.bookingCode}` : "–"}
          </div>
        </div>
      </div>

      {d.visibleTrips.length > 0 && (
        <div className="mt-4 space-y-2">
          <div className={labelClass}>A sofőr ezeket látja az appban</div>
          {d.visibleTrips.map((t) => {
            const st = getStatusDisplay(t.status as BookingStatus);
            return (
              <Link
                key={t._id}
                href={`/bookings/${t._id}`}
                className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-2xl border border-slate-200/80 bg-white px-3 py-2 text-[13px] hover:border-indigo-300"
              >
                {t.isTest && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-black uppercase text-emerald-700">
                    <FlaskConical className="h-3 w-3" /> Teszt
                  </span>
                )}
                <span className="font-bold text-slate-900">
                  {formatHuDay(t.pickupDate)} {t.pickupTime}
                </span>
                <span className="min-w-0 flex-1 truncate text-slate-600">
                  {t.fromAddress} → {t.toAddress}
                </span>
                <span className="text-[11px] font-bold text-slate-500">
                  {st?.label ?? t.status}
                  {t.driverAcknowledged ? " · visszaigazolva" : " · nincs visszaigazolva"}
                </span>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default function DriverAppClient() {
  const [data, setData] = useState<DriverAppOverview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState<string | null>(null);
  // Napló ablak: sofőr azonosító, "all" = minden sofőr, null = zárva.
  const [logsFor, setLogsFor] = useState<{ id: string; category: string } | null>(null);
  const closeLogs = useCallback(() => setLogsFor(null), []);

  const fetchData = useCallback(async () => {
    try {
      const res = await fetch("/api/driver-app", { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error || "Hiba történt");
      setData(json as DriverAppOverview);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Hiba történt");
    } finally {
      setLoading(false);
    }
  }, []);

  const silentReload = useCallback(() => void fetchData(), [fetchData]);

  const load = useCallback(() => {
    setLoading(true);
    setError(null);
    void fetchData();
  }, [fetchData]);

  useEffect(() => {
    // Első betöltés: a loading már alapból true, itt nem állítunk állapotot szinkron módon.
    const t = setTimeout(() => void fetchData(), 0);
    return () => clearTimeout(t);
  }, [fetchData]);

  const toggleAccess = useCallback(async (d: DriverAppDriver, enabled: boolean) => {
    setSavingId(d.id);
    setError(null);
    try {
      const res = await fetch("/api/driver-app", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ driverId: d.id, enabled }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json?.error || "Nem sikerült menteni");
      setData((prev) =>
        prev
          ? {
              ...prev,
              drivers: prev.drivers.map((x) =>
                x.id === d.id ? { ...x, appAccessEnabled: enabled, appAccessChangedAt: Date.now() } : x
              ),
            }
          : prev
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Nem sikerült menteni");
    } finally {
      setSavingId(null);
    }
  }, []);

  const drivers = data?.drivers ?? [];
  const loginReady = drivers.filter(canLogIn).length;
  const everLoggedIn = drivers.filter((d) => d.lastLoginAt).length;
  const hiddenTotal = drivers.reduce((s, d) => s + d.hiddenUpcomingLiveTrips, 0);

  return (
    <PageShell>
      {logsFor && (
        <DriverLogsModal
          drivers={drivers.map((d) => ({
            id: d.id,
            name: d.name,
            email: d.email,
            devices: d.devices.map((dev) => ({ id: dev.id, label: dev.label })),
          }))}
          initialDriverId={logsFor.id}
          initialCategory={logsFor.category}
          onClose={closeLogs}
        />
      )}
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link href="/" className={secondaryBtn} aria-label="Vissza">
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <div>
            <h1 className="flex items-center gap-2 font-serif text-2xl font-bold tracking-tight text-slate-900">
              <Smartphone className="h-6 w-6 text-indigo-600" /> Sofőr applikáció
            </h1>
            <p className="text-sm font-medium text-slate-500">Csak adminok látják · a Sofőr app sofőrjei és állapota</p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => setLogsFor({ id: "all", category: "" })}
            className="inline-flex items-center gap-2 rounded-2xl bg-indigo-600 px-4 py-2.5 text-xs font-black uppercase tracking-wider text-white shadow-md shadow-indigo-600/25 transition hover:bg-indigo-700"
          >
            <ScrollText className="h-4 w-4" /> Logok
          </button>
          {data?.appUrl && (
            <a href={data.appUrl} target="_blank" rel="noreferrer" className={secondaryBtn}>
              <ExternalLink className="h-4 w-4" /> App megnyitása
            </a>
          )}
          <button onClick={load} className={secondaryBtn} disabled={loading}>
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />} Frissítés
          </button>
        </div>
      </div>

      {data?.onlyTestTrips && (
        <div className="mb-5 flex items-start gap-3 rounded-3xl border border-amber-200 bg-amber-50 px-5 py-4 text-amber-900">
          <EyeOff className="mt-0.5 h-5 w-5 shrink-0" />
          <div className="text-sm">
            <div className="font-black">Az éles fuvarok rejtve vannak a Sofőr appban</div>
            <div className="mt-0.5 font-medium">
              A sofőrök jelenleg csak a TESZT foglalásokat látják. A diszpécserben a kiosztás változatlan
              {hiddenTotal > 0 ? ` – most ${hiddenTotal} közelgő kiküldött éles fuvar nem jelenik meg nekik.` : "."}
            </div>
          </div>
        </div>
      )}

      {data && !data.attendanceConnected && (
        <div className="mb-5 flex items-start gap-3 rounded-3xl border border-rose-200 bg-rose-50 px-5 py-4 text-sm font-medium text-rose-800">
          <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0" /> A Jelenléti ív adatbázisa nem érhető el – a jelszó-állapot nem ellenőrizhető.
        </div>
      )}

      {error && (
        <div className="mb-5 rounded-3xl border border-rose-200 bg-rose-50 px-5 py-4 text-sm font-bold text-rose-700">{error}</div>
      )}

      {data && (
        <div className="mb-6 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className={`${cardClass} p-5`}>
            <div className={labelClass}>Sofőrök az appban</div>
            <div className="mt-1 font-serif text-3xl font-bold text-slate-900">{drivers.length}</div>
          </div>
          <div className={`${cardClass} p-5`}>
            <div className={labelClass}>
              <KeyRound className="mr-1 inline h-3 w-3" />
              Be tud lépni
            </div>
            <div className="mt-1 font-serif text-3xl font-bold text-slate-900">
              {loginReady} <span className="text-base text-slate-400">/ {drivers.length}</span>
            </div>
          </div>
          <div className={`${cardClass} p-5`}>
            <div className={labelClass}>Belépett már</div>
            <div className="mt-1 font-serif text-3xl font-bold text-slate-900">
              {everLoggedIn} <span className="text-base text-slate-400">/ {drivers.length}</span>
            </div>
          </div>
        </div>
      )}

      {loading && !data ? (
        <div className="flex justify-center py-20">
          <Loader2 className="h-8 w-8 animate-spin text-slate-400" />
        </div>
      ) : (
        <div className="space-y-4">
          {drivers.map((d) => (
            <DriverCard
              key={d.id}
              d={d}
              attendanceConnected={data?.attendanceConnected ?? false}
              saving={savingId === d.id}
              onToggle={(enabled) => void toggleAccess(d, enabled)}
              onOpenLogs={() => setLogsFor({ id: d.id, category: "" })}
              onOpenDeviceLogs={() => setLogsFor({ id: d.id, category: "device" })}
              appUrl={data?.appUrl || ""}
              onChanged={silentReload}
            />
          ))}
          {data && drivers.length === 0 && (
            <div className={`${cardClass} p-8 text-center text-sm font-medium text-slate-500`}>Nincs sofőr a Sofőr appban.</div>
          )}
        </div>
      )}

      {data && <p className="mt-6 text-center text-xs font-medium text-slate-400">Frissítve: {formatTs(data.generatedAt)}</p>}
    </PageShell>
  );
}
