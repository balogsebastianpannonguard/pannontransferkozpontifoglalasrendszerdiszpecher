"use client";

import React, { useState, useEffect, useCallback, useRef } from "react";
import Link from "next/link";
import LastMinuteAdmin from "./LastMinuteAdmin";

type Booking = {
  _id: string;
  source?: string;
  coordinatorName?: string;
  coordinatorEmail?: string;
  pickupAddress?: string;
  dropoffAddress?: string;
  pickupDate?: string;
  pickupTime?: string;
  notes?: string;
  createdAt?: string;
  priceStatus?: "sent" | "accepted" | "rejected" | "admin_rejected";
  quotedPrice?: string;
  finalConfirmationSent?: boolean;
  finalConfirmationSentAt?: string;
  driverDetails?: {
    name?: string;
    phone: string;
    licensePlate: string;
  };
  emails?: {
    adminEmailSent: boolean;
    customerEmailSent: boolean;
    hasCustomerEmailHtml?: boolean;
    hasAdminEmailHtml?: boolean;
  };
  [key: string]: any;
};

type NativeInfo = {
  id: string;
  bookingCode: string;
  status: string;
  driverName?: string;
  driverPhone?: string;
  vehicleName?: string;
  vehiclePlates?: string;
};

type RegisteredUser = {
  _id: string;
  name: string;
  email: string;
  createdAt: string | null;
  tripCount: number;
  lastTripDate: string | null;
};

const NATIVE_STATUS_LABEL: Record<string, string> = {
  pending: "Beérkezett",
  modified: "Módosított",
  confirmed: "Értesítve",
  "in-progress": "Értesítve",
  completed: "Befejezett",
  cancelled: "Lemondott",
};

/** Hivatkozás a weboldalas foglaláshoz tartozó diszpécser foglalásra (naptár, sofőrkiosztás). */
function NativeLink({ info }: { info?: NativeInfo }) {
  if (!info) return null;
  return (
    <Link
      href={`/bookings/${info.id}`}
      className="inline-flex items-center gap-1.5 mt-2 px-2.5 py-1 rounded-lg text-[10px] font-black tracking-wider uppercase bg-[#0B1A2A] text-[#F5C518] border border-[#F5C518]/40 hover:bg-[#12304f] transition-colors"
      title="Megnyitás a diszpécser foglalásai között"
    >
      <span className="w-1.5 h-1.5 rounded-full bg-[#F5C518]" />
      {info.bookingCode} · {NATIVE_STATUS_LABEL[info.status] || info.status}
    </Link>
  );
}

