"use client";

import { useEffect, useState } from "react";
import { Copy, Loader2, Lock, LockOpen, ScrollText, ShieldAlert, ShieldCheck, TabletSmartphone, Trash2, X } from "lucide-react";
import type { DriverAppDriver } from "@/lib/driver-app-overview";
import { formatTs } from "../ride-groups/ui";

const smallBtn =
  "inline-flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-[11px] font-black uppercase tracking-wider transition disabled:pointer-events-none disabled:opacity-50";

function formatCode(code: string) {
  return `${code.slice(0, 4)} ${code.slice(4)}`;
}

/**
 * Készülékhez kötés egy sofőr kártyáján (csak admin): párosító kód kérése, a párosított
 * készülékek listája, zár feloldása. A párosítás a tableten a Sofőr app /eszkoz oldalán történik.
 */
export default function DeviceLockSection({
  d,
  appUrl,
  onChanged,
  onOpenLogs,
}: {
  d: DriverAppDriver;
  appUrl: string;
  /** Csendes újratöltés (a kártya adatai frissülnek). */
  onChanged: () => void;
  /** A sofőr naplójának megnyitása a készülék eseményekre szűrve. */
  onOpenLogs: () => void;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pairing, setPairing] = useState<{ code: string; expiresAt: number; devicesBefore: number } | null>(null);
  const [justPaired, setJustPaired] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState<string | null>(null);
  const [now, setNow] = useState(0);
  const [copied, setCopied] = useState(false);

  const call = async (key: string, body: Record<string, unknown>) => {
    setBusy(key);
    setError(null);
    try {
      const res = await fetch("/api/driver-app", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ driverId: d.id, ...body }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json?.error || "Nem sikerült");
      return json as Record<string, unknown>;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Nem sikerült");
      return null;
    } finally {
      setBusy(null);
    }
  };

  // Amíg él a kód: másodpercenként visszaszámlálás, 4 mp-enként megnézzük, párosítottak-e már.
  const pairingActive = pairing !== null;
  useEffect(() => {
    if (!pairingActive) return;
    const tick = window.setInterval(() => setNow(Date.now()), 1000);
    const poll = window.setInterval(() => onChanged(), 4000);
    return () => {
      window.clearInterval(tick);
      window.clearInterval(poll);
    };
  }, [pairingActive, onChanged]);

  // Sikeres párosítás észlelése: több készülék lett, mint a kód kérésekor.
  const devicesCount = d.devices.length;
  const pairedNow = pairing !== null && devicesCount > pairing.devicesBefore;
  useEffect(() => {
    if (!pairedNow) return;
    const t = window.setTimeout(() => {
      setPairing(null);
      setJustPaired(true);
    }, 0);
    return () => window.clearTimeout(t);
  }, [pairedNow]);

  const startPairing = async () => {
    setJustPaired(false);
    const json = await call("pairing", { action: "device.pairing" });
    if (json && typeof json.code === "string" && typeof json.expiresAt === "number") {
      setNow(Date.now());
      setPairing({ code: json.code, expiresAt: json.expiresAt, devicesBefore: d.devices.length });
    }
  };

  const setLock = async (enabled: boolean) => {
    if (await call("lock", { action: "device.lock", enabled })) onChanged();
  };

  const removeDevice = async (deviceId: string) => {
    setConfirmRemove(null);
    if (await call(`remove-${deviceId}`, { action: "device.remove", deviceId })) onChanged();
  };

  const secondsLeft = pairing ? Math.max(0, Math.round((pairing.expiresAt - (now || pairing.expiresAt - 900_000)) / 1000)) : 0;
  const expired = pairing !== null && now > 0 && now >= pairing.expiresAt;
  const pairUrl = `${appUrl.replace(/^https?:\/\//, "")}/eszkoz`;
  const lockedWithoutDevice = d.deviceLockEnabled && d.devices.length === 0;

  return (
    <div className="mt-4 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3.5">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${d.deviceLockEnabled ? "bg-indigo-600 text-white" : "bg-slate-200 text-slate-600"}`}>
          {d.deviceLockEnabled ? <Lock className="h-[18px] w-[18px]" /> : <TabletSmartphone className="h-[18px] w-[18px]" />}
        </span>
        <div className="min-w-0 flex-1">
          <div className="text-[13px] font-black text-slate-900">Készülékhez kötés</div>
          <div className={`text-[12px] font-medium ${d.deviceLockEnabled ? "text-indigo-700" : "text-slate-500"}`}>
            {d.deviceLockEnabled
              ? "Bekapcsolva – ezzel a fiókkal csak a párosított készülékről lehet belépni"
              : "Nincs bekapcsolva – a sofőr bármilyen készülékről beléphet"}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={onOpenLogs} className={`${smallBtn} border-violet-200 bg-violet-50 text-violet-700 hover:bg-violet-100`}>
            <ScrollText className="h-3.5 w-3.5" /> Készülék napló
          </button>
          {d.deviceLockEnabled ? (
            <button type="button" disabled={busy !== null} onClick={() => void setLock(false)} className={`${smallBtn} border-slate-200 bg-white text-slate-700 hover:border-slate-300`}>
              {busy === "lock" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <LockOpen className="h-3.5 w-3.5" />} Zár feloldása
            </button>
          ) : (
            d.devices.length > 0 && (
              <button type="button" disabled={busy !== null} onClick={() => void setLock(true)} className={`${smallBtn} border-slate-200 bg-white text-slate-700 hover:border-slate-300`}>
                {busy === "lock" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Lock className="h-3.5 w-3.5" />} Zár bekapcsolása
              </button>
            )
          )}
          {!pairing && (
            <button type="button" disabled={busy !== null} onClick={() => void startPairing()} className={`${smallBtn} border-indigo-600 bg-indigo-600 text-white hover:bg-indigo-700`}>
              {busy === "pairing" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <TabletSmartphone className="h-3.5 w-3.5" />}
              {d.devices.length > 0 ? "Másik készülék párosítása" : "Készülék párosítása"}
            </button>
          )}
        </div>
      </div>

      {error && <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-[12.5px] font-bold text-rose-700">{error}</div>}

      {lockedWithoutDevice && !pairing && (
        <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-[12.5px] font-bold text-rose-700">
          A zár be van kapcsolva, de nincs párosított készülék – a sofőr most sehonnan nem tud belépni. Párosíts egy készüléket, vagy oldd fel a zárat.
        </div>
      )}

      {justPaired && (
        <div className="mt-3 flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-[12.5px] font-bold text-emerald-800">
          <ShieldCheck className="mt-px h-4 w-4 shrink-0" />
          <span className="flex-1">Sikerült: a készülék párosítva, a zár bekapcsolt. {d.name} mostantól csak erről a készülékről tud belépni.</span>
          <button type="button" onClick={() => setJustPaired(false)} aria-label="Bezárás" className="text-emerald-700/70 hover:text-emerald-900">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {pairing && (
        <div className="mt-3 rounded-2xl border border-indigo-200 bg-white p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="text-[10px] font-black uppercase tracking-[0.18em] text-indigo-600">Párosító kód – {d.name}</div>
              <div className={`mt-1 font-mono text-4xl font-black tracking-[0.12em] ${expired ? "text-slate-300 line-through" : "text-slate-900"}`}>
                {formatCode(pairing.code)}
              </div>
              <div className={`mt-1 text-[12px] font-bold ${expired ? "text-rose-600" : "text-slate-500"}`}>
                {expired
                  ? "A kód lejárt – kérj újat."
                  : `Még ${Math.floor(secondsLeft / 60)}:${String(secondsLeft % 60).padStart(2, "0")} percig érvényes · egyszer használható`}
              </div>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard?.writeText(pairing.code).then(() => {
                    setCopied(true);
                    window.setTimeout(() => setCopied(false), 1500);
                  });
                }}
                className={`${smallBtn} border-slate-200 bg-white text-slate-700 hover:border-slate-300`}
              >
                <Copy className="h-3.5 w-3.5" /> {copied ? "Másolva" : "Másolás"}
              </button>
              <button type="button" onClick={() => setPairing(null)} className={`${smallBtn} border-slate-200 bg-white text-slate-700 hover:border-slate-300`}>
                <X className="h-3.5 w-3.5" /> Bezárás
              </button>
            </div>
          </div>
          <ol className="mt-3 space-y-1.5 text-[13px] font-medium leading-snug text-slate-700">
            <li>
              <strong className="font-black text-slate-900">1.</strong> A tableten abban a böngészőben, amelyikből a Sofőr app ikonja a kezdőképernyőre került (általában Chrome), nyisd meg:{" "}
              <span className="rounded-md bg-slate-900 px-1.5 py-0.5 font-mono text-[12px] font-bold text-white">{pairUrl}</span>
            </li>
            <li>
              <strong className="font-black text-slate-900">2.</strong> Írd be a fenti 8 számjegyű kódot, és nyomd meg a „Készülék párosítása” gombot.
            </li>
            <li>
              <strong className="font-black text-slate-900">3.</strong> Ez az ablak magától jelzi, ha sikerült. Utána {d.name} csak arról a tabletről tud belépni.
            </li>
          </ol>
          {!expired && (
            <div className="mt-3 flex items-center gap-2 text-[12px] font-bold text-indigo-600">
              <Loader2 className="h-3.5 w-3.5 animate-spin" /> Várakozás a tabletre…
            </div>
          )}
        </div>
      )}

      {(d.deviceLockEnabled || d.deviceDeniedCount > 0) && (
        <div
          className={`mt-3 flex items-start gap-2 rounded-xl border px-3 py-2 text-[12.5px] font-bold ${
            d.deviceDeniedCount > 0 ? "border-rose-200 bg-rose-50 text-rose-700" : "border-emerald-200 bg-emerald-50 text-emerald-800"
          }`}
        >
          {d.deviceDeniedCount > 0 ? <ShieldAlert className="mt-px h-4 w-4 shrink-0" /> : <ShieldCheck className="mt-px h-4 w-4 shrink-0" />}
          <span>
            {d.deviceDeniedCount > 0
              ? `Más készülékről ${d.deviceDeniedCount} alkalommal próbáltak belépni ezzel a fiókkal – mindet elutasítottuk. Utoljára: ${
                  d.deviceDeniedLastAt ? formatTs(d.deviceDeniedLastAt) : "–"
                }. A részletek a Készülék naplóban.`
              : "Más készülékről még senki nem próbált belépni ezzel a fiókkal."}
          </span>
        </div>
      )}

      {d.devices.length > 0 && (
        <ul className="mt-3 space-y-2">
          {d.devices.map((dev) => (
            <li key={dev.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-slate-200 bg-white px-3 py-2.5">
              <TabletSmartphone className="h-5 w-5 shrink-0 text-indigo-600" />
              <div className="min-w-0 flex-1">
                <div className="text-[13px] font-black text-slate-900 [overflow-wrap:anywhere]">
                  {dev.label}
                  {(dev.platform || dev.screen) && (
                    <span className="ml-2 text-[11.5px] font-medium text-slate-500">{[dev.platform, dev.screen].filter(Boolean).join(" · ")}</span>
                  )}
                </div>
                <div className="text-[11.5px] font-medium text-slate-500">
                  Párosítva: {dev.pairedAt ? formatTs(dev.pairedAt) : "–"}
                  {dev.pairedBy ? ` · ${dev.pairedBy}` : ""}
                </div>
                <div className="mt-1.5 flex flex-wrap gap-1.5 text-[11px] font-bold">
                  <span className="rounded-lg bg-slate-100 px-2 py-1 text-slate-700">
                    Utolsó belépés: {dev.lastLoginAt ? formatTs(dev.lastLoginAt) : "még nem volt"}
                  </span>
                  <span className="rounded-lg bg-slate-100 px-2 py-1 text-slate-700">
                    Utoljára használva: {dev.lastSeenAt && dev.lastSeenAt !== dev.pairedAt ? formatTs(dev.lastSeenAt) : "még nem"}
                  </span>
                  <span className="rounded-lg bg-slate-100 px-2 py-1 text-slate-700">
                    {dev.loginCount} belépés · {dev.openCount} megnyitás
                  </span>
                </div>
              </div>
              {confirmRemove === dev.id ? (
                <div className="flex gap-2">
                  <button type="button" disabled={busy !== null} onClick={() => void removeDevice(dev.id)} className={`${smallBtn} border-rose-600 bg-rose-600 text-white hover:bg-rose-700`}>
                    Biztosan eltávolítom
                  </button>
                  <button type="button" onClick={() => setConfirmRemove(null)} className={`${smallBtn} border-slate-200 bg-white text-slate-700`}>
                    Mégse
                  </button>
                </div>
              ) : (
                <button type="button" disabled={busy !== null} onClick={() => setConfirmRemove(dev.id)} className={`${smallBtn} border-slate-200 bg-white text-slate-600 hover:border-rose-200 hover:text-rose-600`}>
                  {busy === `remove-${dev.id}` ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />} Eltávolítás
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
