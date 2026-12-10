"use client";

import React, { useState, useEffect, useRef } from "react";

interface LastMinuteDeal {
  id: string;
  route: string;
  note: string;
  color: string;
  isActive: boolean;
  timerHours?: number | string;
  timerMinutes?: number | string;
}

interface LastMinuteConfig {
  isVisible: boolean;
  deals: LastMinuteDeal[];
}

const COLOR_PRESETS = [
  "#0B1A2A",
  "#C9A962",
  "#0035A8",
  "#DC2626",
  "#7C3AED",
  "#059669",
  "#EA580C",
  "#0891B2",
];

export default function LastMinuteAdmin() {
  const [config, setConfig] = useState<LastMinuteConfig | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [isInitialized, setIsInitialized] = useState(false);
  const debounceTimerRef = useRef<NodeJS.Timeout | null>(null);
  const savePromiseRef = useRef<Promise<void> | null>(null);
  const isDirtyRef = useRef(false);
  const latestConfigRef = useRef<LastMinuteConfig | null>(null);

  useEffect(() => {
    fetch("/api/web-bookings/last-minute")
      .then((res) => res.json())
      .then((data) => {
        const migratedDeals = (data.deals || []).map((d: any) => ({
          ...d,
          timerHours: d.timerHours !== undefined ? d.timerHours : (data.timerHours || 0),
          timerMinutes: d.timerMinutes !== undefined ? d.timerMinutes : (data.timerMinutes || 0)
        }));
        
        const loaded = {
          isVisible: data.isVisible ?? true,
          deals: migratedDeals
        };
        setConfig(loaded);
        latestConfigRef.current = loaded;
        setIsLoading(false);
        setTimeout(() => setIsInitialized(true), 50);
      })
      .catch((err) => {
        console.error("Failed to fetch last minute config:", err);
        setIsLoading(false);
        setTimeout(() => setIsInitialized(true), 50);
      });
  }, []);

  const doSave = async (cfg: LastMinuteConfig): Promise<void> => {
    setIsSaving(true);
    setSaveSuccess(false);
    try {
      await fetch("/api/web-bookings/last-minute", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(cfg),
      });
      latestConfigRef.current = cfg;
      isDirtyRef.current = false;
      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 2500);
    } catch (err) {
      console.error("Hiba a mentés során", err);
      alert("Hiba a mentés során. Kérlek próbáld újra.");
    } finally {
      setIsSaving(false);
    }
  };

  const scheduleDebouncedSave = (cfg: LastMinuteConfig, delay = 800) => {
    if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    isDirtyRef.current = true;
    debounceTimerRef.current = setTimeout(() => {
      savePromiseRef.current = doSave(cfg).finally(() => {
        savePromiseRef.current = null;
      });
    }, delay);
  };

  const immediateSave = async (cfg: LastMinuteConfig) => {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    isDirtyRef.current = true;
    if (savePromiseRef.current) {
      try { await savePromiseRef.current; } catch { /* noop */ }
    }
    savePromiseRef.current = doSave(cfg).finally(() => {
      savePromiseRef.current = null;
    });
    await savePromiseRef.current;
  };

  useEffect(() => {
    if (!isInitialized || !config) return;
    scheduleDebouncedSave(config);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [config, isInitialized]);

  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (!isDirtyRef.current && !savePromiseRef.current) return;
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    const interval = window.setInterval(() => {
      if (document.visibilityState === "hidden" && isDirtyRef.current && debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
        if (latestConfigRef.current) {
          isDirtyRef.current = true;
          fetch("/api/web-bookings/last-minute", {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(latestConfigRef.current),
            keepalive: true,
          }).then(() => {
            isDirtyRef.current = false;
          }).catch(() => {});
        }
      }
    }, 250);
    return () => {
      window.removeEventListener("beforeunload", handleBeforeUnload);
      clearInterval(interval);
      if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    };
  }, []);

  const removeDeal = (id: string) => {
    if (!config) return;
    const remaining = config.deals.filter((d) => d.id !== id);
    const newIsVisible = remaining.some((d) => d.isActive);
    const next = { ...config, deals: remaining, isVisible: newIsVisible };
    setConfig(next);
    latestConfigRef.current = next;
    immediateSave(next);
  };

  const addDeal = () => {
    if (!config) return;
    const newDeal: LastMinuteDeal = {
      id: Date.now().toString(),
      route: "",
      note: "",
      color: "#0B1A2A",
      isActive: true,
      timerHours: 2,
      timerMinutes: 30
    };
    const next = { ...config, deals: [...config.deals, newDeal], isVisible: true };
    setConfig(next);
    latestConfigRef.current = next;
    immediateSave(next);
  };

  const updateDeal = (id: string, field: keyof LastMinuteDeal, value: any, options?: { immediate?: boolean }) => {
    if (!config) return;
    const newDeals = config.deals.map((d) => (d.id === id ? { ...d, [field]: value } : d));
    let newIsVisible = config.isVisible;
    if (field === "isActive") {
      newIsVisible = newDeals.some((d) => d.isActive);
    }
    const next = { ...config, deals: newDeals, isVisible: newIsVisible };
    setConfig(next);
    latestConfigRef.current = next;
    if (field === "isActive" || options?.immediate) {
      immediateSave(next);
    }
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-80 bg-gradient-to-br from-white to-[#FAF9F6] rounded-3xl border border-[#E8E4DB] shadow-[0_1px_3px_rgba(11,26,42,0.04)]">
        <div className="flex flex-col items-center gap-5">
          <div className="relative">
            <div className="w-12 h-12 border-[3px] border-[#0B1A2A]/10 border-t-[#C9A962] rounded-full animate-spin"></div>
          </div>
          <div className="flex flex-col items-center gap-1">
            <p className="text-sm font-bold text-[#0B1A2A]/80 tracking-[0.15em] uppercase">Betöltés</p>
            <p className="text-xs text-[#0B1A2A]/40 font-medium">Last Minute konfiguráció...</p>
          </div>
        </div>
      </div>
    );
  }

  if (!config) {
    return (
      <div className="p-10 text-center bg-gradient-to-br from-rose-50/50 to-white rounded-3xl border border-rose-100">
        <div className="w-14 h-14 rounded-2xl bg-rose-50 flex items-center justify-center mx-auto mb-4">
          <svg className="w-7 h-7 text-rose-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
          </svg>
        </div>
        <p className="text-rose-700 font-bold">Hiba történt a beállítások betöltése során.</p>
      </div>
    );
  }

  return (
    <div className="bg-gradient-to-br from-white via-[#FAFAF8] to-[#F8F7F3] rounded-3xl border border-[#E8E4DB] shadow-[0_1px_2px_rgba(11,26,42,0.04),0_8px_24px_-8px_rgba(11,26,42,0.06)] overflow-hidden">
      
      {/* Header - Premium */}
      <div className="relative overflow-hidden border-b border-[#E8E4DB]">
        <div className="absolute inset-0 bg-gradient-to-r from-[#0B1A2A] via-[#0F2238] to-[#0B1A2A]"></div>
        <div className="absolute inset-0 opacity-[0.03]" style={{ backgroundImage: "radial-gradient(circle at 1px 1px, #C9A962 1px, transparent 0)", backgroundSize: "24px 24px" }}></div>
        
        <div className="relative p-8 md:px-10 md:py-9 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="flex items-start gap-4">
            <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-[#C9A962] to-[#A88B4A] flex items-center justify-center shadow-[0_4px_12px_rgba(201,169,98,0.25)] ring-1 ring-white/20">
              <svg className="w-7 h-7 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M13 10V3L4 14h7v7l9-11h-7z" />
              </svg>
            </div>
              <div>
                <h2 className="text-2xl md:text-[1.7rem] font-black text-white tracking-tight">Last Minute Kezelő</h2>
                <p className="text-sm text-white/55 font-medium leading-relaxed max-w-xl mt-1.5">
                  Főoldali figyelemfelkeltő ajánlatok, visszaszámlálók és útvonalak konfigurálása a Pannon Transfer prémium stílusában
                </p>
              </div>
          </div>
          
          <div className="flex items-center gap-3">
            {isSaving && (
              <div className="hidden sm:flex items-center gap-2.5 px-4 py-2.5 rounded-xl bg-white/[0.06] border border-[#C9A962]/20 text-white/70">
                <svg className="w-4 h-4 animate-spin text-[#C9A962]" viewBox="0 0 24 24" fill="none">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                  <path className="opacity-90" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                </svg>
                <span className="text-[11px] font-black tracking-[0.15em] uppercase text-[#C9A962]">Online mentés</span>
              </div>
            )}
            {saveSuccess && !isSaving && (
              <div className="hidden sm:flex items-center gap-2.5 px-4 py-2.5 rounded-xl bg-emerald-500/10 border border-emerald-400/30 text-emerald-400">
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.8} d="M5 13l4 4L19 7" />
                </svg>
                <span className="text-[11px] font-black tracking-[0.15em] uppercase">Live</span>
              </div>
            )}
            <div className="hidden md:flex items-center gap-2 px-3.5 py-2 rounded-xl bg-white/[0.05] border border-white/10">
              <span className="w-2 h-2 rounded-full bg-emerald-400 shadow-[0_0_10px_rgba(52,211,153,0.7)] animate-pulse"></span>
              <span className="text-[11px] font-black tracking-[0.15em] uppercase text-white/50">Autosave</span>
            </div>
          </div>
        </div>
      </div>

      <div className="p-6 md:p-8 lg:p-10 space-y-10">
        {/* Járatok */}
        <section>
          <div className="flex items-center justify-between mb-7 flex-wrap gap-4">
            <div>
              <div className="flex items-center gap-3">
                <h3 className="text-[1.15rem] font-black text-[#0B1A2A] tracking-tight">Aktív Útvonalak & Időzítők</h3>
                <span className="inline-flex items-center justify-center min-w-[28px] h-7 px-2.5 rounded-lg text-[11px] font-black text-[#0B1A2A]/60 bg-[#0B1A2A]/[0.06] ring-1 ring-[#0B1A2A]/10 tabular-nums">
                  {config.deals.length}
                </span>
              </div>
              <p className="text-sm text-[#0B1A2A]/50 mt-0.5 font-medium">Minden útvonalhoz külön időzítő, szöveg és kiemelési szín adható meg</p>
            </div>
            <button 
              onClick={addDeal}
              className="group inline-flex items-center gap-2.5 px-5 py-3 text-sm font-black text-[#0B1A2A] bg-white hover:bg-[#0B1A2A]/[0.02] rounded-xl transition-all duration-200 border border-[#E8E4DB] hover:border-[#C9A962]/50 hover:shadow-[0_4px_12px_-4px_rgba(201,169,98,0.2)]"
            >
              <span className="w-6 h-6 rounded-lg bg-gradient-to-br from-[#0B1A2A] to-[#1a3556] flex items-center justify-center group-hover:from-[#C9A962] group-hover:to-[#A88B4A] transition-all duration-300">
                <svg className="w-3.5 h-3.5 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.8} d="M12 4v16m8-8H4" />
                </svg>
              </span>
              Új útvonal hozzáadása
            </button>
          </div>

          <div className="space-y-5">
            {config.deals.map((deal, index) => (
              <div 
                key={deal.id} 
                className="group relative bg-white border border-[#E8E4DB] rounded-2xl hover:border-[#C9A962]/30 hover:shadow-[0_12px_32px_-12px_rgba(11,26,42,0.12)] transition-all duration-300 overflow-hidden"
              >
                <div 
                  className="absolute left-0 top-0 bottom-0 w-1.5"
                  style={{ 
                    background: `linear-gradient(180deg, ${deal.color || '#0B1A2A'} 0%, ${deal.color || '#0B1A2A'}CC 100%)` 
                  }}
                />

                <div className="p-6 md:p-7 pl-7 space-y-5">
                  <div className="flex items-center justify-between gap-4 flex-wrap">
                    <div className="flex items-center gap-3">
                      <span className="inline-flex items-center justify-center w-8 h-8 rounded-lg text-[11px] font-black text-[#0B1A2A]/60 bg-[#0B1A2A]/[0.05] ring-1 ring-[#0B1A2A]/10 tabular-nums">
                        {String(index + 1).padStart(2, '0')}
                      </span>
                      <div className="flex items-center gap-2">
                        {deal.isActive ? (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[10px] font-black tracking-wider uppercase bg-emerald-50 text-emerald-700 border border-emerald-100">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                            Megjelenik az oldalon
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[10px] font-black tracking-wider uppercase bg-gray-50 text-gray-500 border border-gray-200">
                            <span className="w-1.5 h-1.5 rounded-full bg-gray-400"></span>
                            Rejtett az élő oldalon
                          </span>
                        )}
                      </div>
                    </div>
                    <button 
                      onClick={() => removeDeal(deal.id)}
                      className="group/del inline-flex items-center gap-2 p-2 rounded-xl text-[#0B1A2A]/30 hover:text-rose-600 hover:bg-rose-50 transition-all duration-200"
                      title="Útvonal törlése"
                    >
                      <div className="w-9 h-9 rounded-lg bg-white border border-[#E8E4DB] group-hover/del:border-rose-200 group-hover/del:bg-rose-50 flex items-center justify-center transition-all">
                        <svg className="w-4.5 h-4.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                        </svg>
                      </div>
                      <span className="text-[10px] font-black tracking-wider uppercase pr-1 hidden sm:inline">Törlés</span>
                    </button>
                  </div>

                  <div className="group/vismod bg-gradient-to-r from-[#FAFAF7] via-white to-[#FAFAF7] rounded-2xl p-6 md:p-6 border border-[#E8E4DB] hover:border-[#C9A962]/40 hover:shadow-[0_8px_24px_-12px_rgba(11,26,42,0.12)] transition-all duration-300">
                    <div className="flex items-center justify-between gap-6">
                      <div className="flex items-start gap-4">
                        <div className={`w-12 h-12 rounded-xl flex items-center justify-center transition-all duration-300 ring-1 ${
                          deal.isActive 
                            ? "bg-gradient-to-br from-emerald-50 to-emerald-100/60 ring-emerald-200/70" 
                            : "bg-gradient-to-br from-gray-50 to-gray-100/60 ring-gray-200/70"
                        }`}>
                          <svg className={`w-6 h-6 transition-all duration-300 ${deal.isActive ? "text-emerald-600" : "text-gray-400"}`} fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            {deal.isActive ? (
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                            ) : (
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l3.59 3.59m0 0A9.953 9.953 0 0112 5c4.478 0 8.268 2.943 9.543 7a10.025 10.025 0 01-4.132 5.411m0 0L21 21" />
                            )}
                          </svg>
                        </div>
                        <div>
                          <h4 className="font-black text-[#0B1A2A] text-[1rem] leading-tight">Megjelenítése az élő oldalon</h4>
                          <p className="text-sm text-[#0B1A2A]/50 mt-1.5 font-medium leading-relaxed">
                            {deal.isActive ? (
                              <>Ez az ajánlat <span className="text-emerald-600 font-bold">látható és aktív</span> a főoldalon minden látogató számára</>
                            ) : (
                              <>Ez az ajánlat <span className="text-gray-500 font-bold">rejtett</span> – nem jelenik meg az élő oldalon a felhasználóknak</>
                            )}
                          </p>
                        </div>
                      </div>
                      <label className="relative inline-flex items-center cursor-pointer flex-shrink-0">
                        <input 
                          type="checkbox" 
                          className="sr-only peer" 
                          checked={deal.isActive}
                          onChange={(e) => updateDeal(deal.id, "isActive", e.target.checked)}
                        />
                        <div className="w-14 h-8 rounded-full transition-all duration-300 peer-focus:outline-none peer-focus:ring-4 peer-focus:ring-[#C9A962]/20 bg-gray-200 peer peer-checked:bg-gradient-to-r peer-checked:from-[#0B1A2A] peer-checked:to-[#1a3556] shadow-inner">
                        </div>
                        <div className="absolute left-0.5 top-0.5 w-7 h-7 bg-white rounded-full shadow-[0_2px_8px_rgba(0,0,0,0.15)] transition-all duration-300 peer-checked:translate-x-6 flex items-center justify-center peer-checked:shadow-[0_2px_8px_rgba(201,169,98,0.3)]">
                          <span className={`w-2 h-2 rounded-full transition-all duration-300 ${deal.isActive ? "bg-[#C9A962]" : "bg-gray-300"}`}></span>
                        </div>
                      </label>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                    <div className="group/input">
                      <label className="flex items-center gap-2 mb-2.5">
                        <svg className="w-3.5 h-3.5 text-[#0B1A2A]/40" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
                        </svg>
                        <span className="text-[10px] font-black text-[#0B1A2A]/50 tracking-[0.18em] uppercase">Útvonal megnevezése</span>
                      </label>
                      <input 
                        type="text" 
                        value={deal.route}
                        onChange={(e) => updateDeal(deal.id, "route", e.target.value)}
                        className="w-full px-4.5 py-3.5 bg-[#FAFAF7] border border-[#E8E4DB] rounded-xl text-sm font-bold text-[#0B1A2A] placeholder:text-[#0B1A2A]/25 focus:bg-white focus:outline-none focus:ring-4 focus:ring-[#C9A962]/15 focus:border-[#C9A962]/50 transition-all duration-200"
                        placeholder="pl. LAST MINUTE: Debrecen → Budapest"
                      />
                    </div>
                    <div className="group/input">
                      <label className="flex items-center gap-2 mb-2.5">
                        <svg className="w-3.5 h-3.5 text-[#0B1A2A]/40" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                        </svg>
                        <span className="text-[10px] font-black text-[#0B1A2A]/50 tracking-[0.18em] uppercase">Részletek & kiegészítő információ</span>
                      </label>
                      <input 
                        type="text" 
                        value={deal.note}
                        onChange={(e) => updateDeal(deal.id, "note", e.target.value)}
                        className="w-full px-4.5 py-3.5 bg-[#FAFAF7] border border-[#E8E4DB] rounded-xl text-sm text-[#0B1A2A]/80 placeholder:text-[#0B1A2A]/25 focus:bg-white focus:outline-none focus:ring-4 focus:ring-[#C9A962]/15 focus:border-[#C9A962]/50 transition-all duration-200"
                        placeholder="pl. Ma éjszakai járat • Kevesebb hely maradt"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                    <div className="lg:col-span-7">
                      <div className="bg-gradient-to-br from-[#FAFAF7] to-[#F7F5EE] rounded-xl p-5 border border-[#E8E4DB]">
                        <label className="flex items-center gap-2 mb-5">
                          <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-[#0B1A2A] to-[#1a3556] flex items-center justify-center">
                            <svg className="w-3.5 h-3.5 text-[#C9A962]" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                            </svg>
                          </div>
                          <span className="text-[10px] font-black text-[#0B1A2A]/60 tracking-[0.18em] uppercase">Visszaszámláló idő</span>
                        </label>
                        <div className="flex items-center gap-3 md:gap-4 flex-wrap">
                          <div className="flex-1 min-w-[110px]">
                            <div className="flex flex-col items-center bg-white border border-[#E8E4DB] rounded-xl overflow-hidden focus-within:border-[#C9A962]/50 focus-within:ring-2 focus-within:ring-[#C9A962]/15 shadow-sm transition-all">
                              <button
                                type="button"
                                onClick={() => updateDeal(deal.id, "timerHours", Math.max(0, Number(deal.timerHours || 0) + 1), { immediate: true })}
                                className="w-full py-2.5 text-[#0B1A2A]/40 hover:text-[#C9A962] hover:bg-[#C9A962]/5 transition-all border-b border-[#E8E4DB]"
                              >
                                <svg className="w-4 h-4 mx-auto" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 15l7-7 7 7" />
                                </svg>
                              </button>
                              <div className="relative w-full">
                                <input 
                                  type="number" 
                                  min="0"
                                  className="w-full px-4 py-4 text-center text-2xl font-black text-[#0B1A2A] tabular-nums focus:outline-none bg-transparent appearance-none [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none [appearance:textfield] [&::-webkit-outer-spin-button]:hidden [&::-webkit-inner-spin-button]:hidden"
                                  value={deal.timerHours === "" ? "" : deal.timerHours}
                                  onChange={(e) => updateDeal(deal.id, "timerHours", e.target.value === "" ? "" : parseInt(e.target.value))}
                                />
                              </div>
                              <div className="w-full pb-3 -mt-1">
                                <span className="block text-center text-[10px] font-black text-[#0B1A2A]/35 tracking-[0.2em] uppercase">Óra</span>
                              </div>
                              <button
                                type="button"
                                onClick={() => updateDeal(deal.id, "timerHours", Math.max(0, Number(deal.timerHours || 0) - 1), { immediate: true })}
                                className="w-full py-2.5 text-[#0B1A2A]/40 hover:text-[#C9A962] hover:bg-[#C9A962]/5 transition-all border-t border-[#E8E4DB]"
                              >
                                <svg className="w-4 h-4 mx-auto" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M19 9l-7 7-7-7" />
                                </svg>
                              </button>
                            </div>
                          </div>
                          
                          <div className="flex flex-col items-center gap-2 pb-6">
                            <div className="w-1.5 h-1.5 rounded-full bg-[#C9A962]/50"></div>
                            <div className="w-1.5 h-1.5 rounded-full bg-[#C9A962]/50"></div>
                          </div>
                          
                          <div className="flex-1 min-w-[110px]">
                            <div className="flex flex-col items-center bg-white border border-[#E8E4DB] rounded-xl overflow-hidden focus-within:border-[#C9A962]/50 focus-within:ring-2 focus-within:ring-[#C9A962]/15 shadow-sm transition-all">
                              <button
                                type="button"
                                onClick={() => updateDeal(deal.id, "timerMinutes", Math.min(59, Number(deal.timerMinutes || 0) + 1), { immediate: true })}
                                className="w-full py-2.5 text-[#0B1A2A]/40 hover:text-[#C9A962] hover:bg-[#C9A962]/5 transition-all border-b border-[#E8E4DB]"
                              >
                                <svg className="w-4 h-4 mx-auto" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 15l7-7 7 7" />
                                </svg>
                              </button>
                              <div className="relative w-full">
                                <input 
                                  type="number" 
                                  min="0" 
                                  max="59"
                                  className="w-full px-4 py-4 text-center text-2xl font-black text-[#0B1A2A] tabular-nums focus:outline-none bg-transparent appearance-none [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none [appearance:textfield] [&::-webkit-outer-spin-button]:hidden [&::-webkit-inner-spin-button]:hidden"
                                  value={deal.timerMinutes === "" ? "" : deal.timerMinutes}
                                  onChange={(e) => updateDeal(deal.id, "timerMinutes", e.target.value === "" ? "" : Math.min(59, parseInt(e.target.value)))}
                                />
                              </div>
                              <div className="w-full pb-3 -mt-1">
                                <span className="block text-center text-[10px] font-black text-[#0B1A2A]/35 tracking-[0.2em] uppercase">Perc</span>
                              </div>
                              <button
                                type="button"
                                onClick={() => updateDeal(deal.id, "timerMinutes", Math.max(0, Number(deal.timerMinutes || 0) - 1), { immediate: true })}
                                className="w-full py-2.5 text-[#0B1A2A]/40 hover:text-[#C9A962] hover:bg-[#C9A962]/5 transition-all border-t border-[#E8E4DB]"
                              >
                                <svg className="w-4 h-4 mx-auto" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M19 9l-7 7-7-7" />
                                </svg>
                              </button>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="lg:col-span-5">
                      <div className="bg-gradient-to-br from-[#FAFAF7] to-[#F7F5EE] rounded-xl p-5 border border-[#E8E4DB] h-full">
                        <label className="flex items-center gap-2 mb-4">
                          <div 
                            className="w-7 h-7 rounded-lg flex items-center justify-center ring-1 ring-black/5 shadow-sm"
                            style={{ backgroundColor: deal.color || "#0B1A2A" }}
                          >
                            <svg className="w-3.5 h-3.5 text-white/80" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 21a4 4 0 01-4-4V5a2 2 0 012-2h4a2 2 0 012 2v12a4 4 0 01-4 4zm0 0h12a2 2 0 002-2v-4a2 2 0 00-2-2h-2.343M11 7.343l1.657-1.657a2 2 0 012.828 0l2.829 2.829a2 2 0 010 2.828l-8.486 8.485M7 17h.01" />
                            </svg>
                          </div>
                          <span className="text-[10px] font-black text-[#0B1A2A]/60 tracking-[0.18em] uppercase">Kiemelési szín</span>
                        </label>
                        
                        <div className="flex items-center gap-3 mb-4">
                          <div className="relative group/picker">
                            <input 
                              type="color" 
                              value={deal.color}
                              onChange={(e) => updateDeal(deal.id, "color", e.target.value)}
                              className="w-12 h-12 rounded-xl cursor-pointer border-0 p-0 shadow-[0_2px_8px_rgba(0,0,0,0.1)] ring-2 ring-white transition-transform hover:scale-105"
                              style={{ backgroundColor: deal.color }}
                            />
                          </div>
                          <input 
                            type="text" 
                            value={deal.color}
                            onChange={(e) => updateDeal(deal.id, "color", e.target.value)}
                            className="flex-1 px-4 py-3 bg-white border border-[#E8E4DB] rounded-xl text-sm font-mono font-bold text-[#0B1A2A]/70 uppercase placeholder:text-[#0B1A2A]/20 focus:outline-none focus:ring-4 focus:ring-[#C9A962]/15 focus:border-[#C9A962]/50 transition-all tracking-wider"
                          />
                        </div>
                        
                        <div className="flex flex-wrap gap-2">
                          {COLOR_PRESETS.map((color) => (
                            <button
                              key={color}
                              onClick={() => updateDeal(deal.id, "color", color)}
                              className={`w-8 h-8 rounded-lg border-2 transition-all duration-200 hover:scale-110 shadow-sm ${
                                deal.color?.toLowerCase() === color.toLowerCase() 
                                  ? "border-[#0B1A2A] ring-2 ring-[#0B1A2A]/20 scale-110" 
                                  : "border-white/60 hover:border-white"
                              }`}
                              style={{ backgroundColor: color }}
                              title={color}
                            />
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            ))}

            {config.deals.length === 0 && (
              <div className="relative overflow-hidden text-center py-16 md:py-20 bg-gradient-to-br from-white via-[#FAFAF8] to-[#F7F5EE] border-2 border-dashed border-[#E8E4DB] rounded-3xl hover:border-[#C9A962]/40 transition-all duration-300">
                <div className="absolute inset-0 opacity-[0.03]" style={{ backgroundImage: "radial-gradient(circle at 1px 1px, #0B1A2A 1px, transparent 0)", backgroundSize: "20px 20px" }}></div>
                
                <div className="relative">
                  <div className="w-20 h-20 rounded-2xl bg-gradient-to-br from-[#0B1A2A]/5 to-[#0B1A2A]/10 flex items-center justify-center mx-auto mb-6 ring-1 ring-[#0B1A2A]/10 shadow-inner">
                    <svg className="w-10 h-10 text-[#0B1A2A]/30" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.3} d="M9 20l-5.447-2.724A1 1 0 013 16.382V5.618a1 1 0 011.447-.894L9 7m0 13l6-3m-6 3V7m6 10l4.553 2.276A1 1 0 0021 18.382V7.618a1 1 0 00-.553-.894L15 4m0 13V4m0 0L9 7" />
                    </svg>
                  </div>
                  <h4 className="text-xl font-black text-[#0B1A2A] mb-2 tracking-tight">Még nincs útvonal beállítva</h4>
                  <p className="text-sm text-[#0B1A2A]/50 font-medium mb-8 max-w-md mx-auto leading-relaxed">
                    Jelenleg nincs egyetlen last minute ajánlat sem konfigurálva. Készítsd el az első útvonalat a gombra kattintva.
                  </p>
                  <button 
                    onClick={addDeal}
                    className="group relative inline-flex items-center gap-2.5 px-7 py-3.5 text-sm font-black text-[#0B1A2A] transition-all duration-300 bg-gradient-to-br from-[#C9A962] via-[#D4B56A] to-[#B89651] rounded-xl hover:shadow-[0_8px_24px_-4px_rgba(201,169,98,0.5)] hover:-translate-y-0.5 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-[#C9A962]/50 shadow-[0_4px_12px_-2px_rgba(201,169,98,0.35)] ring-1 ring-[#C9A962]/20"
                  >
                    <span className="w-6 h-6 rounded-lg bg-[#0B1A2A]/15 flex items-center justify-center">
                      <svg className="w-3.5 h-3.5 text-[#0B1A2A]" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.8} d="M12 4v16m8-8H4" />
                      </svg>
                    </span>
                    Első útvonal létrehozása
                  </button>
                </div>
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