export default function WebBookingsClient() {
  const [selectedEmailHtml, setSelectedEmailHtml] = useState<string | null>(null);
  const [selectedEmailType, setSelectedEmailType] = useState<"Visszaigazolás (Ügyfél kapta)" | "Értesítő (Admin kapta)">("Visszaigazolás (Ügyfél kapta)");
  const [selectedBooking, setSelectedBooking] = useState<Booking | null>(null);
  const [activeTab, setActiveTab] = useState<"bookings" | "lastminute_bookings" | "car_rental" | "lastminute" | "users">("bookings");
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [lmBookings, setLmBookings] = useState<any[]>([]);
  const [crBookings, setCrBookings] = useState<any[]>([]);
  const [users, setUsers] = useState<RegisteredUser[]>([]);
  const [native, setNative] = useState<Record<string, NativeInfo>>({});
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [toast, setToast] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [emailLoading, setEmailLoading] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const notify = useCallback((text: string, kind: "ok" | "error" = "ok") => {
    setToast({ kind, text });
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 5000);
  }, []);

  const load = useCallback(async (silent = false) => {
    if (!silent) setRefreshing(true);
    try {
      const res = await fetch("/api/web-bookings", { cache: "no-store" });
      if (res.status === 401) {
        window.location.href = "/login";
        return;
      }
      if (!res.ok) throw new Error("load");
      const data = await res.json();
      setBookings(data.bookings || []);
      setLmBookings(data.lastMinuteBookings || []);
      setCrBookings(data.carRentalBookings || []);
      setUsers(data.users || []);
      setNative(data.native || {});
      setLoadError(null);
    } catch {
      setLoadError("A weboldal foglalásait nem sikerült betölteni.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    load(true);
    // Az ügyfél válasza (elfogadás / elutasítás) és az új foglalások maguktól megjelennek.
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") load(true);
    }, 45000);
    return () => clearInterval(timer);
  }, [load]);

  const openEmail = async (id: string, type: "customer" | "admin", kind: "transfer" | "car-rental" = "transfer") => {
    setEmailLoading(`${id}:${type}`);
    try {
      const res = await fetch(`/api/web-bookings/email?id=${encodeURIComponent(id)}&type=${type}&kind=${kind}`, { cache: "no-store" });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.html) {
        notify(data?.error || "Az e-mail előnézetét nem sikerült betölteni.", "error");
        return;
      }
      setSelectedEmailHtml(data.html);
      setSelectedEmailType(type === "customer" ? "Visszaigazolás (Ügyfél kapta)" : "Értesítő (Admin kapta)");
    } catch {
      notify("Hálózati hiba.", "error");
    } finally {
      setEmailLoading(null);
    }
  };

  const searchText = search.trim().toLowerCase();
  const matches = (...values: unknown[]) => !searchText || values.some((v) => String(v ?? "").toLowerCase().includes(searchText));
  const visibleBookings = bookings.filter((b) => matches(b.coordinatorName, b.coordinatorEmail, b.coordinatorPhone, b.pickupAddress, b.dropoffAddress, b.pickupDate, b.notes, native[b._id]?.bookingCode));
  const visibleLm = lmBookings.filter((b) => matches(b.customer?.firstName, b.customer?.lastName, b.customer?.email, b.customer?.phone, b.deal?.route));
  const visibleCr = crBookings.filter((b) => matches(b.customerName, b.customerEmail, b.customerPhone, b.carName, b.licensePlate, b.pickupLocation));
  const visibleUsers = users.filter((u) => matches(u.name, u.email));
  const waitingCount = bookings.filter((b) => !b.priceStatus).length;
  const acceptedOpenCount = bookings.filter((b) => b.priceStatus === "accepted" && !b.finalConfirmationSent).length;

  // Árajánlat küldés modal állapota
  const [priceQuoteModalOpen, setPriceQuoteModalOpen] = useState(false);
  const [bookingForQuote, setBookingForQuote] = useState<Booking | null>(null);
  const [quotePrice, setQuotePrice] = useState("");
  const [isSendingQuote, setIsSendingQuote] = useState(false);

  // Véglegesítés modal állapota
  const [finalConfirmModalOpen, setFinalConfirmModalOpen] = useState(false);
  const [bookingForFinal, setBookingForFinal] = useState<Booking | null>(null);
  const [driverPhone, setDriverPhone] = useState("");
  const [licensePlate, setLicensePlate] = useState("");
  const [finalPickupDate, setFinalPickupDate] = useState("");
  const [finalPickupTime, setFinalPickupTime] = useState("");
  const [finalPickupAddress, setFinalPickupAddress] = useState("");
  const [isSendingFinal, setIsSendingFinal] = useState(false);

  // Elutasítás modal állapota
  const [rejectModalOpen, setRejectModalOpen] = useState(false);
  const [bookingForReject, setBookingForReject] = useState<Booking | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const [isSendingReject, setIsSendingReject] = useState(false);

  useEffect(() => {
    if (selectedEmailHtml || selectedBooking || priceQuoteModalOpen || finalConfirmModalOpen || rejectModalOpen) {
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "unset";
    }

    return () => {
      document.body.style.overflow = "unset";
    };
  }, [selectedEmailHtml, selectedBooking, priceQuoteModalOpen, finalConfirmModalOpen, rejectModalOpen]);

  const handleSendReject = async () => {
    if (!bookingForReject || !rejectReason) return;
    setIsSendingReject(true);
    try {
      const res = await fetch("/api/web-bookings/rejection", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          bookingId: bookingForReject._id,
          reason: rejectReason,
        }),
      });
      if (res.ok) {
        setBookings(prev => prev.map(b => b._id === bookingForReject._id ? { ...b, priceStatus: "admin_rejected" } : b));
        setRejectModalOpen(false);
        setBookingForReject(null);
        setRejectReason("");
        notify("Foglalás elutasítva és e-mail kiküldve az ügyfélnek.");
        load(true);
      } else {
        notify((await res.json().catch(() => null))?.error || "Hiba történt az elutasítás során.", "error");
      }
    } catch (e) {
      console.error(e);
      notify("Hálózati hiba.", "error");
    } finally {
      setIsSendingReject(false);
    }
  };

  const handleSendQuote = async () => {
    if (!bookingForQuote || !quotePrice) return;
    setIsSendingQuote(true);
    try {
      const res = await fetch("/api/web-bookings/quote", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          bookingId: bookingForQuote._id,
          price: quotePrice,
        }),
      });
      if (res.ok) {
        setBookings(prev => prev.map(b => b._id === bookingForQuote._id ? { ...b, priceStatus: "sent", quotedPrice: quotePrice } : b));
        setPriceQuoteModalOpen(false);
        setBookingForQuote(null);
        setQuotePrice("");
        notify("Árajánlat sikeresen elküldve!");
        load(true);
      } else {
        notify((await res.json().catch(() => null))?.error || "Hiba történt az árajánlat küldésekor.", "error");
      }
    } catch (e) {
      console.error(e);
      notify("Hálózati hiba.", "error");
    } finally {
      setIsSendingQuote(false);
    }
  };

  const handleSendFinalConfirmation = async () => {
    if (!bookingForFinal || !driverPhone || !licensePlate || !finalPickupDate || !finalPickupTime || !finalPickupAddress) {
      notify("Kérjük töltsön ki minden kötelező mezőt!", "error");
      return;
    }
    setIsSendingFinal(true);
    try {
      const res = await fetch("/api/web-bookings/final-confirmation", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          bookingId: bookingForFinal._id,
          driverPhone,
          licensePlate,
          pickupDate: finalPickupDate,
          pickupTime: finalPickupTime,
          pickupAddress: finalPickupAddress
        }),
      });
      if (res.ok) {
        setBookings(prev => prev.map(b => b._id === bookingForFinal._id ? { 
          ...b, 
          finalConfirmationSent: true,
          driverDetails: { phone: driverPhone, licensePlate },
          pickupDate: finalPickupDate,
          pickupTime: finalPickupTime,
          pickupAddress: finalPickupAddress
        } : b));
        setFinalConfirmModalOpen(false);
        setBookingForFinal(null);
        setDriverPhone("");
        setLicensePlate("");
        setFinalPickupDate("");
        setFinalPickupTime("");
        setFinalPickupAddress("");
        notify("Végleges visszaigazolás sikeresen elküldve az ügyfélnek!");
        load(true);
      } else {
        notify((await res.json().catch(() => null))?.error || "Hiba történt a véglegesítés küldésekor.", "error");
      }
    } catch (e) {
      console.error(e);
      notify("Hálózati hiba.", "error");
    } finally {
      setIsSendingFinal(false);
    }
  };

  const parseNotes = (notesStr: string) => {
    if (!notesStr || typeof notesStr !== "string") return [];
    const parts = notesStr.split("|").map(p => p.trim()).filter(Boolean);
    return parts.map(part => {
      const colonIdx = part.indexOf(":");
      if (colonIdx === -1) return { label: "", value: part };
      const label = part.slice(0, colonIdx).trim();
      const value = part.slice(colonIdx + 1).trim();
      return { label, value };
    });
  };

  const getBadgeStyle = (label: string) => {
    const l = label.toLowerCase();
    if (l.includes("típus") || l.includes("tipus")) return "bg-[#0035A8]/10 text-[#0035A8] border-[#0035A8]/20";
    if (l.includes("járat") || l.includes("jarat")) return "bg-purple-50 text-purple-700 border-purple-100";
    if (l.includes("utas")) return "bg-emerald-50 text-emerald-700 border-emerald-100";
    if (l.includes("poggyász") || l.includes("poggyasz") || l.includes("csomag")) return "bg-sky-50 text-sky-700 border-sky-100";
    if (l.includes("fizetés") || l.includes("fizetési")) return "bg-amber-50 text-amber-700 border-amber-100";
    if (l.includes("megjegyzés") || l.includes("megjegyzes")) return "bg-yellow-50 text-yellow-800 border-yellow-200";
    return "bg-gray-50 text-gray-700 border-gray-200";
  };

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center py-32 text-gray-500">
        <div className="w-10 h-10 border-4 border-[#0035A8]/20 border-t-[#0035A8] rounded-full animate-spin mb-4" />
        <p className="text-sm font-bold">Weboldal foglalásainak betöltése…</p>
      </div>
    );
  }

  return (
    <div>
      {toast && (
        <div
          role="status"
          className={`fixed bottom-6 right-6 z-[80] max-w-sm px-5 py-4 rounded-2xl shadow-2xl text-sm font-bold border ${
            toast.kind === "ok" ? "bg-emerald-600 border-emerald-500 text-white" : "bg-rose-600 border-rose-500 text-white"
          }`}
        >
          {toast.text}
        </div>
      )}

      {loadError && (
        <div className="mb-5 flex items-center justify-between gap-4 rounded-2xl border border-rose-200 bg-rose-50 px-5 py-4 text-sm font-bold text-rose-800">
          <span>{loadError}</span>
          <button onClick={() => load()} className="px-4 py-2 rounded-xl bg-rose-600 text-white hover:bg-rose-700 transition-colors">Újra</button>
        </div>
      )}

      <div className="mb-5 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap gap-2 text-[11px] font-black uppercase tracking-wider">
          <span className="px-3 py-2 rounded-xl bg-white border border-gray-200 text-gray-700">{bookings.length} transzfer igény</span>
          <span className={`px-3 py-2 rounded-xl border ${waitingCount ? "bg-amber-50 border-amber-200 text-amber-800" : "bg-white border-gray-200 text-gray-500"}`}>{waitingCount} árajánlatra vár</span>
          <span className={`px-3 py-2 rounded-xl border ${acceptedOpenCount ? "bg-emerald-50 border-emerald-200 text-emerald-800" : "bg-white border-gray-200 text-gray-500"}`}>{acceptedOpenCount} véglegesítésre vár</span>
          <span className="px-3 py-2 rounded-xl bg-white border border-gray-200 text-gray-700">{crBookings.length} autóbérlés</span>
          <span className="px-3 py-2 rounded-xl bg-white border border-gray-200 text-gray-700">{lmBookings.length} last minute</span>
        </div>
        <div className="flex items-center gap-2">
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Keresés név, e-mail, cím, dátum szerint"
            aria-label="Keresés a weboldal foglalásai között"
            className="w-full lg:w-80 px-4 py-2.5 rounded-xl border border-gray-200 bg-white text-sm font-semibold text-gray-900 placeholder:text-gray-400 outline-none focus:border-[#0035A8] focus:ring-2 focus:ring-[#0035A8]/20"
          />
          <button
            onClick={() => load()}
            disabled={refreshing}
            className="shrink-0 px-4 py-2.5 rounded-xl bg-[#0035A8] text-white text-xs font-extrabold uppercase tracking-wider hover:bg-[#00277A] disabled:opacity-60 transition-colors"
          >
            {refreshing ? "Frissítés…" : "Frissítés"}
          </button>
        </div>
      </div>

      <div className="mb-6 flex flex-wrap gap-4 border-b border-gray-200">
        <button
          onClick={() => setActiveTab("bookings")}
          className={`pb-4 px-2 text-sm font-bold transition-colors border-b-2 ${
            activeTab === "bookings" 
              ? "border-[#0035A8] text-[#0035A8]" 
              : "border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300"
          }`}
        >
          Beérkezett Foglalások
        </button>
        <button
          onClick={() => setActiveTab("lastminute_bookings")}
          className={`pb-4 px-2 text-sm font-bold transition-colors border-b-2 ${
            activeTab === "lastminute_bookings" 
              ? "border-[#0035A8] text-[#0035A8]" 
              : "border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300"
          }`}
        >
          Last Minute Foglalások
        </button>
        <button
          onClick={() => setActiveTab("car_rental")}
          className={`pb-4 px-2 text-sm font-bold transition-colors border-b-2 ${
            activeTab === "car_rental" 
              ? "border-[#0035A8] text-[#0035A8]" 
              : "border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300"
          }`}
        >
          Autobérlés Foglalások
        </button>
        <button
          onClick={() => setActiveTab("lastminute")}
          className={`pb-4 px-2 text-sm font-bold transition-colors border-b-2 ${
            activeTab === "lastminute" 
              ? "border-[#0035A8] text-[#0035A8]" 
              : "border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300"
          }`}
        >
          Last Minute Beállítások
        </button>
        <button
          onClick={() => setActiveTab("users")}
          className={`pb-4 px-2 text-sm font-bold transition-colors border-b-2 ${
            activeTab === "users"
              ? "border-[#0035A8] text-[#0035A8]"
              : "border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300"
          }`}
        >
          Regisztrált Utasok
        </button>
      </div>

      {activeTab === "users" ? (
        <div className="bg-white rounded-3xl shadow-sm border border-gray-100 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-gray-50/50 border-b border-gray-100">
                  <th className="px-6 py-5 text-[10px] font-extrabold text-gray-400 uppercase tracking-[0.2em]">Név</th>
                  <th className="px-6 py-5 text-[10px] font-extrabold text-gray-400 uppercase tracking-[0.2em]">E-mail</th>
                  <th className="px-6 py-5 text-[10px] font-extrabold text-gray-400 uppercase tracking-[0.2em]">Regisztráció</th>
                  <th className="px-6 py-5 text-[10px] font-extrabold text-gray-400 uppercase tracking-[0.2em]">Foglalások</th>
                  <th className="px-6 py-5 text-[10px] font-extrabold text-gray-400 uppercase tracking-[0.2em]">Utolsó foglalás</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {visibleUsers.map((u) => (
                  <tr key={u._id} className="hover:bg-blue-50/30 transition-colors">
                    <td className="px-6 py-5 text-sm font-extrabold text-gray-900">{u.name || "-"}</td>
                    <td className="px-6 py-5 text-sm font-medium text-gray-600">
                      <a href={`mailto:${u.email}`} className="hover:text-[#0035A8] transition-colors">{u.email}</a>
                    </td>
                    <td className="px-6 py-5 text-sm font-medium text-gray-600">{u.createdAt ? new Date(u.createdAt).toLocaleDateString("hu-HU", { year: "numeric", month: "short", day: "numeric" }) : "-"}</td>
                    <td className="px-6 py-5">
                      <span className={`inline-flex items-center px-2.5 py-1 rounded-lg text-xs font-black border ${u.tripCount ? "bg-blue-50 text-[#0035A8] border-blue-100" : "bg-gray-50 text-gray-400 border-gray-200"}`}>{u.tripCount} db</span>
                    </td>
                    <td className="px-6 py-5 text-sm font-medium text-gray-600">{u.lastTripDate ? new Date(u.lastTripDate).toLocaleDateString("hu-HU", { year: "numeric", month: "short", day: "numeric" }) : "-"}</td>
                  </tr>
                ))}
                {visibleUsers.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-6 py-20 text-center text-sm font-bold text-gray-500">
                      {searchText ? "Nincs találat a keresésre" : "Még nincs regisztrált utas"}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : activeTab === "lastminute" ? (
        <LastMinuteAdmin />
      ) : activeTab === "car_rental" ? (
        <div className="bg-white rounded-3xl shadow-sm border border-gray-100 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-gray-50/50 border-b border-gray-100">
                  <th className="px-6 py-5 text-[10px] font-extrabold text-gray-400 uppercase tracking-[0.2em]">Dátum</th>
                  <th className="px-6 py-5 text-[10px] font-extrabold text-gray-400 uppercase tracking-[0.2em]">Ügyfél adatai</th>
                  <th className="px-6 py-5 text-[10px] font-extrabold text-gray-400 uppercase tracking-[0.2em]">Kiválasztott Autó</th>
                  <th className="px-6 py-5 text-[10px] font-extrabold text-gray-400 uppercase tracking-[0.2em]">Bérlés időszaka</th>
                  <th className="px-6 py-5 text-[10px] font-extrabold text-gray-400 uppercase tracking-[0.2em]">Megjegyzés</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {visibleCr.map((booking) => (
                  <tr key={booking._id} className="hover:bg-blue-50/30 transition-colors group">
                    <td className="px-6 py-6 align-top">
                      <div className="text-sm font-bold text-gray-900">
                        {booking.createdAt ? new Date(booking.createdAt).toLocaleDateString('hu-HU', { year: 'numeric', month: 'short', day: 'numeric' }) : '-'}
                      </div>
                      <div className="text-xs text-gray-500 mt-1 font-medium">
                        {booking.createdAt ? new Date(booking.createdAt).toLocaleTimeString('hu-HU', { hour: '2-digit', minute: '2-digit' }) : '-'}
                      </div>
                      <span className="inline-flex mt-3 items-center px-2 py-1 rounded-md text-[10px] font-black uppercase tracking-wider bg-amber-50 text-amber-600 border border-amber-100">
                        Autobérlés
                      </span>
                      <div><NativeLink info={native[booking._id]} /></div>
                    </td>
                    <td className="px-6 py-6 align-top">
                      <div className="text-sm font-extrabold text-gray-900 mb-1">{booking.customerName || booking.name || '-'}</div>
                      {booking.customerEmail && (
                        <div className="text-xs text-gray-600 font-medium flex items-center gap-2 mb-1">
                          <svg className="w-3.5 h-3.5 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
                          </svg>
                          <a href={`mailto:${booking.customerEmail}`} className="hover:text-[#0035A8] transition-colors">{booking.customerEmail}</a>
                        </div>
                      )}
                      {booking.customerPhone && (
                        <div className="text-xs text-gray-600 font-medium flex items-center gap-2">
                          <svg className="w-3.5 h-3.5 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z" />
                          </svg>
                          <a href={`tel:${booking.customerPhone}`} className="hover:text-[#0035A8] transition-colors">{booking.customerPhone}</a>
                        </div>
                      )}
                    </td>
                    <td className="px-6 py-6 align-top">
                      <div className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border bg-gray-50 mb-2 ${booking.carType === 'mercedes' ? 'border-yellow-200 bg-yellow-50/50' : 'border-blue-200 bg-blue-50/50'}`}>
                        <span className="w-2 h-2 rounded-full" style={{ backgroundColor: booking.carType === 'mercedes' ? '#C9A962' : '#0035A8' }}></span>
                        <span className="text-xs font-bold text-gray-900 uppercase tracking-wide">
                          {booking.carType === 'mercedes' ? 'Mercedes V-Class' : booking.carType === 'ford' ? 'Ford Transit' : (booking.carName || booking.selectedCar || 'Ismeretlen autó')}
                        </span>
                      </div>
                      {booking.licensePlate && (
                        <div className="text-xs text-gray-500 font-medium ml-1">Rendszám: {booking.licensePlate}</div>
                      )}
                    </td>
                    <td className="px-6 py-6 align-top">
                      <div className="text-sm font-bold text-[#0035A8] mb-1 flex items-center gap-2">
                        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
                        </svg>
                        {booking.rentalStartDate || booking.startDate || '-'}
                      </div>
                      <div className="text-xs text-gray-500 font-medium flex items-center gap-2">
                        <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 7l5 5m0 0l-5 5m5-5H6" />
                        </svg>
                        {booking.rentalEndDate || booking.endDate || '-'}
                      </div>
                      {booking.rentalDays && (
                        <div className="text-xs text-gray-600 font-medium mt-2 inline-flex items-center px-2 py-1 rounded-md bg-gray-50 border border-gray-200">
                          {booking.rentalDays} nap
                        </div>
                      )}
                    </td>
                    <td className="px-6 py-6 align-top">
                      <div className="space-y-2.5">
                        {/* Km + Használat pill-ek */}
                        <div className="flex flex-wrap gap-1.5">
                          {booking.kilometers && (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold tracking-wide bg-indigo-50 text-indigo-700 border border-indigo-100">
                              🛣️ {booking.kilometers}
                            </span>
                          )}
                          {booking.usageType && (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold tracking-wide bg-emerald-50 text-emerald-700 border border-emerald-100">
                              {booking.domesticOnly || String(booking.usageType).toLowerCase().includes('belföld') || String(booking.usageType).toLowerCase().includes('domestic') ? '🏠 Belföldi' : '✈️ Külföldi'}
                            </span>
                          )}
                          {booking.crossBorderCountries && (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold tracking-wide bg-sky-50 text-sky-700 border border-sky-100">
                              🇪🇺 {booking.crossBorderCountries}
                            </span>
                          )}
                        </div>
                        {/* Átvétel / visszahelyezés ha van */}
                        {(booking.pickupLocation || booking.returnLocation) && (
                          <div className="text-[12px] text-gray-600 font-semibold space-y-1 bg-gray-50 border border-gray-100 rounded-lg p-2.5">
                            {booking.pickupLocation && (
                              <div className="flex items-start gap-2">
                                <span className="text-green-600 font-black mt-0.5 shrink-0">▼</span>
                                <div>
                                  <span className="text-[10px] font-black uppercase tracking-wider text-gray-400 block">Átvétel</span>
                                  <span className="text-gray-800">{booking.pickupLocation}</span>
                                </div>
                              </div>
                            )}
                            {booking.returnLocation && (
                              <div className="flex items-start gap-2">
                                <span className="text-rose-600 font-black mt-0.5 shrink-0">▲</span>
                                <div>
                                  <span className="text-[10px] font-black uppercase tracking-wider text-gray-400 block">Visszatérítés</span>
                                  <span className="text-gray-800">{booking.returnLocation}</span>
                                </div>
                              </div>
                            )}
                          </div>
                        )}
                        {/* Szabadszöveges megjegyzés */}
                        {booking.notes || booking.message ? (
                          <div className="bg-yellow-50 border border-yellow-100 rounded-xl p-3.5 text-sm text-yellow-900 whitespace-pre-wrap font-medium">
                            <span className="block text-[10px] font-black uppercase tracking-wider text-yellow-600 mb-1">Ügyfél megjegyzés</span>
                            {booking.notes || booking.message}
                          </div>
                        ) : null}
                        {!booking.notes && !booking.message && !booking.kilometers && !booking.usageType && !booking.pickupLocation && !booking.returnLocation && (
                          <span className="text-gray-300 text-xs italic">Nincs további információ</span>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
                
                {visibleCr.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-6 py-20 text-center">
                      <div className="inline-flex flex-col items-center justify-center">
                        <div className="w-12 h-12 rounded-full bg-gray-50 flex items-center justify-center mb-4">
                          <svg className="w-6 h-6 text-gray-300" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7h12m0 0l-4-4m4 4l-4 4m0 6H4m0 0l4 4m-4-4l4-4" />
                          </svg>
                        </div>
                        <p className="text-sm font-bold text-gray-500">Még nincs autobérlés foglalás</p>
                      </div>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : activeTab === "lastminute_bookings" ? (
        <div className="bg-white rounded-3xl shadow-sm border border-gray-100 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-gray-50/50 border-b border-gray-100">
                  <th className="px-6 py-5 text-[10px] font-extrabold text-gray-400 uppercase tracking-[0.2em]">Dátum</th>
                  <th className="px-6 py-5 text-[10px] font-extrabold text-gray-400 uppercase tracking-[0.2em]">Ügyfél adatai</th>
                  <th className="px-6 py-5 text-[10px] font-extrabold text-gray-400 uppercase tracking-[0.2em]">Kiválasztott Járat</th>
                  <th className="px-6 py-5 text-[10px] font-extrabold text-gray-400 uppercase tracking-[0.2em]">Megjegyzés</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {visibleLm.map((booking) => (
                  <tr key={booking._id} className="hover:bg-blue-50/30 transition-colors group">
                    <td className="px-6 py-6 align-top">
                      <div className="text-sm font-bold text-gray-900">
                        {new Date(booking.createdAt).toLocaleDateString('hu-HU', { year: 'numeric', month: 'short', day: 'numeric' })}
                      </div>
                      <div className="text-xs text-gray-500 mt-1 font-medium">
                        {new Date(booking.createdAt).toLocaleTimeString('hu-HU', { hour: '2-digit', minute: '2-digit' })}
                      </div>
                      <span className="inline-flex mt-3 items-center px-2 py-1 rounded-md text-[10px] font-black uppercase tracking-wider bg-emerald-50 text-emerald-600 border border-emerald-100">
                        Új foglalás
                      </span>
                      <div><NativeLink info={native[booking._id]} /></div>
                    </td>
                    <td className="px-6 py-6 align-top">
                      <div className="text-sm font-extrabold text-gray-900 mb-1">{booking.customer.lastName} {booking.customer.firstName}</div>
                      <div className="text-xs text-gray-600 font-medium flex items-center gap-2 mb-1">
                        <svg className="w-3.5 h-3.5 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
                        </svg>
                        <a href={`mailto:${booking.customer.email}`} className="hover:text-[#0035A8] transition-colors">{booking.customer.email}</a>
                      </div>
                      <div className="text-xs text-gray-600 font-medium flex items-center gap-2">
                        <svg className="w-3.5 h-3.5 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z" />
                        </svg>
                        <a href={`tel:${booking.customer.phone}`} className="hover:text-[#0035A8] transition-colors">{booking.customer.phone}</a>
                      </div>
                    </td>
                    <td className="px-6 py-6 align-top">
                      <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-gray-200 bg-gray-50 mb-2">
                        <span className="w-2 h-2 rounded-full" style={{ backgroundColor: booking.deal.color || '#0035A8' }}></span>
                        <span className="text-xs font-bold text-gray-900 uppercase tracking-wide">{booking.deal.route}</span>
                      </div>
                      <div className="text-xs text-gray-500 font-medium ml-1">{booking.deal.note}</div>
                    </td>
                    <td className="px-6 py-6 align-top">
                      {booking.customer.message ? (
                        <div className="bg-yellow-50 border border-yellow-100 rounded-xl p-4 text-sm text-yellow-900 whitespace-pre-wrap font-medium">
                          {booking.customer.message}
                        </div>
                      ) : (
                        <span className="text-gray-300 text-xs italic">Nincs megjegyzés</span>
                      )}
                    </td>
                  </tr>
                ))}
                
                {visibleLm.length === 0 && (
                  <tr>
                    <td colSpan={4} className="px-6 py-20 text-center">
                      <div className="inline-flex flex-col items-center justify-center">
                        <div className="w-12 h-12 rounded-full bg-gray-50 flex items-center justify-center mb-4">
                          <svg className="w-6 h-6 text-gray-300" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20 13V6a2 2 0 00-2-2H6a2 2 0 00-2 2v7m16 0v5a2 2 0 01-2 2H6a2 2 0 01-2-2v-5m16 0h-2.586a1 1 0 00-.707.293l-2.414 2.414a1 1 0 01-.707.293h-3.172a1 1 0 01-.707-.293l-2.414-2.414A1 1 0 006.586 13H4" />
                          </svg>
                        </div>
                        <p className="text-sm font-bold text-gray-500">Még nincs last minute foglalás</p>
                      </div>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <>
          {/* Modal for email preview */}
      {selectedEmailHtml && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
          <div className="bg-white border border-gray-200 rounded-3xl w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="p-5 border-b border-gray-100 flex justify-between items-center bg-gray-50">
              <h3 className="font-extrabold text-lg text-gray-900 flex items-center gap-3">
                <span className="w-2 h-2 rounded-full bg-[#0035A8]"></span>
                E-mail Előnézet <span className="text-gray-400 font-medium text-sm ml-2">| {selectedEmailType}</span>
              </h3>
              <button 
                onClick={() => setSelectedEmailHtml(null)}
                className="text-gray-400 hover:text-gray-900 transition-colors p-2 rounded-full hover:bg-gray-200"
              >
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
            <div className="p-6 overflow-y-auto flex-1 bg-white">
              <div 
                className="rounded-xl overflow-hidden border border-gray-100 shadow-sm"
                dangerouslySetInnerHTML={{ __html: selectedEmailHtml }} 
              />
            </div>
          </div>
        </div>
      )}

      {/* Modal for Booking Details */}
      {selectedBooking && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
          <div className="bg-white border border-gray-200 rounded-3xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="p-6 border-b border-gray-100 flex justify-between items-center bg-gray-50">
              <div>
                <h3 className="font-extrabold text-2xl text-gray-900 flex items-center gap-3">
                  Foglalás Részletei
                </h3>
                <p className="text-sm text-gray-500 font-medium mt-1">
                  Rögzítve: {new Date(selectedBooking.createdAt!).toLocaleString('hu-HU')}
                </p>
              </div>
              <button 
                onClick={() => setSelectedBooking(null)}
                className="text-gray-400 hover:text-gray-900 transition-colors p-2 rounded-full hover:bg-gray-200"
              >
                <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
            <div className="p-8 overflow-y-auto flex-1 bg-white space-y-8">
              
              {/* Forrás */}
              <div className="flex items-center gap-4">
                <span className="text-xs font-extrabold tracking-widest uppercase text-gray-400 w-32">Forrás:</span>
                <span className="inline-flex items-center px-3 py-1 rounded-lg text-xs font-extrabold bg-blue-50 text-[#0035A8] border border-blue-100 uppercase tracking-widest">
                  {selectedBooking.source || 'Ismeretlen'}
                </span>
              </div>

              {/* Ügyfél Adatok */}
              <div>
                <h4 className="text-xs font-extrabold tracking-[0.2em] uppercase text-gray-400 border-b border-gray-100 pb-2 mb-4">Ügyfél (Koordinátor) Adatok</h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-y-4 gap-x-8">
                  <div>
                    <div className="text-[10px] font-extrabold tracking-widest uppercase text-gray-400 mb-1">Név</div>
                    <div className="text-sm font-bold text-gray-900">{selectedBooking.coordinatorName || '-'}</div>
                  </div>
                  <div>
                    <div className="text-[10px] font-extrabold tracking-widest uppercase text-gray-400 mb-1">E-mail</div>
                    <div className="text-sm font-bold text-gray-900">{selectedBooking.coordinatorEmail || '-'}</div>
                  </div>
                  <div>
                    <div className="text-[10px] font-extrabold tracking-widest uppercase text-gray-400 mb-1">Telefon</div>
                    <div className="text-sm font-bold text-gray-900">{selectedBooking.coordinatorPhone || '-'}</div>
                  </div>
                  {selectedBooking.recipientEmail && (
                    <div>
                      <div className="text-[10px] font-extrabold tracking-widest uppercase text-gray-400 mb-1">Címzett E-mail</div>
                      <div className="text-sm font-bold text-gray-900">{selectedBooking.recipientEmail}</div>
                    </div>
                  )}
                  {selectedBooking.reference && (
                    <div>
                      <div className="text-[10px] font-extrabold tracking-widest uppercase text-gray-400 mb-1">Referencia</div>
                      <div className="text-sm font-bold text-gray-900">{selectedBooking.reference}</div>
                    </div>
                  )}
                </div>
              </div>

              {/* Fuvar Részletek */}
              <div>
                <h4 className="text-xs font-extrabold tracking-[0.2em] uppercase text-gray-400 border-b border-gray-100 pb-2 mb-4">Fuvar Részletei</h4>
                <div className="grid grid-cols-1 gap-4 bg-gray-50/50 p-5 rounded-2xl border border-gray-100">
                  <div className="flex items-center gap-4">
                    <div className="text-[10px] font-extrabold tracking-widest uppercase text-gray-400 w-24 flex-shrink-0">Dátum/Idő</div>
                    <div className="text-sm font-extrabold text-[#0035A8]">{selectedBooking.pickupDate} • {selectedBooking.pickupTime}</div>
                  </div>
                  <div className="flex items-start gap-4">
                    <div className="text-[10px] font-extrabold tracking-widest uppercase text-gray-400 w-24 flex-shrink-0 mt-1">Felvétel</div>
                    <div className="text-sm font-bold text-gray-900 flex items-center gap-2">
                      <span className="w-2 h-2 rounded-full bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.4)]"></span>
                      {selectedBooking.pickupAddress}
                    </div>
                  </div>
                  <div className="flex items-start gap-4">
                    <div className="text-[10px] font-extrabold tracking-widest uppercase text-gray-400 w-24 flex-shrink-0 mt-1">Leadás</div>
                    <div className="text-sm font-bold text-gray-900 flex items-center gap-2">
                      <span className="w-2 h-2 rounded-full bg-rose-500 shadow-[0_0_8px_rgba(244,63,94,0.4)]"></span>
                      {selectedBooking.dropoffAddress}
                    </div>
                  </div>
                  <div className="flex items-center gap-4">
                    <div className="text-[10px] font-extrabold tracking-widest uppercase text-gray-400 w-24 flex-shrink-0">Kategória</div>
                    <div className="text-sm font-bold text-gray-900">{selectedBooking.serviceLevel === 'premium' ? 'Prémium / Executive' : 'Standard'}</div>
                  </div>
                </div>
              </div>

              {/* Utasok listája (ha van) */}
              {selectedBooking.passengers && selectedBooking.passengers.length > 0 && (
                <div>
                  <h4 className="text-xs font-extrabold tracking-[0.2em] uppercase text-gray-400 border-b border-gray-100 pb-2 mb-4">Utasok Listája</h4>
                  <div className="space-y-3">
                    {selectedBooking.passengers.map((p: any, idx: number) => (
                      <div key={idx} className="bg-white border border-gray-200 rounded-xl p-4 shadow-sm flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                        <div>
                          <div className="text-sm font-extrabold text-gray-900">{idx + 1}. {p.fullName}</div>
                          {p.email && <div className="text-xs text-gray-500 mt-1">E-mail: {p.email}</div>}
                          {p.pickupAddress && (
                            <div className="text-xs text-gray-600 mt-2 flex items-start gap-1.5">
                              <span className="w-1.5 h-1.5 rounded-full bg-[#0035A8] mt-1 flex-shrink-0"></span>
                              <span className="font-medium">Felvétel: {p.pickupAddress}</span>
                            </div>
                          )}
                        </div>
                        {p.costCenter && (
                          <div className="bg-gray-100 px-3 py-1.5 rounded-lg text-xs font-bold text-gray-700 whitespace-nowrap">
                            Költséghely: <span className="text-[#0035A8]">{p.costCenter}</span>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Megjegyzés */}
              {selectedBooking.notes && (
                <div>
                  <h4 className="text-xs font-extrabold tracking-[0.2em] uppercase text-gray-400 border-b border-gray-100 pb-2 mb-4">Megjegyzés / Extra Infók</h4>
                  <div className="bg-yellow-50/50 border border-yellow-100 rounded-2xl p-5 text-sm text-yellow-900/90 leading-relaxed font-medium whitespace-pre-wrap">
                    {selectedBooking.notes}
                  </div>
                </div>
              )}

            </div>
          </div>
        </div>
      )}

      {/* Modal for sending price quote */}
      {priceQuoteModalOpen && bookingForQuote && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
          <div className="bg-white border border-gray-200 rounded-3xl w-full max-w-lg flex flex-col overflow-hidden shadow-2xl">
            <div className="p-6 border-b border-gray-100 flex justify-between items-center bg-gray-50">
              <h3 className="font-extrabold text-xl text-gray-900">Árajánlat Kiküldése</h3>
              <button 
                onClick={() => setPriceQuoteModalOpen(false)}
                className="text-gray-400 hover:text-gray-900 transition-colors p-2 rounded-full hover:bg-gray-200"
              >
                <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
            <div className="p-8 space-y-6">
              <div className="bg-blue-50/50 p-4 rounded-xl border border-blue-100 text-sm text-blue-900">
                <p className="font-bold mb-1">Címzett:</p>
                <p>{bookingForQuote.coordinatorName} ({bookingForQuote.coordinatorEmail})</p>
                <p className="mt-2 font-bold mb-1">Útvonal:</p>
                <p>{bookingForQuote.pickupAddress} ➔ {bookingForQuote.dropoffAddress}</p>
                <p className="mt-2 font-bold mb-1">Időpont:</p>
                <p>{bookingForQuote.pickupDate} {bookingForQuote.pickupTime}</p>
              </div>

              <div>
                <label className="block text-sm font-extrabold text-gray-900 mb-2">
                  Ajánlott Ár (pl. 15.000 Ft vagy 50 EUR)
                </label>
                <input
                  type="text"
                  value={quotePrice}
                  onChange={(e) => setQuotePrice(e.target.value)}
                  placeholder="Ár megadása..."
                  className="w-full px-4 py-3 rounded-xl border border-gray-200 focus:border-[#0035A8] focus:ring-2 focus:ring-[#0035A8]/20 outline-none transition-all font-bold text-gray-900"
                />
                <p className="text-xs text-gray-500 mt-2">
                  Ez az összeg fog megjelenni az ügyfélnek kiküldött emailben, ahol elfogadhatja vagy elutasíthatja az ajánlatot.
                </p>
              </div>

              <div className="flex gap-3 pt-4">
                <button
                  onClick={() => setPriceQuoteModalOpen(false)}
                  className="flex-1 px-4 py-3 rounded-xl font-extrabold text-gray-600 bg-gray-100 hover:bg-gray-200 transition-colors"
                >
                  Mégse
                </button>
                <button
                  onClick={handleSendQuote}
                  disabled={isSendingQuote || !quotePrice.trim()}
                  className="flex-1 px-4 py-3 rounded-xl font-extrabold text-white bg-[#0035A8] hover:bg-[#00277A] disabled:opacity-50 disabled:cursor-not-allowed transition-colors flex justify-center items-center gap-2"
                >
                  {isSendingQuote ? (
                    <>
                      <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin"></div>
                      Küldés...
                    </>
                  ) : (
                    "Ár Kiküldése Emailben"
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal for reject reason */}
      {rejectModalOpen && bookingForReject && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
          <div className="bg-white border border-gray-200 rounded-3xl w-full max-w-lg flex flex-col overflow-hidden shadow-2xl">
            <div className="p-6 border-b border-gray-100 flex justify-between items-center bg-rose-50">
              <h3 className="font-extrabold text-xl text-rose-900">
                {bookingForReject.priceStatus && bookingForReject.priceStatus !== "rejected" ? "Foglalás Lemondása" : "Foglalás Elutasítása"}
              </h3>
              <button 
                onClick={() => setRejectModalOpen(false)}
                className="text-gray-400 hover:text-gray-900 transition-colors p-2 rounded-full hover:bg-gray-200"
              >
                <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
            <div className="p-8 space-y-6">
              <div className="bg-rose-50/50 p-4 rounded-xl border border-rose-100 text-sm text-rose-900">
                <p className="font-bold mb-1">Címzett:</p>
                <p>{bookingForReject.coordinatorName} ({bookingForReject.coordinatorEmail})</p>
                <p className="mt-2 font-bold mb-1">Útvonal:</p>
                <p>{bookingForReject.pickupAddress} ➔ {bookingForReject.dropoffAddress}</p>
                <p className="mt-2 font-bold mb-1">Időpont:</p>
                <p>{bookingForReject.pickupDate} {bookingForReject.pickupTime}</p>
              </div>

              {bookingForReject.driverDetails?.phone && (
                <div className="bg-amber-50 border border-amber-200 text-amber-900 text-sm font-bold p-4 rounded-xl">
                  ⚠️ Ehhez a foglaláshoz már sofőr van hozzárendelve ({bookingForReject.driverDetails.name || "sofőr"}, {bookingForReject.driverDetails.phone}). Lemondás után mindenképp értesítse őt is!
                </div>
              )}

              <div>
                <label className="block text-sm font-extrabold text-gray-900 mb-2">
                  {bookingForReject.priceStatus && bookingForReject.priceStatus !== "rejected" ? "Lemondás indoklása (ügyfél látni fogja)" : "Elutasítás indoklása (ügyfél látni fogja)"}
                </label>
                <textarea
                  value={rejectReason}
                  onChange={(e) => setRejectReason(e.target.value)}
                  placeholder="Kérjük adja meg, miért nem tudjuk vállalni a fuvart..."
                  rows={4}
                  className="w-full px-4 py-3 rounded-xl border border-gray-200 focus:border-rose-500 focus:ring-2 focus:ring-rose-500/20 outline-none transition-all font-bold text-gray-900 resize-none"
                />
                <p className="text-xs text-gray-500 mt-2">
                  Ez a szöveg szerepelni fog az ügyfélnek küldött e-mailben. {bookingForReject.priceStatus && bookingForReject.priceStatus !== "rejected" ? "A lemondással" : "Az elutasítással"} a foglalás véglegesen inaktívvá válik.
                </p>
              </div>

              <div className="flex gap-3 pt-4">
                <button
                  onClick={() => setRejectModalOpen(false)}
                  className="flex-1 px-4 py-3 rounded-xl font-extrabold text-gray-600 bg-gray-100 hover:bg-gray-200 transition-colors"
                >
                  Mégse
                </button>
                <button
                  onClick={handleSendReject}
                  disabled={isSendingReject || !rejectReason.trim()}
                  className="flex-1 px-4 py-3 rounded-xl font-extrabold text-white bg-rose-500 hover:bg-rose-600 disabled:opacity-50 disabled:cursor-not-allowed transition-colors flex justify-center items-center gap-2"
                >
                  {isSendingReject ? (
                    <>
                      <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin"></div>
                      Küldés...
                    </>
                  ) : bookingForReject.priceStatus && bookingForReject.priceStatus !== "rejected" ? (
                    "Lemondás és E-mail Küldése"
                  ) : (
                    "Elutasítás és E-mail Küldése"
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal for Final Confirmation */}
      {finalConfirmModalOpen && bookingForFinal && (
        <div className="fixed inset-0 z-50 flex items-start sm:items-center justify-center bg-black/40 backdrop-blur-sm p-2 sm:p-4 overflow-y-auto">
          <div className="bg-white border border-gray-200 rounded-3xl w-full max-w-4xl flex flex-col shadow-2xl my-2 sm:my-4 max-h-[90vh] overflow-hidden">
            {/* ===== FIX FEJLÉC (mindig fent) ===== */}
            <div className="flex-shrink-0 px-5 sm:px-6 py-4 border-b border-gray-100 flex justify-between items-center bg-gray-50/90 backdrop-blur-sm z-10">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-full bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center">
                  <svg className="w-4.5 h-4.5 text-emerald-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 13l4 4L19 7" />
                  </svg>
                </div>
                <div>
                  <h3 className="font-extrabold text-lg text-gray-900 leading-tight">Véglegesítés & Sofőr Adatok</h3>
                  <p className="text-[11px] font-bold text-emerald-700 mt-0.5">Elfogadott ár: <span className="text-base">{bookingForFinal.quotedPrice}</span></p>
                </div>
              </div>
              <button 
                onClick={() => setFinalConfirmModalOpen(false)}
                className="text-gray-400 hover:text-gray-900 hover:bg-gray-200 transition-all p-2 rounded-full flex-shrink-0 ml-2"
                aria-label="Bezárás"
              >
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            {/* ===== GÖRGETŐS TARTALOM (középső rész) ===== */}
            <div className="flex-grow overflow-y-auto px-5 sm:px-7 py-5 sm:py-6 space-y-5 sm:space-y-6">
              {/* Foglalás összes adata - KOMPAKT */}
              <div className="bg-white border border-gray-100 rounded-2xl p-4 sm:p-5 space-y-4 shadow-[0_1px_3px_rgba(0,0,0,0.03)]">
                <div className="flex items-center justify-between gap-2 mb-1">
                  <h4 className="text-[10px] font-black tracking-[0.2em] uppercase text-gray-400 flex items-center gap-2">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#0035A8]"></span>
                    Foglalás Összes Adata
                  </h4>
                  <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-gray-50 border border-gray-100">
                    <span className="w-1.5 h-1.5 rounded-full bg-gray-300"></span>
                    <span className="text-[9px] font-black uppercase tracking-widest text-gray-500">Csak információ</span>
                  </div>
                </div>
                
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-x-4 gap-y-3">
                  <div>
                    <div className="text-[9px] font-black tracking-widest uppercase text-gray-400 mb-0.5">Ügyfél</div>
                    <div className="text-sm font-bold text-gray-900 truncate" title={bookingForFinal.coordinatorName}>{bookingForFinal.coordinatorName || '-'}</div>
                  </div>
                  <div className="col-span-1 sm:col-span-1">
                    <div className="text-[9px] font-black tracking-widest uppercase text-gray-400 mb-0.5">E-mail</div>
                    <div className="text-sm font-bold text-[#0035A8] truncate" title={bookingForFinal.coordinatorEmail}>{bookingForFinal.coordinatorEmail || '-'}</div>
                  </div>
                  <div>
                    <div className="text-[9px] font-black tracking-widest uppercase text-gray-400 mb-0.5">Telefon</div>
                    <div className="text-sm font-bold text-gray-900">{bookingForFinal.coordinatorPhone || '-'}</div>
                  </div>
                  <div>
                    <div className="text-[9px] font-black tracking-widest uppercase text-gray-400 mb-0.5">Utasok</div>
                    <div className="text-sm font-bold text-gray-900">{bookingForFinal.passengers?.length || 1} fő</div>
                  </div>
                </div>

                <div className="pt-3 border-t border-gray-100 space-y-2.5">
                  {/* Érkezési hely */}
                  <div className="flex items-start gap-2.5 sm:gap-3 p-3 bg-rose-50/40 rounded-xl border border-rose-100/60">
                    <div className="w-2 h-2 rounded-full bg-rose-500 mt-1.5 flex-shrink-0 shadow-[0_0_6px_rgba(244,63,94,0.5)]"></div>
                    <div className="flex-1 min-w-0">
                      <div className="text-[9px] font-black tracking-widest uppercase text-rose-500/80 mb-1">Érkezési hely (fix)</div>
                      <div className="text-sm font-bold text-gray-800 leading-snug break-words">{bookingForFinal.dropoffAddress || '-'}</div>
                    </div>
                  </div>

                  {/* Foglalási Infók (színes badge-ek) */}
                  {bookingForFinal.notes && (
                    <div className="flex items-start gap-2.5 sm:gap-3 p-3 bg-gray-50/70 rounded-xl border border-gray-100">
                      <div className="w-2 h-2 rounded-full bg-amber-500 mt-1.5 flex-shrink-0"></div>
                      <div className="flex-1 min-w-0">
                        <div className="text-[9px] font-black tracking-widest uppercase text-gray-400 mb-1.5">Foglalási Infók</div>
                        <div className="flex flex-wrap gap-1.5">
                          {parseNotes(bookingForFinal.notes).map((item, idx) => (
                            <div
                              key={idx}
                              title={item.label ? `${item.label}: ${item.value}` : item.value}
                              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-semibold leading-snug ${getBadgeStyle(item.label)}`}
                            >
                              {item.label && (
                                <span className="font-black opacity-75">{item.label}:</span>
                              )}
                              <span className="font-extrabold">{item.value}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Szerkeszthető adatok */}
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <h4 className="text-[10px] font-black tracking-[0.2em] uppercase text-gray-400 flex items-center gap-2">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                    Szerkeszthető Adatok
                  </h4>
                  <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-emerald-50 border border-emerald-100">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
                    <span className="text-[9px] font-black uppercase tracking-widest text-emerald-700">Kötelező mezők</span>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  {/* Utasfelvétel ideje */}
                  <div>
                    <label className="block text-xs font-black text-gray-800 mb-1.5 flex items-center gap-1.5">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
                      Utasfelvétel ideje
                    </label>
                    <div className="relative">
                      <input
                        type="text"
                        value={finalPickupDate}
                        onChange={(e) => setFinalPickupDate(e.target.value)}
                        placeholder="pl. 2026. 08. 29."
                        className="w-full px-3.5 py-3 rounded-xl border-2 border-gray-200 focus:border-emerald-500 focus:ring-4 focus:ring-emerald-500/10 outline-none transition-all font-bold text-gray-900 bg-white text-base"
                      />
                      <svg className="w-4 h-4 text-gray-300 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
                      </svg>
                    </div>
                  </div>

                  {/* Utasfelvétel időpontja */}
                  <div>
                    <label className="block text-xs font-black text-gray-800 mb-1.5 flex items-center gap-1.5">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
                      Utasfelvétel időpontja
                    </label>
                    <div className="relative">
                      <input
                        type="text"
                        value={finalPickupTime}
                        onChange={(e) => setFinalPickupTime(e.target.value)}
                        placeholder="pl. 14:50"
                        className="w-full px-3.5 py-3 rounded-xl border-2 border-gray-200 focus:border-emerald-500 focus:ring-4 focus:ring-emerald-500/10 outline-none transition-all font-bold text-gray-900 bg-white text-base"
                      />
                      <svg className="w-4 h-4 text-gray-300 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                      </svg>
                    </div>
                  </div>
                </div>

                {/* Utasfelvétel helye */}
                <div>
                  <label className="block text-xs font-black text-gray-800 mb-1.5 flex items-center gap-1.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
                    Utasfelvétel helye
                  </label>
                  <div className="relative">
                    <div className="absolute left-3.5 top-1/2 -translate-y-1/2 w-2 h-2 rounded-full bg-emerald-500 shadow-[0_0_6px_rgba(16,185,129,0.5)] pointer-events-none"></div>
                    <input
                      type="text"
                      value={finalPickupAddress}
                      onChange={(e) => setFinalPickupAddress(e.target.value)}
                      placeholder="pl. Budapest Liszt Ferenc International Airport"
                      className="w-full pl-8 pr-3.5 py-3 rounded-xl border-2 border-gray-200 focus:border-emerald-500 focus:ring-4 focus:ring-emerald-500/10 outline-none transition-all font-bold text-gray-900 bg-white text-base"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  {/* Gépkocsi - Rendszám */}
                  <div>
                    <label className="block text-xs font-black text-gray-800 mb-1.5 flex items-center gap-1.5">
                      <span className="w-1.5 h-1.5 rounded-full bg-[#0035A8]"></span>
                      Gépkocsi — Rendszám
                    </label>
                    <input
                      type="text"
                      value={licensePlate}
                      onChange={(e) => setLicensePlate(e.target.value.toUpperCase())}
                      placeholder="pl. ABC-123"
                      className="w-full px-3.5 py-3 rounded-xl border-2 border-gray-200 focus:border-[#0035A8] focus:ring-4 focus:ring-[#0035A8]/10 outline-none transition-all font-black text-gray-900 bg-white uppercase text-base tracking-[0.15em]"
                    />
                  </div>

                  {/* Sofőr telefonszáma */}
                  <div>
                    <label className="block text-xs font-black text-gray-800 mb-1.5 flex items-center gap-1.5">
                      <span className="w-1.5 h-1.5 rounded-full bg-[#0035A8]"></span>
                      Sofőr telefonszáma
                    </label>
                    <div className="relative">
                      <div className="absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none">
                        <svg className="w-4 h-4 text-gray-300" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z" />
                        </svg>
                      </div>
                      <input
                        type="text"
                        value={driverPhone}
                        onChange={(e) => setDriverPhone(e.target.value)}
                        placeholder="pl. +36 30 123 4567"
                        className="w-full pl-10 pr-3.5 py-3 rounded-xl border-2 border-gray-200 focus:border-[#0035A8] focus:ring-4 focus:ring-[#0035A8]/10 outline-none transition-all font-bold text-gray-900 bg-white text-base"
                      />
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* ===== FIX LÁBLÉC - GOMBOK (mindig lent, mindig látszanak) ===== */}
            <div className="flex-shrink-0 px-5 sm:px-7 py-4 sm:py-4 border-t border-gray-100 bg-gray-50/90 backdrop-blur-sm z-10">
              <div className="flex flex-col sm:flex-row gap-3">
                <button
                  onClick={() => setFinalConfirmModalOpen(false)}
                  className="flex-1 px-5 py-3.5 rounded-xl font-extrabold text-gray-700 bg-white border-2 border-gray-200 hover:bg-gray-100 hover:border-gray-300 active:scale-[0.98] transition-all text-sm sm:text-base"
                >
                  <span className="flex items-center justify-center gap-2">
                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M6 18L18 6M6 6l12 12" />
                    </svg>
                    Mégse
                  </span>
                </button>
                <button
                  onClick={handleSendFinalConfirmation}
                  disabled={isSendingFinal || !driverPhone.trim() || !licensePlate.trim() || !finalPickupDate.trim() || !finalPickupTime.trim() || !finalPickupAddress.trim()}
                  className="flex-[1.4] px-5 py-3.5 rounded-xl font-extrabold text-white bg-gradient-to-r from-emerald-500 to-emerald-600 hover:from-emerald-600 hover:to-emerald-700 disabled:from-gray-300 disabled:to-gray-400 disabled:cursor-not-allowed disabled:shadow-none active:scale-[0.98] transition-all flex justify-center items-center gap-2 shadow-lg shadow-emerald-500/25 hover:shadow-emerald-500/40 text-sm sm:text-base"
                >
                  {isSendingFinal ? (
                    <>
                      <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin"></div>
                      Küldés...
                    </>
                  ) : (
                    <>
                      <svg className="w-4 h-4 sm:w-4.5 sm:h-4.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
                      </svg>
                      Véglegesítés Elküldése
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <div className="bg-white rounded-[2rem] shadow-sm border border-gray-100 overflow-hidden relative">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-gray-100 text-[10px] font-extrabold tracking-[0.2em] uppercase text-gray-400 bg-gray-50/80">
                <th className="px-6 py-5 whitespace-nowrap">Dátum / Idő (Rendszer)</th>
                <th className="px-6 py-5">Részletek & Kapcsolat</th>
                <th className="px-6 py-5">Utazás (Dátum & Útvonal)</th>
                <th className="px-6 py-5">Extra infók / Forrás</th>
                <th className="px-6 py-5 text-right">E-mail Státusz & Műveletek</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 text-sm">
              {visibleBookings.map((booking) => {
                const systemDateObj = booking.createdAt ? new Date(booking.createdAt) : null;
                
                return (
                  <tr key={booking._id} className="hover:bg-[#f8faff] transition-colors group">
                    {/* Dátum / Idő (Rendszer) */}
                    <td className="px-6 py-6 whitespace-nowrap align-top">
                      {systemDateObj ? (
                        <>
                          <div className="text-gray-900 font-extrabold text-sm">
                            {systemDateObj.getFullYear()}. {String(systemDateObj.getMonth() + 1).padStart(2, '0')}. {String(systemDateObj.getDate()).padStart(2, '0')}.
                          </div>
                          <div className="text-gray-400 text-xs font-semibold mt-1">
                            {String(systemDateObj.getHours()).padStart(2, '0')}:{String(systemDateObj.getMinutes()).padStart(2, '0')}:{String(systemDateObj.getSeconds()).padStart(2, '0')}
                          </div>
                        </>
                      ) : (
                        <div className="text-gray-400 font-medium">-</div>
                      )}
                      <div><NativeLink info={native[booking._id]} /></div>
                    </td>

                    {/* Részletek & Kapcsolat */}
                    <td className="px-6 py-6 align-top">
                      <div className="font-extrabold text-gray-900 text-base">{booking.coordinatorName || '-'}</div>
                      <div className="text-gray-500 text-xs mt-1.5 font-medium">{booking.coordinatorEmail || '-'}</div>
                      {booking.coordinatorPhone && (
                        <div className="text-gray-500 text-xs mt-0.5 font-medium">{booking.coordinatorPhone}</div>
                      )}
                    </td>

                    {/* Utazás (Dátum & Útvonal) */}
                    <td className="px-6 py-6 align-top">
                      <div className="inline-flex items-center gap-2 bg-blue-50/50 text-[#0035A8] px-3 py-1.5 rounded-lg font-extrabold text-xs mb-3 border border-blue-100/50">
                        <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                        </svg>
                        {booking.pickupDate} • {booking.pickupTime}
                      </div>
                      <div className="flex flex-col gap-2.5">
                        <div className="flex items-start gap-3">
                          <div className="mt-1 w-2 h-2 rounded-full bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.4)] flex-shrink-0"></div>
                          <span className="text-gray-700 text-xs font-semibold leading-relaxed" title={booking.pickupAddress}>{booking.pickupAddress}</span>
                        </div>
                        <div className="flex items-start gap-3">
                          <div className="mt-1 w-2 h-2 rounded-full bg-rose-500 shadow-[0_0_8px_rgba(244,63,94,0.4)] flex-shrink-0"></div>
                          <span className="text-gray-700 text-xs font-semibold leading-relaxed" title={booking.dropoffAddress}>{booking.dropoffAddress}</span>
                        </div>
                      </div>
                    </td>

                    {/* Extra infók / Forrás */}
                    <td className="px-6 py-6 align-top">
                      <div className="flex flex-col items-start gap-3 w-full">
                        <span className="inline-flex items-center px-3 py-1 rounded-lg text-[10px] font-black bg-gray-50 text-gray-700 uppercase tracking-[0.2em] border border-gray-200/70 shadow-sm">
                          <span className="w-1.5 h-1.5 rounded-full bg-gray-400 mr-2"></span>
                          {booking.source || 'Ismeretlen forrás'}
                        </span>
                        {booking.notes ? (
                          <div className="flex flex-col gap-1.5 w-full">
                            <div className="flex items-center gap-1.5 mb-0.5">
                              <span className="w-1.5 h-1.5 rounded-full bg-amber-500"></span>
                              <span className="text-[9px] font-black text-gray-400 uppercase tracking-[0.2em]">Foglalási Infók</span>
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                              {parseNotes(booking.notes).map((item, idx) => (
                                <div
                                  key={idx}
                                  title={item.label ? `${item.label}: ${item.value}` : item.value}
                                  className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold leading-snug shadow-[0_1px_2px_rgba(0,0,0,0.04)] transition-all hover:scale-[1.02] hover:shadow-sm ${getBadgeStyle(item.label)}`}
                                >
                                  {item.label && (
                                    <span className="font-black tracking-wide opacity-80">{item.label}:</span>
                                  )}
                                  <span className="font-extrabold">{item.value}</span>
                                </div>
                              ))}
                            </div>
                          </div>
                        ) : (
                          <div className="flex items-center gap-2 text-gray-300 text-xs italic px-2 py-1">
                            <span className="w-1 h-1 rounded-full bg-gray-200"></span>
                            Nincs megjegyzés
                          </div>
                        )}
                      </div>
                    </td>

                    {/* E-mail Státusz & Műveletek */}
                    <td className="px-6 py-6 text-right align-top w-64">
                      <div className="flex flex-col items-end gap-3">
                        <div className="flex flex-col gap-1.5 text-xs font-bold w-full text-right mb-1">
                          <div>
                            <span className="text-gray-400 font-medium">Ügyfél e-mail: </span>
                            {booking.emails?.customerEmailSent ? (
                              <span className="text-emerald-600">Sikeres ✓</span>
                            ) : (
                              <span className="text-rose-500">Hiba ✗</span>
                            )}
                          </div>
                          <div>
                            <span className="text-gray-400 font-medium">Rendszer e-mail: </span>
                            {booking.emails?.adminEmailSent ? (
                              <span className="text-emerald-600">Sikeres ✓</span>
                            ) : (
                              <span className="text-rose-500">Hiba ✗</span>
                            )}
                          </div>
                        </div>

                        <div className="flex flex-col items-end gap-2 transition-opacity mt-4">
                          {booking.priceStatus === "sent" && (
                            <span className="inline-flex items-center px-3 py-1 rounded-md text-[10px] font-extrabold bg-blue-50 text-blue-600 uppercase tracking-widest border border-blue-100 mb-1">
                              Ár kiküldve ({booking.quotedPrice}) - Várakozás
                            </span>
                          )}
                          {booking.priceStatus === "accepted" && (
                            <>
                              <span className="inline-flex items-center px-3 py-1 rounded-md text-[10px] font-extrabold bg-emerald-50 text-emerald-600 uppercase tracking-widest border border-emerald-100 mb-1">
                                Ügyfél elfogadta ({booking.quotedPrice})
                              </span>
                              {booking.finalConfirmationSent ? (
                                <span className="inline-flex items-center px-3 py-1 rounded-md text-[10px] font-extrabold bg-purple-50 text-purple-600 uppercase tracking-widest border border-purple-100 mb-1">
                                  Véglegesítve ✓
                                </span>
                              ) : (
                                <button
                                  onClick={() => {
                                    setBookingForFinal(booking);
                                    setDriverPhone(booking.driverDetails?.phone || native[booking._id]?.driverPhone || "");
                                    setLicensePlate(booking.driverDetails?.licensePlate || native[booking._id]?.vehiclePlates || "");
                                    setFinalPickupDate(booking.pickupDate || "");
                                    setFinalPickupTime(booking.pickupTime || "");
                                    setFinalPickupAddress(booking.pickupAddress || "");
                                    setFinalConfirmModalOpen(true);
                                  }}
                                  className="inline-flex items-center justify-center w-full sm:w-auto px-4 py-2 text-[10px] font-extrabold tracking-widest uppercase rounded-xl transition-all bg-emerald-500 text-white hover:bg-emerald-600 hover:shadow-lg hover:shadow-emerald-500/20 mb-2 mt-1"
                                >
                                  Véglegesítés (Sofőr adatok)
                                </button>
                              )}
                            </>
                          )}
                          {booking.priceStatus === "rejected" && (
                            <span className="inline-flex items-center px-3 py-1 rounded-md text-[10px] font-extrabold bg-rose-50 text-rose-600 uppercase tracking-widest border border-rose-100 mb-1">
                              Ügyfél elutasította
                            </span>
                          )}
                          {booking.priceStatus === "admin_rejected" && (
                            <span className="inline-flex items-center px-3 py-1 rounded-md text-[10px] font-extrabold bg-rose-50 text-rose-600 uppercase tracking-widest border border-rose-100 mb-1">
                              Admin elutasította
                            </span>
                          )}
                          
                          {(!booking.priceStatus || booking.priceStatus === "rejected") ? (
                            <div className="flex gap-2 mb-2 w-full sm:w-auto">
                              <button
                                onClick={() => {
                                  setBookingForQuote(booking);
                                  setQuotePrice(booking.quotedPrice || "");
                                  setPriceQuoteModalOpen(true);
                                }}
                                className="inline-flex items-center justify-center flex-1 px-4 py-2 text-[10px] font-extrabold tracking-widest uppercase rounded-xl transition-all bg-amber-500 text-white hover:bg-amber-600 hover:shadow-lg hover:shadow-amber-500/20"
                              >
                                Ár kiküldése
                              </button>
                              <button
                                onClick={() => {
                                  setBookingForReject(booking);
                                  setRejectModalOpen(true);
                                }}
                                className="inline-flex items-center justify-center flex-1 px-4 py-2 text-[10px] font-extrabold tracking-widest uppercase rounded-xl transition-all bg-rose-500 text-white hover:bg-rose-600 hover:shadow-lg hover:shadow-rose-500/20"
                              >
                                Elutasítás
                              </button>
                            </div>
                          ) : (
                            // Áron túl (kiküldve / elfogadva / akár már véglegesítve / korábban elutasítva) is
                            // mindig legyen lemondási lehetőség - ugyanarra az elutasítás-mechanizmusra kötve.
                            <button
                              onClick={() => {
                                setBookingForReject(booking);
                                setRejectModalOpen(true);
                              }}
                              className="inline-flex items-center justify-center w-full sm:w-auto px-4 py-2 text-[10px] font-extrabold tracking-widest uppercase rounded-xl transition-all bg-white text-rose-600 border-2 border-rose-200 hover:bg-rose-50 hover:border-rose-300 mb-2"
                            >
                              Foglalás lemondása
                            </button>
                          )}

                          {/* Részletek Gomb */}
                          <button
                            onClick={() => setSelectedBooking(booking)}
                            className="inline-flex items-center justify-center w-full sm:w-auto px-4 py-2 text-[10px] font-extrabold tracking-widest uppercase rounded-xl transition-all bg-[#0035A8] text-white hover:bg-[#00277A] hover:shadow-lg hover:shadow-[#0035A8]/20"
                          >
                            Részletek megtekintése
                          </button>

                          <div className="flex gap-2">
                            {/* Customer Email Button */}
                            <button
                              onClick={() => openEmail(booking._id, "customer")}
                              disabled={!booking.emails?.hasCustomerEmailHtml || emailLoading === `${booking._id}:customer`}
                              className={`inline-flex items-center justify-center px-3 py-1.5 text-[10px] font-extrabold tracking-wider uppercase rounded-lg transition-all ${
                                booking.emails?.hasCustomerEmailHtml
                                  ? "bg-gray-100 text-gray-700 hover:bg-gray-200"
                                  : "bg-gray-50 text-gray-300 cursor-not-allowed"
                              }`}
                            >
                              {emailLoading === `${booking._id}:customer` ? "Betöltés…" : "Ügyfél E-mail"}
                            </button>

                            {/* Admin Email Button */}
                            <button
                              onClick={() => openEmail(booking._id, "admin")}
                              disabled={!booking.emails?.hasAdminEmailHtml || emailLoading === `${booking._id}:admin`}
                              className={`inline-flex items-center justify-center px-3 py-1.5 text-[10px] font-extrabold tracking-wider uppercase rounded-lg transition-all border ${
                                booking.emails?.hasAdminEmailHtml
                                  ? "bg-white border-gray-200 text-gray-600 hover:border-gray-300 hover:bg-gray-50"
                                  : "bg-transparent border-transparent text-gray-300 cursor-not-allowed"
                              }`}
                            >
                              {emailLoading === `${booking._id}:admin` ? "Betöltés…" : "Admin E-mail"}
                            </button>
                          </div>
                        </div>
                      </div>
                    </td>
                  </tr>
                );
              })}
              
              {visibleBookings.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-6 py-20 text-center">
                    <div className="inline-flex flex-col items-center justify-center">
                      <div className="w-12 h-12 rounded-full bg-gray-50 flex items-center justify-center mb-4">
                        <svg className="w-6 h-6 text-gray-300" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20 13V6a2 2 0 00-2-2H6a2 2 0 00-2 2v7m16 0v5a2 2 0 01-2 2H6a2 2 0 01-2-2v-5m16 0h-2.586a1 1 0 00-.707.293l-2.414 2.414a1 1 0 01-.707.293h-3.172a1 1 0 01-.707-.293l-2.414-2.414A1 1 0 006.586 13H4" />
                        </svg>
                      </div>
                      <span className="text-gray-400 font-extrabold tracking-[0.2em] uppercase text-xs">{searchText ? "Nincs találat a keresésre" : "Még nincsenek foglalások a rendszerben"}</span>
                    </div>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
        </>
      )}
    </div>
  );
}
