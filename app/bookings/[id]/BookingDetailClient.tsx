"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import RideGroupPanel, { type RideGroupPanelData, type SameDayGroupOption } from "./RideGroupPanel";
import RouteLabelEditor from "./RouteLabelEditor";
import AddressRequestPanel from "./AddressRequestPanel";
import { motion, AnimatePresence } from "framer-motion";
import type { Booking, BookingStatus, PaymentMethod } from "@/lib/bookings";
import { getStatusDisplay } from "@/lib/booking-status";
import { looksLikeAirport } from "@/lib/airport-detect";
import { CURRENCIES, currencySymbol, formatPrice, normalizeCurrency, type Currency } from "@/lib/currency";
import WebQuotePanel from "./WebQuotePanel";
import { getPartnerColorClasses, partnerBadgeLabel, resolvePartnerMeta, webKindLabel } from "@/lib/partner-meta";
import type { Driver } from "@/lib/drivers";
import type { Vehicle } from "@/lib/vehicles";
import type { AuditLog } from "@/lib/audit-logs";
import type { DriverScheduleConflict } from "@/lib/driver-schedule";
import {
  ChevronRight,
  Home,
  ArrowLeft,
  User,
  Mail,
  Phone,
  MapPin,
  ArrowRight,
  CalendarDays,
  Clock,
  Users2,
  Luggage,
  CreditCard,
  StickyNote,
  UserCircle2,
  CarFront,
  Link2,
  Link2Off,
  Save,
  History,
  CheckCircle2,
  XCircle,
  Info,
  Map,
  Send,
  Printer,
  Check,
  Loader2,
  X,
  ShieldCheck,
  Building2,
  BadgeCheck,
  RefreshCw,
  Plus,
  Zap,
  ChevronDown,
  Search,
  Lock,
  AlertCircle,
  Banknote,
  Eye,
  EyeOff,
  PencilLine,
  Trash2,
  ShieldAlert,
  MailCheck,
  MailX,
} from "lucide-react";

const HUN_MONTHS = [
  "Január", "Február", "Március", "Április", "Május", "Június",
  "Július", "Augusztus", "Szeptember", "Október", "November", "December",
];
const HUN_WEEKDAYS_LONG = ["Vasárnap", "Hétfő", "Kedd", "Szerda", "Csütörtök", "Péntek", "Szombat"];

const STATUS_OPTIONS: { value: BookingStatus; label: string }[] = [
  { value: "pending", label: "Beérkezett" },
  { value: "modified", label: "Módosított" },
  { value: "confirmed", label: "Értesítve" },
  { value: "completed", label: "Befejezett" },
  { value: "cancelled", label: "Lemondott" },
];

const PAYMENT_OPTIONS: {
  value: PaymentMethod;
  label: string;
  description: string;
  icon: typeof CreditCard;
  iconBg: string;
  iconText: string;
}[] = [
  {
    value: "card",
    label: "Bankkártya",
    description: "Online, kártyás fizetés",
    icon: CreditCard,
    iconBg: "bg-blue-50",
    iconText: "text-blue-600",
  },
  {
    value: "bank",
    label: "Banki átutalás",
    description: "Előre utalással rendezve",
    icon: Building2,
    iconBg: "bg-violet-50",
    iconText: "text-violet-600",
  },
  {
    value: "cash",
    label: "Készpénz",
    description: "Helyszíni, készpénzes fizetés",
    icon: Banknote,
    iconBg: "bg-emerald-50",
    iconText: "text-emerald-600",
  },
];

function paymentLabel(method: PaymentMethod) {
  return PAYMENT_OPTIONS.find((o) => o.value === method)?.label || method;
}

function paymentMeta(method: PaymentMethod) {
  return PAYMENT_OPTIONS.find((o) => o.value === method) || PAYMENT_OPTIONS[0];
}

function statusMeta(status: BookingStatus) {
  const d = getStatusDisplay(status);
  return {
    chip: d.chip,
    pill: `bg-gradient-to-r ${d.gradient} text-white ${d.shadow}`,
    dot: d.dot,
    label: d.label,
  };
}

function actionBadge(action: string) {
  if (action.startsWith("booking.address_request"))
    return "bg-amber-50 text-amber-700 border-amber-200";
  if (action.startsWith("booking.ride_group"))
    return "bg-indigo-50 text-indigo-700 border-indigo-200";
  if (action.startsWith("booking.created"))
    return "bg-blue-50 text-blue-700 border-blue-200";
  if (action.startsWith("booking.partner_modified"))
    return "bg-amber-50 text-amber-700 border-amber-200";
  if (action.startsWith("booking.assigned"))
    return "bg-violet-50 text-violet-700 border-violet-200";
  if (action.startsWith("booking.status_changed"))
    return "bg-amber-50 text-amber-700 border-amber-200";
  if (action.startsWith("booking.modified"))
    return "bg-slate-50 text-slate-700 border-slate-200";
  if (action.startsWith("booking.cancelled"))
    return "bg-rose-50 text-rose-700 border-rose-200";
  return "bg-slate-50 text-slate-600 border-slate-200";
}

function actionLabel(action: string) {
  if (action.startsWith("booking.address_request")) return "Címbekérés";
  if (action.startsWith("booking.ride_group")) return "Összeültetés";
  if (action.startsWith("booking.created")) return "Létrehozva";
  if (action.startsWith("booking.partner_modified")) return "Partner módosítása";
  if (action.startsWith("booking.assigned")) return "Hozzárendelve";
  if (action.startsWith("booking.status_changed")) return "Státusz váltás";
  if (action.startsWith("booking.modified")) return "Módosítva";
  if (action.startsWith("booking.cancelled")) return "Lemondva";
  if (action.startsWith("driver.created")) return "Sofőr létrehozva";
  if (action.startsWith("vehicle.modified")) return "Jármű módosítva";
  if (action.startsWith("notification.sent")) return "Értesítés elküldve";
  return action;
}

function actionDotColor(action: string) {
  if (action.startsWith("booking.address_request")) return "bg-amber-500";
  if (action.startsWith("booking.ride_group")) return "bg-indigo-500";
  if (action.startsWith("booking.created")) return "bg-blue-500";
  if (action.startsWith("booking.partner_modified")) return "bg-amber-500";
  if (action.startsWith("booking.assigned")) return "bg-violet-500";
  if (action.startsWith("booking.status_changed")) return "bg-amber-500";
  if (action.startsWith("booking.modified")) return "bg-slate-400";
  if (action.startsWith("booking.cancelled")) return "bg-rose-500";
  return "bg-slate-400";
}

function relativeTime(timestamp: number, now: number): string {
  const diff = now - timestamp;
  const s = Math.floor(diff / 1000);
  if (s < 60) return `${Math.max(0, s)} másodperce`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m} perce`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h} órája`;
  const d = Math.floor(h / 24);
  if (d < 7) return `${d} napja`;
  const w = Math.floor(d / 7);
  if (w < 5) return `${w} hete`;
  return new Date(timestamp).toLocaleDateString("hu-HU");
}

type PassengerNotice = {
  state: "notified" | "failed" | "no-email" | "pending";
  at?: number;
  by?: string;
  to?: string;
  previouslyNotified?: boolean;
};

/**
 * Az "Utas értesítve" sáv állapota. Az új foglalásoknál a finalize API által mentett passenger* mezőkből,
 * a funkció előtt véglegesítetteknél az auditTrail "Véglegesítve (utas értesítve)" bejegyzéséből.
 */
function passengerNotice(booking: Booking): PassengerNotice {
  if (booking.passengerNotifiedAt) {
    return {
      state: booking.passengerNotifyFailed ? "failed" : "notified",
      at: booking.passengerNotifiedAt,
      by: booking.passengerNotifiedBy,
      to: booking.passengerNotifiedTo,
      previouslyNotified: !!booking.passengerNotified,
    };
  }
  const legacy = [...(booking.auditTrail || [])]
    .reverse()
    .find((e) => e.details === "Véglegesítve (utas értesítve)");
  if (legacy && booking.travelerEmail) {
    return { state: "notified", at: legacy.timestamp, by: legacy.actor, to: booking.travelerEmail };
  }
  if (!booking.travelerEmail?.trim()) return { state: "no-email" };
  return { state: "pending" };
}

const AUDIT_FIELD_LABELS: Record<string, string> = {
  pickupDate: "Felvétel dátuma",
  pickupTime: "Felvételi időpont",
  fromAddress: "Felvételi cím",
  toAddress: "Érkezési cím",
  flightNumber: "Járatszám",
  travelers: "Utasok száma",
  luggage: "Csomagok száma",
  comment: "Diszpécseri megjegyzés",
  assignedDriverName: "Sofőr",
  assignedVehicleName: "Jármű",
  assignedDriverId: "Sofőr azonosító",
  assignedVehicleId: "Jármű azonosító",
  plannedDriverName: "Kiválasztott sofőr",
  plannedVehicleName: "Kiválasztott jármű",
  routeLabel: "Útvonal a naptárban",
  status: "Foglalás állapota",
  price: "Ár",
  companyName: "Cégnév",
  travelerName: "Utas neve",
  travelerEmail: "Utas email címe",
  travelerPhone: "Utas telefonszáma",
  secondTravelerEmail: "Második utas email címe",
  secondTravelerPhone: "Második utas telefonszáma",
  userEmail: "Foglaló email címe",
  paymentMethod: "Fizetési mód",
  transferType: "Transzfer típusa",
  fromType: "Felvétel típusa",
  toType: "Érkezés típusa",
  category: "Kategória",
  createdBy: "Létrehozta",
  bookingCode: "Foglalási kód",
  priceCurrency: "Pénznem",
};

type TravelerInfoDraft = {
  travelerName: string;
  travelerEmail: string;
  travelerPhone: string;
  secondTravelerEmail: string;
  secondTravelerPhone: string;
};

function travelerInfoFromBooking(b: Booking): TravelerInfoDraft {
  return {
    travelerName: b.travelerName || "",
    travelerEmail: b.travelerEmail || "",
    travelerPhone: b.travelerPhone || "",
    secondTravelerEmail: b.secondTravelerEmail || "",
    secondTravelerPhone: b.secondTravelerPhone || "",
  };
}

const TRAVELER_EMAIL_RE = /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/;
const TRAVELER_PHONE_RE = /^\+?[0-9][0-9\s()\-/.]{4,24}$/;

function formatAuditValue(value: unknown): string {
  if (value === undefined || value === null || value === "") return "—";
  if (typeof value === "object") return JSON.stringify(value);
  return String(value).replace(/\s+/g, " ").trim();
}

// Belső azonosítók, amelyeket a naplóban nem mutatunk (a mellettük lévő név elég).
const AUDIT_HIDDEN_FIELDS = new Set(["plannedDriverId", "plannedVehicleId"]);

function formatAuditDetails(log: AuditLog): string {
  let parsed: unknown = log.details;
  if (typeof parsed === "string") {
    const trimmed = parsed.trim();
    if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
      try {
        parsed = JSON.parse(trimmed);
      } catch {
        return parsed as string;
      }
    } else {
      return trimmed;
    }
  }

  if (!parsed || typeof parsed !== "object") return "";
  const obj = parsed as Record<string, unknown>;

  // Változáslista (diszpécseri és partneri módosítás is): csak a ténylegesen megváltozott mezők, magyar címkével.
  if (typeof obj.message === "string" && Array.isArray(obj.changes)) {
    const isPartner = log.action.startsWith("booking.partner_modified");
    const changeLines = (obj.changes as Array<{ field?: string; oldValue?: unknown; newValue?: unknown }>)
      .filter((c) => !AUDIT_HIDDEN_FIELDS.has(c.field || "") && formatAuditValue(c.oldValue) !== formatAuditValue(c.newValue))
      .map((c) => {
        const key = c.field || "";
        const label = isPartner && key === "comment" ? "Megjegyzés" : AUDIT_FIELD_LABELS[key] || key || "Adat";
        const isPick = label === "Kiválasztott sofőr" || label === "Kiválasztott jármű";
        const show = (v: unknown) => (isPick && (v === "" || v == null) ? "Egyik sem" : formatAuditValue(v));
        return `${label}: ${show(c.oldValue)} → ${show(c.newValue)}`;
      })
      .join("; ");
    return changeLines ? `${obj.message} (${changeLines})` : obj.message;
  }

  if (log.action === "booking.status_changed") {
    const from = (obj.from || obj.oldStatus) as BookingStatus | undefined;
    const to = (obj.to || obj.newStatus) as BookingStatus | undefined;
    const parts: string[] = [];
    if (from && to) parts.push(`${statusLabel(from)} → ${statusLabel(to)}`);
    const reason = (obj.message || obj.details) as string | undefined;
    if (reason) parts.push(reason);
    return parts.join(" · ");
  }

  if (log.action === "booking.modified") {
    if (obj.action === "price_approval_requested") {
      const parts = [`Árjóváhagyás kérve: ${Number(obj.requestedPrice || 0).toLocaleString("hu-HU")} Ft`];
      if (obj.reason) parts.push(`Indoklás: ${obj.reason}`);
      return parts.join(" · ");
    }
    if (obj.action === "price_approval_approved") {
      const parts = [`Árjóváhagyás elfogadva: ${Number(obj.requestedPrice || 0).toLocaleString("hu-HU")} Ft`];
      if (obj.comment) parts.push(String(obj.comment));
      return parts.join(" · ");
    }
    if (obj.action === "price_approval_rejected") {
      const parts = [`Árjóváhagyás elutasítva: ${Number(obj.requestedPrice || 0).toLocaleString("hu-HU")} Ft`];
      if (obj.comment) parts.push(String(obj.comment));
      return parts.join(" · ");
    }
    // A kiválasztás törlése ("Egyik sem") üres névként érkezik — azt is megmutatjuk.
    const isClearedPick = (k: string, v: unknown) => v === "" && (k === "plannedDriverName" || k === "plannedVehicleName");
    const entries = Object.entries(obj).filter(
      ([k, v]) => !AUDIT_HIDDEN_FIELDS.has(k) && v !== undefined && v !== null && (v !== "" || isClearedPick(k, v))
    );
    if (entries.length === 0) return "";
    return entries
      .map(([key, value]) => `${AUDIT_FIELD_LABELS[key] || key}: ${isClearedPick(key, value) ? "Egyik sem" : value}`)
      .join("; ");
  }

  if (log.action === "booking.created") {
    const parts: string[] = [];
    if (obj.bookingCode) parts.push(`Foglalási kód: ${obj.bookingCode}`);
    if (obj.travelerName) parts.push(`Utas: ${obj.travelerName}`);
    return parts.join(" · ");
  }

  const entries = Object.entries(obj).filter(([k, v]) => !AUDIT_HIDDEN_FIELDS.has(k) && v !== undefined && v !== null && v !== "");
  return entries.map(([key, value]) => `${AUDIT_FIELD_LABELS[key] || key}: ${value}`).join("; ");
}

function categoryGradient(cat: string, partnerMeta = resolvePartnerMeta({})) {
  if (partnerMeta) return partnerMeta.gradient;
  switch (cat) {
    case "airport":
      return "from-sky-500 to-indigo-600 shadow-sky-500/25";
    case "city":
      return "from-violet-500 to-fuchsia-600 shadow-violet-500/25";
    case "long-distance":
      return "from-orange-500 to-rose-600 shadow-orange-500/25";
    case "vip":
      return "from-amber-400 to-amber-600 shadow-amber-500/30";
    case "partner":
      return "from-emerald-500 to-teal-600 shadow-emerald-500/25";
    default:
      return "from-slate-500 to-slate-700 shadow-slate-500/25";
  }
}

function categoryLabel(cat: string, partnerMeta = resolvePartnerMeta({})) {
  if (partnerMeta) return partnerBadgeLabel(partnerMeta);
  return (
    {
      airport: "Repülőtéri",
      city: "Városi",
      "long-distance": "Távolsági",
      vip: "VIP",
      partner: "Partner",
    } as Record<string, string>
  )[cat] || cat;
}

function formatHuDate(dateStr: string): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  const weekday = HUN_WEEKDAYS_LONG[dt.getDay()];
  return `${weekday}, ${y}. ${HUN_MONTHS[(m || 1) - 1]} ${d}.`;
}

/**
 * Kézzel beírt felvételi időpont egységesítése "ÓÓ:PP" alakra. Elfogadja pl.: "9:30", "09.30", "930",
 * "0930", "21", "21:5" nem (a perc két számjegy). Érvénytelen bevitelnél null.
 */
function normalizeTimeInput(raw: string): string | null {
  const t = raw.trim().replace(/\s+/g, "");
  if (!t) return null;
  const withMinutes = /^(\d{1,2})[:.,]?(\d{2})$/.exec(t);
  const hourOnly = /^(\d{1,2})[:.,]?$/.exec(t);
  const h = Number(withMinutes ? withMinutes[1] : hourOnly ? hourOnly[1] : NaN);
  const m = withMinutes ? Number(withMinutes[2]) : 0;
  if (!Number.isInteger(h) || h > 23 || m > 59) return null;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

function AssignmentSelect({
  label,
  icon: Icon,
  value,
  placeholder,
  options,
  onChange,
  variant = "default",
  noneLabel,
}: {
  label: string;
  icon: typeof UserCircle2;
  value: string;
  placeholder: string;
  options: Array<{
    id: string;
    title: string;
    subtitle: string;
    status?: string;
    statusClass?: string;
    unavailable?: boolean;
  }>;
  onChange: (value: string) => void;
  variant?: "default" | "vehicle";
  /** Ha meg van adva, a lista tetején egy "Egyik sem" sor törli a kiválasztást. */
  noneLabel?: string;
}) {
  const [open, setOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [menuPosition, setMenuPosition] = useState<{ top?: number; bottom?: number; left: number; width: number; maxHeight: number } | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const keyboardNav = useRef(false);
  const selected = options.find((option) => option.id === value);
  const filteredOptions = useMemo(() => {
    const normalizedSearch = searchTerm.trim().toLowerCase();
    if (!normalizedSearch) return options;
    return options.filter((option) =>
      `${option.title} ${option.subtitle} ${option.status || ""}`.toLowerCase().includes(normalizedSearch)
    );
  }, [options, searchTerm]);

  useEffect(() => {
    function close(event: MouseEvent) {
      const target = event.target as Node;
      const insideWrapper = wrapperRef.current?.contains(target);
      const insideMenu = menuRef.current?.contains(target);
      if (!insideWrapper && !insideMenu) {
        setOpen(false);
        setSearchTerm("");
      }
    }
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);

  useEffect(() => {
    if (!open) return;

    // Egész pixelre kerekítve, és csak tényleges változásnál frissítünk (nincs felesleges újrarenderelés)
    const applyPosition = (next: NonNullable<typeof menuPosition>) => {
      const rounded = {
        ...next,
        top: next.top === undefined ? undefined : Math.round(next.top),
        bottom: next.bottom === undefined ? undefined : Math.round(next.bottom),
        left: Math.round(next.left),
        width: Math.round(next.width),
        maxHeight: Math.round(next.maxHeight),
      };
      setMenuPosition((prev) =>
        prev &&
        prev.top === rounded.top &&
        prev.bottom === rounded.bottom &&
        prev.left === rounded.left &&
        prev.width === rounded.width &&
        prev.maxHeight === rounded.maxHeight
          ? prev
          : rounded
      );
    };

    const updateMenuPosition = () => {
      const trigger = wrapperRef.current?.getBoundingClientRect();
      if (!trigger) return;
      const gap = 8;
      const margin = 16;

      if (variant === "vehicle") {
        const sideGap = 12;
        const menuWidth = Math.min(380, Math.max(280, window.innerWidth - 32));
        const canOpenRight = trigger.right + sideGap + menuWidth <= window.innerWidth - margin;
        const left = canOpenRight ? trigger.right + sideGap : Math.max(margin, trigger.left - sideGap - menuWidth);
        const maxHeight = Math.min(520, window.innerHeight - margin * 2);
        const top = Math.min(Math.max(margin, trigger.top), Math.max(margin, window.innerHeight - maxHeight - margin));
        applyPosition({ top, left, width: menuWidth, maxHeight });
        return;
      }

      const desired = 400;
      const spaceBelow = window.innerHeight - trigger.bottom - gap - margin;
      const spaceAbove = trigger.top - gap - margin;
      const openBelow = spaceBelow >= Math.min(desired, 300) || spaceBelow >= spaceAbove;
      const width = Math.min(trigger.width, window.innerWidth - margin * 2);
      const left = Math.min(Math.max(margin, trigger.left), Math.max(margin, window.innerWidth - width - margin));
      if (openBelow) {
        applyPosition({ top: trigger.bottom + gap, left, width, maxHeight: Math.max(200, Math.min(desired, spaceBelow)) });
      } else {
        applyPosition({ bottom: window.innerHeight - trigger.top + gap, left, width, maxHeight: Math.max(200, Math.min(desired, spaceAbove)) });
      }
    };

    updateMenuPosition();
    let frame = 0;
    const scheduleUpdate = (event?: Event) => {
      // A menü saját listájának görgetése nem mozgathatja a menüt
      if (event?.target instanceof Node && menuRef.current?.contains(event.target)) return;
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        updateMenuPosition();
      });
    };
    window.addEventListener("resize", scheduleUpdate);
    window.addEventListener("scroll", scheduleUpdate, true);
    return () => {
      if (frame) cancelAnimationFrame(frame);
      window.removeEventListener("resize", scheduleUpdate);
      window.removeEventListener("scroll", scheduleUpdate, true);
    };
  }, [open, variant]);

  useEffect(() => {
    if (!open) return;
    // Telefonon/érintőképernyőn nem fókuszálunk automatikusan, mert felugrana a billentyűzet és eltakarná a listát
    if (window.matchMedia("(hover: hover) and (pointer: fine)").matches) {
      searchRef.current?.focus({ preventScroll: true });
    }
  }, [open]);

  useEffect(() => {
    // Csak billentyűzetes lépkedésnél görgetünk az elemhez – egérrel/érintéssel soha, mert az szembemenne a görgetéssel
    if (!open || !keyboardNav.current) return;
    keyboardNav.current = false;
    const list = listRef.current;
    const el = list?.querySelector<HTMLElement>(`[data-index="${activeIndex}"]`);
    if (!list || !el) return;
    if (el.offsetTop < list.scrollTop) list.scrollTop = el.offsetTop;
    else if (el.offsetTop + el.offsetHeight > list.scrollTop + list.clientHeight) list.scrollTop = el.offsetTop + el.offsetHeight - list.clientHeight;
  }, [activeIndex, open]);

  const closeMenu = () => {
    setOpen(false);
    setSearchTerm("");
  };

  const selectOption = (option: { id: string; unavailable?: boolean }) => {
    if (option.unavailable) return;
    onChange(option.id);
    closeMenu();
  };

  const handleSearchKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    event.stopPropagation();
    if (event.key === "ArrowDown") {
      event.preventDefault();
      keyboardNav.current = true;
      setActiveIndex((i) => Math.max(0, Math.min(filteredOptions.length - 1, i + 1)));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      keyboardNav.current = true;
      setActiveIndex((i) => Math.max(0, i - 1));
    } else if (event.key === "Enter") {
      event.preventDefault();
      const option = filteredOptions[activeIndex];
      if (option) selectOption(option);
    } else if (event.key === "Escape") {
      event.preventDefault();
      closeMenu();
    }
  };

  const menuContent = open ? (
    <div
      ref={menuRef}
      className={`fixed z-[1000] flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white p-2 shadow-2xl shadow-slate-900/15 ${menuPosition ? "visible" : "invisible"}`}
      style={menuPosition ? {
        top: menuPosition.top,
        bottom: menuPosition.bottom,
        left: menuPosition.left,
        width: menuPosition.width,
        maxHeight: menuPosition.maxHeight,
      } : undefined}
    >
      <div className="flex shrink-0 items-center gap-2 border-b border-slate-100 px-2 pb-2">
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-500">
          <Search className="h-4 w-4" />
        </div>
        <input
          type="search"
          value={searchTerm}
          onChange={(event) => {
            setSearchTerm(event.target.value);
            setActiveIndex(0);
          }}
          onKeyDown={handleSearchKeyDown}
          placeholder={variant === "vehicle" ? "Keresés név vagy rendszám alapján…" : "Sofőr keresése…"}
          className="min-w-0 flex-1 bg-transparent py-2 text-xs font-semibold text-slate-800 outline-none placeholder:text-slate-400"
          ref={searchRef}
        />
        <span className="rounded-lg bg-slate-100 px-2 py-1 text-[9px] font-black text-slate-500">
          {filteredOptions.length}/{options.length}
        </span>
      </div>
      <div className="shrink-0 px-2 pb-1 pt-2 text-[9px] font-black uppercase tracking-[0.2em] text-slate-400">
        Választható {label.toLowerCase()}
      </div>
      <div ref={listRef} className="min-h-0 flex-1 overflow-y-auto overscroll-contain pr-0.5 [-webkit-overflow-scrolling:touch] [scrollbar-width:thin]">
        {noneLabel && !searchTerm.trim() && (
          <button
            type="button"
            onClick={() => {
              onChange("");
              closeMenu();
            }}
            className={`mb-1 flex w-full items-center gap-3 rounded-xl border border-dashed px-3 py-2.5 text-left transition-colors duration-100 active:bg-blue-50 ${
              value === "" ? "border-blue-200 bg-blue-50 text-blue-900" : "border-slate-200 hover:bg-slate-50"
            }`}
          >
            <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
              value === "" ? "bg-blue-600 text-white shadow-sm shadow-blue-600/20" : "bg-slate-100 text-slate-500"
            }`}>
              <X className="h-4 w-4" strokeWidth={2.4} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[13px] font-black text-slate-800">{noneLabel}</span>
              <span className="mt-0.5 block truncate text-[11px] font-medium text-slate-400">Nincs kiválasztva</span>
            </span>
          </button>
        )}
        {filteredOptions.map((option, index) => (
          <button
            key={option.id}
            type="button"
            data-index={index}
            disabled={option.unavailable}
            onClick={() => selectOption(option)}
            onMouseEnter={() => setActiveIndex(index)}
            className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors duration-100 active:bg-blue-50 ${
              option.unavailable
                ? "cursor-not-allowed opacity-45"
                : option.id === value
                  ? "bg-blue-50 text-blue-900"
                  : index === activeIndex
                    ? "bg-slate-50"
                    : ""
            }`}
          >
            <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
              option.unavailable ? "bg-slate-100 text-slate-400" : option.id === value ? "bg-blue-600 text-white shadow-sm shadow-blue-600/20" : "bg-slate-100 text-slate-500"
            }`}>
              <Icon className="h-4 w-4" strokeWidth={2.2} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[13px] font-black text-slate-800">{option.title}</span>
              <span className="mt-0.5 block truncate text-[11px] font-medium text-slate-400">{option.subtitle}</span>
            </span>
            {option.status && (
              <span className={`shrink-0 rounded-full border px-2 py-1 text-[9px] font-black uppercase tracking-wider ${option.statusClass || "border-slate-200 bg-slate-100 text-slate-500"}`}>
                {option.status}
              </span>
            )}
          </button>
        ))}
        {filteredOptions.length === 0 && (
          <div className="px-4 py-8 text-center">
            <div className="mx-auto mb-2 flex h-10 w-10 items-center justify-center rounded-xl bg-slate-100 text-slate-400">
              <Search className="h-4 w-4" />
            </div>
            <p className="text-xs font-bold text-slate-600">Nincs találat</p>
            <p className="mt-1 text-[11px] text-slate-400">Próbálj másik nevet vagy rendszámot.</p>
          </div>
        )}
      </div>
    </div>
  ) : null;

  return (
    <div ref={wrapperRef} className={`relative ${open ? "z-[120]" : "z-0"}`}>
      <label className="mb-2 flex items-center gap-2 text-[10px] font-black tracking-[0.2em] uppercase text-slate-400">
        <Icon className="h-3.5 w-3.5 text-blue-500" />
        {label}
      </label>
      <button
        type="button"
        onClick={() => {
          if (!open) {
            setMenuPosition(null);
            setActiveIndex(Math.max(0, options.findIndex((option) => option.id === value)));
          }
          setOpen((current) => !current);
          setSearchTerm("");
        }}
        className={`group flex w-full items-center gap-3 rounded-2xl border px-4 py-3.5 text-left transition-all ${
          open
            ? "border-blue-400 bg-white shadow-lg shadow-blue-500/10 ring-4 ring-blue-500/10"
            : "border-slate-200 bg-slate-50 hover:border-slate-300 hover:bg-white hover:shadow-md"
        }`}
      >
        <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${
          selected
            ? variant === "vehicle" ? "bg-gradient-to-br from-indigo-500 to-blue-600 text-white shadow-md shadow-blue-600/25" : "bg-blue-600 text-white shadow-md shadow-blue-600/25"
            : "bg-white text-slate-400 ring-1 ring-slate-200"
        }`}>
          <Icon className="h-5 w-5" strokeWidth={2.2} />
        </span>
        <span className="min-w-0 flex-1">
          <span className={`block truncate text-[13px] font-black ${selected ? "text-slate-900" : "text-slate-400"}`}>
            {selected?.title || placeholder}
          </span>
          <span className="mt-0.5 block truncate text-[11px] font-medium text-slate-400">
            {selected?.subtitle || (variant === "vehicle" ? "Válassz szabad járművet" : "Kattints a választható erőforrásokhoz")}
          </span>
        </span>
        {selected?.status && (
          <span className={`hidden rounded-full border px-2 py-1 text-[9px] font-black uppercase tracking-wider sm:inline-flex ${selected.statusClass || "border-slate-200 bg-slate-100 text-slate-500"}`}>
            {selected.status}
          </span>
        )}
        <ChevronDown className={`h-4 w-4 shrink-0 text-slate-400 transition-transform ${open ? "rotate-180 text-blue-600" : ""}`} />
      </button>

      {menuContent ? createPortal(menuContent, document.body) : null}
    </div>
  );
}

interface Toast {
  id: number;
  type: "success" | "error" | "info";
  title: string;
  message?: string;
}

export default function BookingDetailClient({
  booking: initialBooking,
  drivers,
  vehicles,
  auditLogs: initialAuditLogs,
  userEmail: _userEmail,
  userName = "",
  isAdmin = false,
  rideGroup = null,
  sameDayRideGroups = [],
}: {
  booking: Booking;
  drivers: Driver[];
  vehicles: Vehicle[];
  auditLogs: AuditLog[];
  userEmail: string;
  /** A bejelentkezett diszpécser neve (a felülbírálás vállalásához). */
  userName?: string;
  /** Csak admin fióknál igaz: ekkor jelenik meg a (tesztelési célú) út törlése gomb. */
  isAdmin?: boolean;
  /** Összeültetés: a foglalás közös fuvara (ha van). */
  rideGroup?: RideGroupPanelData | null;
  /** Összeültetés: az aznapi aktív közös fuvarok (ha a foglalás még önálló). */
  sameDayRideGroups?: SameDayGroupOption[];
}) {
  const router = useRouter();
  const [showAdminDelete, setShowAdminDelete] = useState(false);
  // Felülbírálás: a diszpécser név szerint vállalja, hogy ütközés / foglalt erőforrás ellenére kiosztja.
  const [overrideReason, setOverrideReason] = useState<string | null>(null);
  const [overrideAccepted, setOverrideAccepted] = useState(false);
  const [overrideNote, setOverrideNote] = useState("");
  // Beosztás naptár: kik nem elérhetők az út idején (szabadnap, szabadság, különjárat) – sofőr azonosító szerint
  const [scheduleConflicts, setScheduleConflicts] = useState<Record<string, DriverScheduleConflict[]>>({});
  const overriderName = userName.trim() || _userEmail;
  const [adminDeleting, setAdminDeleting] = useState(false);
  const toastIdRef = useRef<number>(0);

  const [booking, setBooking] = useState<Booking>(initialBooking);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>(initialAuditLogs);
  const [toasts, setToasts] = useState<Toast[]>([]);
  // A kiválasztás (planned*) akkor is megmarad, ha még nincs hozzárendelés; régi foglalásnál a hozzárendelés a kiinduló.
  const [selectedDriverId, setSelectedDriverId] = useState<string>(
    booking.plannedDriverId ?? booking.assignedDriverId ?? ""
  );
  const [selectedVehicleId, setSelectedVehicleId] = useState<string>(
    booking.plannedVehicleId ?? booking.assignedVehicleId ?? ""
  );
  // Szöveges állapot (nem number!): így törölhető a mező elejéről a felesleges "0" beírás közben.
  const [priceValue, setPriceValue] = useState<string>(booking.price ? String(booking.price) : "");
  const [priceCurrency, setPriceCurrency] = useState<Currency>(normalizeCurrency(booking.priceCurrency));
  const [statusValue, setStatusValue] = useState<BookingStatus>(booking.status);
  // Mentés után a szerver "Módosított"-ra válthatja a státuszt (pl. beírt ár) — a kijelzés kövesse azonnal.
  const [syncedStatus, setSyncedStatus] = useState<BookingStatus>(booking.status);
  if (booking.status !== syncedStatus) {
    setSyncedStatus(booking.status);
    setStatusValue(booking.status);
  }
  const [statusDropdownOpen, setStatusDropdownOpen] = useState(false);
  const [paymentDropdownOpen, setPaymentDropdownOpen] = useState(false);
  const [paymentSaving, setPaymentSaving] = useState(false);
  const [paymentMenuPos, setPaymentMenuPos] = useState<{ top: number; left: number; width: number } | null>(null);
  const paymentTriggerRef = useRef<HTMLButtonElement>(null);
  const paymentMenuRef = useRef<HTMLDivElement>(null);
  const [pickupDateDraft, setPickupDateDraft] = useState(initialBooking.pickupDate || "");
  const [pickupDateSaving, setPickupDateSaving] = useState(false);
  const [editingDest, setEditingDest] = useState(false);
  const [destDraft, setDestDraft] = useState(initialBooking.toAddress || "");
  const [destSaving, setDestSaving] = useState(false);
  const [editingFrom, setEditingFrom] = useState(false);
  const [fromDraft, setFromDraft] = useState(initialBooking.fromAddress || "");
  const [fromSaving, setFromSaving] = useState(false);
  const editingFromRef = useRef(false);
  const [editingFlight, setEditingFlight] = useState(false);
  const [flightDraft, setFlightDraft] = useState(initialBooking.flightNumber || "");
  const [flightSaving, setFlightSaving] = useState(false);
  const [editingTravelers, setEditingTravelers] = useState(false);
  const [travelersDraft, setTravelersDraft] = useState(String(initialBooking.travelers ?? 1));
  const [travelersSaving, setTravelersSaving] = useState(false);
  const [editingLuggage, setEditingLuggage] = useState(false);
  const [luggageDraft, setLuggageDraft] = useState(String(initialBooking.luggage ?? 0));
  const [luggageSaving, setLuggageSaving] = useState(false);
  const [editingPhone, setEditingPhone] = useState(false);
  const [phoneDraft, setPhoneDraft] = useState(initialBooking.travelerPhone || "");
  const [phoneSaving, setPhoneSaving] = useState(false);
  const [editingTravelerInfo, setEditingTravelerInfo] = useState(false);
  const [travelerInfoDraft, setTravelerInfoDraft] = useState<TravelerInfoDraft>(() => travelerInfoFromBooking(initialBooking));
  const [travelerInfoSaving, setTravelerInfoSaving] = useState(false);
  useEffect(() => {
    editingDestRef.current = editingDest;
    editingFromRef.current = editingFrom;
    editingLuggageRef.current = editingLuggage;
    editingPhoneRef.current = editingPhone;
    editingTravelersRef.current = editingTravelers;
  }, [editingDest, editingFrom, editingLuggage, editingPhone, editingTravelers]);
  const [pickupDateAutosaved, setPickupDateAutosaved] = useState(false);
  const pickupDateDirtyRef = useRef(false);
  const editingDestRef = useRef(false);
  const editingLuggageRef = useRef(false);
  const editingTravelersRef = useRef(false);
  const editingPhoneRef = useRef(false);
  const pickupDateAutosaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [assigning, setAssigning] = useState(false);
  const [savingPrice, setSavingPrice] = useState(false);
  const [bookingMetaSaving, setBookingMetaSaving] = useState(false);
  const [unassigning, setUnassigning] = useState(false);
  const [forceAssignment, setForceAssignment] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [isEditingNote, setIsEditingNote] = useState(false);
  const [pickupTimeSaving, setPickupTimeSaving] = useState(false);
  const [pickupTimeAutosaved, setPickupTimeAutosaved] = useState(false);
  const pickupTimeDirtyRef = useRef(false);
  const pickupTimeAutosaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [noteDraft, setNoteDraft] = useState(initialBooking.comment || "");
  const [pickupTimeDraft, setPickupTimeDraft] = useState(initialBooking.pickupTime || "");
  const [priceNeedsApproval, setPriceNeedsApproval] = useState(false);
  const [approvalRange, setApprovalRange] = useState<{ minAcceptable: number; maxAcceptable: number } | null>(null);
  const [showApprovalModal, setShowApprovalModal] = useState(false);
  const [approvalReason, setApprovalReason] = useState("");
  const [sendingApproval, setSendingApproval] = useState(false);
  const [isEditingPrice, setIsEditingPrice] = useState(false);

  const [now, setNow] = useState<number>(Date.now());
  
  useEffect(() => {
    setNow(Date.now());
    const interval = setInterval(() => setNow(Date.now()), 10000);
    return () => clearInterval(interval);
  }, []);

  const bookingId = booking._id || "";
  const partnerMeta = resolvePartnerMeta(booking);
  const partnerTone = partnerMeta ? getPartnerColorClasses(partnerMeta.accent) : null;
  const isAssigned = useMemo(
    () => !!booking.assignedDriverId && !!booking.assignedVehicleId,
    [booking.assignedDriverId, booking.assignedVehicleId]
  );
  const hasPrice = useMemo(() => booking.price !== undefined && booking.price !== null && booking.price > 0, [booking.price]);

  async function handleAdminDelete() {
    if (!isAdmin || adminDeleting) return;
    setAdminDeleting(true);
    try {
      const res = await fetch(`/api/bookings/${booking._id}`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirmCode: booking.bookingCode }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        pushToast("error", "Törlés sikertelen", data.error || "Ismeretlen hiba történt");
        setAdminDeleting(false);
        return;
      }
      setShowAdminDelete(false);
      pushToast("success", "Út törölve", `#${booking.bookingCode} véglegesen törölve.`);
      router.replace("/");
      router.refresh();
    } catch {
      pushToast("error", "Törlés sikertelen", "Hálózati hiba, próbáld újra.");
      setAdminDeleting(false);
    }
  }

  function pushToast(type: Toast["type"], title: string, message?: string) {
    toastIdRef.current += 1;
    const id = toastIdRef.current;
    setToasts((t) => [...t, { id, type, title, message }]);
    setTimeout(() => {
      setToasts((t) => t.filter((x) => x.id !== id));
    }, 4000);
  }

  useEffect(() => {
    const interval = setInterval(async () => {
      if (document.hidden) return;
      try {
        setRefreshing(true);
        const [bRes, aRes] = await Promise.all([
          fetch(`/api/bookings/${bookingId}`).then((r) => r.json().catch(() => ({}))),
          fetch(`/api/bookings/${bookingId}/audit`).then((r) => r.json().catch(() => ({}))),
        ]);
        if (bRes?.booking) {
          setBooking(bRes.booking);
          // Amíg a diszpécser épp szerkeszti (vagy az autosave még nem futott le), ne írjuk felül a piszkozatát.
          if (!pickupTimeDirtyRef.current) setPickupTimeDraft(bRes.booking.pickupTime || "");
        }
        if (Array.isArray(aRes?.logs)) setAuditLogs(aRes.logs.slice(0, 20));
      } catch {
      } finally {
        setTimeout(() => setRefreshing(false), 400);
      }
    }, 10000);
    return () => clearInterval(interval);
  }, [bookingId]);

  async function handleRefresh() {
    try {
      setRefreshing(true);
      const [bRes, aRes] = await Promise.all([
        fetch(`/api/bookings/${bookingId}`).then((r) => r.json().catch(() => ({}))),
        fetch(`/api/bookings/${bookingId}/audit`).then((r) => r.json().catch(() => ({}))),
      ]);
      if (bRes?.booking) {
        setBooking(bRes.booking);
        setSelectedDriverId(bRes.booking.plannedDriverId ?? bRes.booking.assignedDriverId ?? "");
        setSelectedVehicleId(bRes.booking.plannedVehicleId ?? bRes.booking.assignedVehicleId ?? "");
        setPriceValue(bRes.booking.price ? String(bRes.booking.price) : "");
        setPriceCurrency(normalizeCurrency(bRes.booking.priceCurrency));
        setStatusValue(bRes.booking.status);
        if (!pickupDateDirtyRef.current) setPickupDateDraft(bRes.booking.pickupDate || "");
        if (!editingDestRef.current) setDestDraft(bRes.booking.toAddress || "");
        if (!editingFromRef.current) setFromDraft(bRes.booking.fromAddress || "");
        setFlightDraft((prev) => (editingFlight ? prev : bRes.booking.flightNumber || ""));
        if (!editingLuggageRef.current) setLuggageDraft(String(bRes.booking.luggage ?? 0));
        if (!editingTravelersRef.current) setTravelersDraft(String(bRes.booking.travelers ?? 1));
        if (!editingPhoneRef.current) setPhoneDraft(bRes.booking.travelerPhone || "");
      }
      if (Array.isArray(aRes?.logs)) setAuditLogs(aRes.logs.slice(0, 20));
      pushToast("success", "Frissítve", "A foglalás adatai frissítve.");
    } catch {
      pushToast("error", "Frissítés sikertelen");
    } finally {
      setTimeout(() => setRefreshing(false), 400);
    }
  }

  async function handleSaveBookingMeta() {
    const patch: Partial<Booking> = {};
    const nextPickup = pickupTimeDraft.trim();
    const nextComment = noteDraft.trim();

    if (nextPickup !== (booking.pickupTime || "")) {
      patch.pickupTime = nextPickup;
    }
    if (nextComment !== (booking.comment || "")) {
      patch.comment = nextComment;
    }

    if (Object.keys(patch).length === 0) {
      setIsEditingNote(false);
      return;
    }

    try {
      setBookingMetaSaving(true);
      const res = await fetch(`/api/bookings/${bookingId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.booking) throw new Error(data?.error || "Hiba");
      setBooking(data.booking);
      pickupTimeDirtyRef.current = false;
      setPickupTimeDraft(data.booking.pickupTime || "");
      setNoteDraft(data.booking.comment || "");
      setIsEditingNote(false);
      pushToast("success", "Mentve", "A foglalás megjegyzése frissítve.");
    } catch (err) {
      const msg = err instanceof Error ? err.message : undefined;
      pushToast("error", "Mentés sikertelen", msg);
    } finally {
      setBookingMetaSaving(false);
    }

  }

  async function handleSavePickupTime(options: { silent?: boolean } = {}) {
    const nextPickup = pickupTimeDraft.trim();
    if (!nextPickup) {
      if (!options.silent) {
        pushToast("error", "Hiányzó felvételi időpont", "Add meg az adott foglalás felvételi idejét.");
      }
      return;
    }
    if (nextPickup === (booking.pickupTime || "")) {
      pickupTimeDirtyRef.current = false;
      return;
    }

    try {
      setPickupTimeSaving(true);
      const res = await fetch(`/api/bookings/${bookingId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pickupTime: nextPickup }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.booking) throw new Error(data?.error || "Hiba");
      setBooking(data.booking);
      pickupTimeDirtyRef.current = false;
      setPickupTimeDraft(data.booking.pickupTime || "");
      if (options.silent) {
        setPickupTimeAutosaved(true);
        setTimeout(() => setPickupTimeAutosaved(false), 2500);
      } else {
        pushToast("success", "Felvételi időpont mentve", "Ez az időpont kerül kiküldésre az utasnak és a sofőrnek.");
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : undefined;
      pushToast("error", "Időpont mentése sikertelen", msg);
    } finally {
      setPickupTimeSaving(false);
    }
  }

  // Autosave: amint a diszpécser érvényes, teljes HH:MM időpontot állít be, pár tized másodperc múlva
  // automatikusan mentjük - nem kell külön rákattintani a "Mentés" gombra.
  useEffect(() => {
    const trimmed = pickupTimeDraft.trim();
    const isCompleteTime = /^([01]\d|2[0-3]):([0-5]\d)$/.test(trimmed);
    const changed = trimmed !== (booking.pickupTime || "");
    pickupTimeDirtyRef.current = isCompleteTime && changed;

    if (pickupTimeAutosaveTimer.current) clearTimeout(pickupTimeAutosaveTimer.current);
    if (!isCompleteTime || !changed) return;

    pickupTimeAutosaveTimer.current = setTimeout(() => {
      void handleSavePickupTime({ silent: true });
    }, 800);
    return () => {
      if (pickupTimeAutosaveTimer.current) clearTimeout(pickupTimeAutosaveTimer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pickupTimeDraft]);

  async function handleStatusChange(newStatus: BookingStatus) {
    if (newStatus === booking.status) {
      setStatusDropdownOpen(false);
      return;
    }
    const ok = window.confirm(
      `Biztosan módosítani szeretnéd a státuszt?\n${statusLabel(booking.status)} → ${STATUS_OPTIONS.find((o) => o.value === newStatus)?.label}`
    );
    if (!ok) {
      setStatusDropdownOpen(false);
      return;
    }
    try {
      setStatusDropdownOpen(false);
      const res = await fetch(`/api/bookings/${bookingId}/status`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: newStatus }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.booking) throw new Error(data?.error || "Hiba");
      setBooking(data.booking);
      setStatusValue(newStatus);
      pushToast("success", "Státusz módosítva", `${statusLabel(booking.status)} → ${STATUS_OPTIONS.find((o) => o.value === newStatus)?.label}`);
      
      const aRes = await fetch(`/api/bookings/${bookingId}/audit`).then((r) => r.json().catch(() => ({})));
      if (Array.isArray(aRes?.logs)) setAuditLogs(aRes.logs.slice(0, 20));
      
    } catch (err) {
      const msg = err instanceof Error ? err.message : undefined;
      pushToast("error", "Sikertelen státuszváltás", msg);
    }
  }

  // Portálon (document.body) keresztül jelenítjük meg a fizetési mód menüt, hogy
  // az őt tartalmazó kártya overflow-hidden határa ne vágja le a listát.
  useEffect(() => {
    if (!paymentDropdownOpen) return;

    function updatePosition() {
      const rect = paymentTriggerRef.current?.getBoundingClientRect();
      if (!rect) return;
      setPaymentMenuPos({ top: rect.bottom + 8, left: rect.left, width: Math.max(rect.width, 256) });
    }
    updatePosition();

    function close(event: MouseEvent) {
      const target = event.target as Node;
      const insideTrigger = paymentTriggerRef.current?.contains(target);
      const insideMenu = paymentMenuRef.current?.contains(target);
      if (!insideTrigger && !insideMenu) setPaymentDropdownOpen(false);
    }

    window.addEventListener("scroll", updatePosition, true);
    window.addEventListener("resize", updatePosition);
    document.addEventListener("mousedown", close);
    return () => {
      window.removeEventListener("scroll", updatePosition, true);
      window.removeEventListener("resize", updatePosition);
      document.removeEventListener("mousedown", close);
    };
  }, [paymentDropdownOpen]);

  async function handleSavePaymentMethod(method: PaymentMethod) {
    if (method === booking.paymentMethod) {
      setPaymentDropdownOpen(false);
      return;
    }
    try {
      setPaymentDropdownOpen(false);
      setPaymentSaving(true);
      const res = await fetch(`/api/bookings/${bookingId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ paymentMethod: method }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.booking) throw new Error(data?.error || "Hiba");
      setBooking(data.booking);
      pushToast("success", "Fizetési mód módosítva", PAYMENT_OPTIONS.find((o) => o.value === method)?.label);
    } catch (err) {
      const msg = err instanceof Error ? err.message : undefined;
      pushToast("error", "Fizetési mód mentése sikertelen", msg);
    } finally {
      setPaymentSaving(false);
    }
  }

  async function handleSaveTravelers() {
    const n = Number(travelersDraft);
    if (travelersDraft.trim() === "" || !Number.isInteger(n) || n < 1 || n > 99) {
      pushToast("error", "Érvénytelen utasszám", "Adj meg egy 1 és 99 közötti egész számot.");
      return;
    }
    if (n === booking.travelers) {
      setEditingTravelers(false);
      return;
    }
    try {
      setTravelersSaving(true);
      const res = await fetch(`/api/bookings/${bookingId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ travelers: n }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.booking) throw new Error(data?.error || "Hiba");
      setBooking(data.booking);
      setTravelersDraft(String(data.booking.travelers ?? 1));
      setEditingTravelers(false);
      pushToast("success", "Utasok száma módosítva", `${data.booking.travelers} fő`);
    } catch (err) {
      pushToast("error", "Utasszám mentése sikertelen", err instanceof Error ? err.message : undefined);
    } finally {
      setTravelersSaving(false);
    }
  }

  // A sofőr/jármű kiválasztását azonnal elmentjük (hozzárendelés nélkül is), hogy visszalépve is megmaradjon.
  async function savePlannedSelection(
    patch: Pick<Booking, "plannedDriverId" | "plannedDriverName"> | Pick<Booking, "plannedVehicleId" | "plannedVehicleName">,
    revert: () => void
  ) {
    try {
      const res = await fetch(`/api/bookings/${bookingId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.booking) throw new Error(data?.error || "Hiba");
      setBooking(data.booking);
    } catch (err) {
      revert();
      pushToast("error", "A kiválasztás mentése nem sikerült", err instanceof Error ? err.message : undefined);
    }
  }

  function handleSelectDriver(id: string) {
    const previous = selectedDriverId;
    if (id === previous) return;
    setSelectedDriverId(id);
    const driver = drivers.find((d) => String(d._id) === id);
    void savePlannedSelection(
      { plannedDriverId: id, plannedDriverName: driver?.name || "" },
      () => setSelectedDriverId(previous)
    );
  }

  function handleSelectVehicle(id: string) {
    const previous = selectedVehicleId;
    if (id === previous) return;
    setSelectedVehicleId(id);
    const vehicle = vehicles.find((v) => String(v._id) === id);
    void savePlannedSelection(
      { plannedVehicleId: id, plannedVehicleName: vehicle?.name || "" },
      () => setSelectedVehicleId(previous)
    );
  }

  // A kiválasztható járművek ABC-sorrendben (név szerint, a számokat is helyesen rendezve).
  const sortedVehicles = useMemo(
    () => [...vehicles].sort((a, b) => (a.name || "").localeCompare(b.name || "", "hu", { numeric: true, sensitivity: "base" })),
    [vehicles]
  );

  async function handleSaveLuggage() {
    const n = Number(luggageDraft);
    if (luggageDraft.trim() === "" || !Number.isInteger(n) || n < 0 || n > 99) {
      pushToast("error", "Érvénytelen csomagszám", "Adj meg egy 0 és 99 közötti egész számot.");
      return;
    }
    if (n === booking.luggage) {
      setEditingLuggage(false);
      return;
    }
    try {
      setLuggageSaving(true);
      const res = await fetch(`/api/bookings/${bookingId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ luggage: n }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.booking) throw new Error(data?.error || "Hiba");
      setBooking(data.booking);
      setLuggageDraft(String(data.booking.luggage ?? 0));
      setEditingLuggage(false);
      pushToast("success", "Csomagok száma módosítva", `${data.booking.luggage} db`);
    } catch (err) {
      pushToast("error", "Csomagszám mentése sikertelen", err instanceof Error ? err.message : undefined);
    } finally {
      setLuggageSaving(false);
    }
  }

  async function handleSavePhone() {
    const next = phoneDraft.trim();
    if (!/^\+?[0-9][0-9\s()\-/.]{4,24}$/.test(next)) {
      pushToast("error", "Érvénytelen telefonszám", "Pl. +36 30 123 4567");
      return;
    }
    if (next === (booking.travelerPhone || "")) {
      setEditingPhone(false);
      return;
    }
    try {
      setPhoneSaving(true);
      const res = await fetch(`/api/bookings/${bookingId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ travelerPhone: next }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.booking) throw new Error(data?.error || "Hiba");
      setBooking(data.booking);
      setPhoneDraft(data.booking.travelerPhone || "");
      setEditingPhone(false);
      pushToast("success", "Telefonszám módosítva", data.booking.travelerPhone);
    } catch (err) {
      pushToast("error", "Telefonszám mentése sikertelen", err instanceof Error ? err.message : undefined);
    } finally {
      setPhoneSaving(false);
    }
  }

  function startEditingTravelerInfo() {
    setTravelerInfoDraft(travelerInfoFromBooking(booking));
    setEditingPhone(false);
    setEditingTravelerInfo(true);
  }

  async function handleSaveTravelerInfo() {
    const d = travelerInfoDraft;
    const next: TravelerInfoDraft = {
      travelerName: d.travelerName.replace(/\s+/g, " ").trim(),
      travelerEmail: d.travelerEmail.trim(),
      travelerPhone: d.travelerPhone.trim(),
      secondTravelerEmail: d.secondTravelerEmail.split(/[\s,;]+/).filter(Boolean).join(", "),
      secondTravelerPhone: d.secondTravelerPhone.split(/[,;]+/).map((p) => p.trim()).filter(Boolean).join(", "),
    };
    const current = travelerInfoFromBooking(booking);
    const patch: Partial<TravelerInfoDraft> = {};
    for (const key of Object.keys(next) as (keyof TravelerInfoDraft)[]) {
      if (next[key] !== current[key]) patch[key] = next[key];
    }
    if (Object.keys(patch).length === 0) {
      setEditingTravelerInfo(false);
      return;
    }
    if ("travelerName" in patch && !next.travelerName) {
      pushToast("error", "Hiányzó utasnév", "Az utas neve nem lehet üres.");
      return;
    }
    if ("travelerEmail" in patch && !TRAVELER_EMAIL_RE.test(next.travelerEmail)) {
      pushToast("error", "Érvénytelen e-mail cím", "Pl. nev@ceg.com");
      return;
    }
    if ("travelerPhone" in patch && !TRAVELER_PHONE_RE.test(next.travelerPhone)) {
      pushToast("error", "Érvénytelen telefonszám", "Pl. +36 30 123 4567");
      return;
    }
    if (
      "secondTravelerEmail" in patch &&
      next.secondTravelerEmail.split(", ").filter(Boolean).some((e) => !TRAVELER_EMAIL_RE.test(e))
    ) {
      pushToast("error", "Érvénytelen e-mail cím", "A második utas e-mail címét ellenőrizd (több cím vesszővel elválasztva).");
      return;
    }
    if (
      "secondTravelerPhone" in patch &&
      next.secondTravelerPhone.split(", ").filter(Boolean).some((p) => !TRAVELER_PHONE_RE.test(p))
    ) {
      pushToast("error", "Érvénytelen telefonszám", "A második utas telefonszámát ellenőrizd (több szám vesszővel elválasztva).");
      return;
    }
    try {
      setTravelerInfoSaving(true);
      const res = await fetch(`/api/bookings/${bookingId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.booking) throw new Error(data?.error || "Hiba");
      setBooking(data.booking);
      setPhoneDraft(data.booking.travelerPhone || "");
      setEditingTravelerInfo(false);
      pushToast("success", "Utas adatai módosítva", data.booking.travelerName);
      fetch(`/api/bookings/${bookingId}/audit`)
        .then((r) => r.json())
        .then((a) => {
          if (Array.isArray(a?.logs)) setAuditLogs(a.logs.slice(0, 20));
        })
        .catch(() => {});
    } catch (err) {
      pushToast("error", "Utas adatainak mentése sikertelen", err instanceof Error ? err.message : undefined);
    } finally {
      setTravelerInfoSaving(false);
    }
  }

  async function handleSavePickupAddress() {
    const next = fromDraft.trim();
    if (!next) {
      pushToast("error", "Hiányzó felvételi cím", "A felvételi cím nem lehet üres.");
      return;
    }
    if (next === (booking.fromAddress || "")) {
      setEditingFrom(false);
      return;
    }
    try {
      setFromSaving(true);
      const res = await fetch(`/api/bookings/${bookingId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fromAddress: next, fromType: looksLikeAirport(next) ? "airport" : "other" }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.booking) throw new Error(data?.error || "Hiba");
      setBooking(data.booking);
      setFromDraft(data.booking.fromAddress || "");
      setEditingFrom(false);
      pushToast("success", "Felvételi cím módosítva", data.booking.fromAddress);
    } catch (err) {
      pushToast("error", "Felvételi cím mentése sikertelen", err instanceof Error ? err.message : undefined);
    } finally {
      setFromSaving(false);
    }
  }

  async function handleSaveFlightNumber() {
    // Egységes formátum: nagybetű, szóközök nélkül (pl. "lh 1334" → "LH1334").
    const next = flightDraft.replace(/\s+/g, "").toUpperCase();
    if (next.length > 12) {
      pushToast("error", "Túl hosszú járatszám", "Legfeljebb 12 karakter lehet (pl. LH1334).");
      return;
    }
    if (next === (booking.flightNumber || "")) {
      setEditingFlight(false);
      return;
    }
    try {
      setFlightSaving(true);
      const res = await fetch(`/api/bookings/${bookingId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ flightNumber: next }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.booking) throw new Error(data?.error || "Hiba");
      setBooking(data.booking);
      setFlightDraft(data.booking.flightNumber || "");
      setEditingFlight(false);
      pushToast("success", "Járatszám módosítva", data.booking.flightNumber || "Járatszám törölve");
    } catch (err) {
      pushToast("error", "Járatszám mentése sikertelen", err instanceof Error ? err.message : undefined);
    } finally {
      setFlightSaving(false);
    }
  }

  /** Járatszám kijelzés + szerkesztés (ceruza), a cím-mezőkkel egyező stílusban. */
  function renderFlightNumber() {
    return (
      <div className="mt-3">
        <div className="text-[10px] font-black tracking-wider uppercase text-sky-600 mb-1">
          Flight number / Járatszám
        </div>
        {editingFlight ? (
          <div className="space-y-2">
            <input
              value={flightDraft}
              onChange={(e) => setFlightDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  void handleSaveFlightNumber();
                } else if (e.key === "Escape") {
                  setFlightDraft(booking.flightNumber || "");
                  setEditingFlight(false);
                }
              }}
              autoFocus
              placeholder="pl. LH1334"
              aria-label="Járatszám"
              className="w-full rounded-xl border border-sky-300 bg-white px-3 py-2 text-[15px] font-black uppercase tracking-wide text-slate-900 focus:border-sky-500 focus:outline-none focus:ring-4 focus:ring-sky-100"
            />
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void handleSaveFlightNumber()}
                disabled={flightSaving}
                className="inline-flex items-center gap-1.5 rounded-xl bg-slate-800 px-3.5 py-2 text-[10px] font-black tracking-[0.14em] uppercase text-white transition hover:bg-slate-900 disabled:opacity-60"
              >
                {flightSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                Mentés
              </button>
              <button
                type="button"
                onClick={() => {
                  setFlightDraft(booking.flightNumber || "");
                  setEditingFlight(false);
                }}
                disabled={flightSaving}
                className="rounded-xl border border-slate-200 px-3.5 py-2 text-[10px] font-black tracking-[0.14em] uppercase text-slate-500 transition hover:bg-slate-50"
              >
                Mégse
              </button>
            </div>
          </div>
        ) : (
          <div className="group flex items-start gap-2">
            <div className={booking.flightNumber ? "font-black text-slate-900 text-[16px]" : "italic text-slate-400 text-[13px] font-semibold"}>
              {booking.flightNumber || "Nincs megadva"}
            </div>
            <button
              type="button"
              onClick={() => {
                setFlightDraft(booking.flightNumber || "");
                setEditingFlight(true);
              }}
              title="Járatszám módosítása"
              aria-label="Járatszám módosítása"
              className="shrink-0 inline-flex items-center justify-center w-7 h-7 rounded-lg border border-slate-200 bg-white text-slate-400 hover:text-sky-600 hover:border-sky-300 transition"
            >
              <PencilLine className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>
    );
  }

  async function handleSaveDestination() {
    const next = destDraft.trim();
    if (!next) {
      pushToast("error", "Hiányzó úti cél", "Az úti cél nem lehet üres.");
      return;
    }
    if (next === (booking.toAddress || "")) {
      setEditingDest(false);
      return;
    }
    try {
      setDestSaving(true);
      const res = await fetch(`/api/bookings/${bookingId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ toAddress: next, toType: looksLikeAirport(next) ? "airport" : "other" }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.booking) throw new Error(data?.error || "Hiba");
      setBooking(data.booking);
      setDestDraft(data.booking.toAddress || "");
      setEditingDest(false);
      pushToast("success", "Úti cél módosítva", data.booking.toAddress);
    } catch (err) {
      pushToast("error", "Úti cél mentése sikertelen", err instanceof Error ? err.message : undefined);
    } finally {
      setDestSaving(false);
    }
  }

  async function handleSavePickupDate(nextDateRaw: string, options: { silent?: boolean } = {}) {
    const nextDate = nextDateRaw.trim();
    if (!nextDate) return;
    if (nextDate === (booking.pickupDate || "")) {
      pickupDateDirtyRef.current = false;
      return;
    }
    try {
      setPickupDateSaving(true);
      const res = await fetch(`/api/bookings/${bookingId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pickupDate: nextDate }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.booking) throw new Error(data?.error || "Hiba");
      setBooking(data.booking);
      pickupDateDirtyRef.current = false;
      setPickupDateDraft(data.booking.pickupDate || "");
      if (options.silent) {
        setPickupDateAutosaved(true);
        setTimeout(() => setPickupDateAutosaved(false), 2500);
      } else {
        pushToast("success", "Dátum módosítva", "Az utazás dátuma frissítve.");
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : undefined;
      pushToast("error", "Dátum mentése sikertelen", msg);
      setPickupDateDraft(booking.pickupDate || "");
    } finally {
      setPickupDateSaving(false);
    }
  }

  // Autosave: amint a diszpécser érvényes dátumot állít be, pár tized másodperc múlva
  // automatikusan mentjük - nem kell külön rákattintani a "Mentés" gombra.
  useEffect(() => {
    const trimmed = pickupDateDraft.trim();
    const isCompleteDate = /^\d{4}-\d{2}-\d{2}$/.test(trimmed);
    const changed = trimmed !== (booking.pickupDate || "");
    pickupDateDirtyRef.current = isCompleteDate && changed;

    if (pickupDateAutosaveTimer.current) clearTimeout(pickupDateAutosaveTimer.current);
    if (!isCompleteDate || !changed) return;

    pickupDateAutosaveTimer.current = setTimeout(() => {
      void handleSavePickupDate(trimmed, { silent: true });
    }, 800);
    return () => {
      if (pickupDateAutosaveTimer.current) clearTimeout(pickupDateAutosaveTimer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pickupDateDraft]);

  useEffect(() => {
    const date = booking.pickupDate || "";
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      setScheduleConflicts({});
      return;
    }
    const ctrl = new AbortController();
    const qs = new URLSearchParams({
      date,
      time: booking.pickupTime || "",
      category: String(booking.category || ""),
      from: booking.fromAddress || "",
      to: booking.toAddress || "",
    });
    fetch(`/api/driver-schedule/availability?${qs}`, { credentials: "include", cache: "no-store", signal: ctrl.signal })
      .then((r) => r.json())
      .then((d) => setScheduleConflicts(d?.conflicts || {}))
      .catch(() => {});
    return () => ctrl.abort();
  }, [booking.pickupDate, booking.pickupTime, booking.category, booking.fromAddress, booking.toAddress]);

  const selectedDriverScheduleConflicts = scheduleConflicts[selectedDriverId] || [];

  async function handleAssign(options: { force?: boolean } = {}) {
    const driver = drivers.find((d) => d._id === selectedDriverId);
    const vehicle = vehicles.find((v) => String(v._id) === selectedVehicleId);
    if (!driver || !vehicle) {
      pushToast("error", "Hiányzó kiválasztás", "Válaszd ki a sofőrt és a járművet.");
      return;
    }
    // Manuális felülbírálást csak a felugró ablakban, név szerinti vállalással lehet indítani.
    if (forceAssignment && !options.force) {
      setOverrideAccepted(false);
      setOverrideNote("");
      setOverrideReason(
        [
          ...selectedDriverScheduleConflicts.map((c) => c.message),
          "Manuális felülbírálást kértél: a kiosztás akkor is megtörténik, ha a sofőr vagy a jármű foglalt, úton van, szervizben van, vagy a beosztás szerint szabad / különjáraton van.",
        ].join(" ")
      );
      return;
    }
    try {
      setAssigning(true);
      const res = await fetch(`/api/bookings/${bookingId}/assign`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          driverId: driver._id,
          driverName: driver.name,
          vehicleId: String(vehicle._id),
          vehicleName: vehicle.name,
          forceOverride: options.force === true,
          ...(options.force ? { overrideAcceptedBy: overriderName, overrideNote: overrideNote.trim() } : {}),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 409 && !options.force) {
        // Ütközés: felugró ablak, ahol a diszpécser név szerint vállalhatja a felülbírálást.
        setOverrideAccepted(false);
        setOverrideNote("");
        setOverrideReason(data?.error || "A sofőr vagy a jármű ebben az időben foglalt.");
        return;
      }
      if (!res.ok || !data?.booking) throw new Error(data?.error || "Hiba");
      setBooking(data.booking);
      setStatusValue(data.booking.status);
      setOverrideReason(null);
      setForceAssignment(false);
      pushToast(
        "success",
        "Sikeres hozzárendelés!",
        options.force ? `Felülbírálva – vállalta: ${overriderName}.` : "Státusz automatikusan megerősítve."
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : undefined;
      pushToast("error", "Hozzárendelés sikertelen", msg);
    } finally {
      setAssigning(false);
    }
  }

  async function handleUnassign() {
    const ok = window.confirm("Biztosan visszavonod a hozzárendelést?");
    if (!ok) return;
    try {
      setUnassigning(true);
      const res = await fetch(`/api/bookings/${bookingId}/assign`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          driverId: "",
          driverName: "",
          vehicleId: "",
          vehicleName: "",
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.booking) throw new Error(data?.error || "Hiba");
      setBooking(data.booking);
      setSelectedDriverId("");
      setSelectedVehicleId("");
      setStatusValue(data.booking.status);
      pushToast("info", "Hozzárendelés visszavonva");
    } catch (err) {
      const msg = err instanceof Error ? err.message : undefined;
      pushToast("error", "Visszavonás sikertelen", msg);
    } finally {
      setUnassigning(false);
    }
  }

  async function handleSavePrice() {
    try {
      setSavingPrice(true);
      setPriceNeedsApproval(false);
      const res = await fetch(`/api/bookings/${bookingId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ price: Number(priceValue) || 0, priceCurrency }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || "Hiba");
      if (data?.needsApproval) {
        setPriceNeedsApproval(true);
        setApprovalRange({ minAcceptable: data.minAcceptable, maxAcceptable: data.maxAcceptable });
        pushToast("info", "Jóváhagyásra vár", "Az ár nem esik a meghatározott tartományba, ezért admin jóváhagyás szükséges.");
        return;
      }
      if (!data?.booking) throw new Error(data?.error || "Hiba");
      setBooking(data.booking);
      setIsEditingPrice(false);
      pushToast("success", "Ár mentve", formatPrice(Number(priceValue) || 0, priceCurrency));
    } catch (err) {
      const msg = err instanceof Error ? err.message : undefined;
      pushToast("error", "Ár mentés sikertelen", msg);
    } finally {
      setSavingPrice(false);
    }
  }

  async function handleSendApprovalRequest() {
    try {
      setSendingApproval(true);
      const res = await fetch(`/api/bookings/${bookingId}/price-approval`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ requestedPrice: Number(priceValue) || 0, currency: priceCurrency, reason: approvalReason }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.booking) throw new Error(data?.error || "Hiba");
      setBooking(data.booking);
      setShowApprovalModal(false);
      setApprovalReason("");
      setPriceNeedsApproval(false);
      pushToast("success", "Jóváhagyási kérés elküldve", "Az admin értesítést kapott a jóváhagyáshoz.");
    } catch (err) {
      const msg = err instanceof Error ? err.message : undefined;
      pushToast("error", "Jóváhagyás kérés sikertelen", msg);
    } finally {
      setSendingApproval(false);
    }
  }

  function handleSendReminder() {
    pushToast("info", "Emlékeztető elküldve", `Kézbesítve: ${booking.travelerEmail}`);
  }

  function handlePrint() {
    window.print();
  }

  function handleOpenMaps() {
    const from = encodeURIComponent(booking.fromAddress);
    const to = encodeURIComponent(booking.toAddress);
    const url = `https://www.google.com/maps/dir/?api=1&origin=${from}&destination=${to}&travelmode=driving`;
    window.open(url, "_blank", "noopener,noreferrer");
  }

  function handleCallClient() {
    window.location.href = `tel:${booking.travelerPhone}`;
  }

  const [finalizing, setFinalizing] = useState(false);
  const [finalizingWithDriver, setFinalizingWithDriver] = useState(false);

  async function handleFinalize(withDriver: boolean) {
    if (withDriver && !booking.assignedDriverId) {
      pushToast("error", "Nincs sofőr", "A kiküldéshez előbb rendelj hozzá egy sofőrt!");
      return;
    }
    const ok = window.confirm(
      withDriver
        ? booking.rideGroupId && booking.rideGroupCode
          ? `Ez az út a ${booking.rideGroupCode} közös fuvar része. A sofőr EGY összesítő e-mailt kap a fuvar összes nála lévő útjáról (nem utanként külön). Az utas nem kap értesítést. Kiküldöd?`
          : "Biztosan kiküldöd a fuvart a sofőrnek? (Csak a sofőr kap értesítést, az utas nem.)"
        : "Biztosan véglegesíted a foglalást? (Csak az utas kap értesítést, a sofőr nem.)"
    );
    if (!ok) return;

    try {
      if (withDriver) setFinalizingWithDriver(true);
      else setFinalizing(true);

      const res = await fetch(`/api/bookings/${bookingId}/finalize`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ withDriver }),
      });
      const data = await res.json().catch(() => ({}));

      if (!res.ok || !data?.booking) throw new Error(data?.error || "Hiba");
      
      setBooking(data.booking);
      setStatusValue(data.booking.status);
      pushToast(
        "success",
        withDriver ? "Kiküldve a sofőrnek" : "Sikeres véglegesítés",
        withDriver ? data?.groupNotice || "A sofőr megkapta a fuvart." : "Az utas megkapta a visszaigazolást."
      );
      if (data?.warning) {
        pushToast("info", "E-mail figyelmeztetés", data.warning);
      }
      
      // Frissítsük az audit logokat, hogy egyből látszódjon a naplóban a véglegesítés
      const aRes = await fetch(`/api/bookings/${bookingId}/audit`).then((r) => r.json().catch(() => ({})));
      if (Array.isArray(aRes?.logs)) setAuditLogs(aRes.logs.slice(0, 20));
      
    } catch (err) {
      const msg = err instanceof Error ? err.message : undefined;
      pushToast("error", "Véglegesítés sikertelen", msg || "Ismeretlen hiba történt");
    } finally {
      setFinalizing(false);
      setFinalizingWithDriver(false);
    }
  }

  const sMeta = statusMeta(statusValue);

  return (
    <div className="min-h-screen text-slate-900 antialiased bg-gradient-to-br from-slate-50 via-white to-blue-50/30">
      <div className="fixed inset-0 pointer-events-none overflow-hidden">
        <div className="absolute -top-40 -left-32 w-[32rem] h-[32rem] rounded-full bg-gradient-to-br from-blue-400/20 to-indigo-500/20 blur-3xl opacity-60" />
        <div className="absolute -bottom-40 -right-20 w-[36rem] h-[36rem] rounded-full bg-gradient-to-tr from-emerald-400/10 via-sky-400/10 to-blue-400/15 blur-3xl opacity-70" />
        <div className="absolute top-1/3 right-1/4 w-80 h-80 rounded-full bg-indigo-300/10 blur-3xl" />
      </div>

      <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 pb-20">
        {statusValue === 'modified' && booking.auditTrail?.[booking.auditTrail.length - 1]?.action === 'partner_modified' && (
          <motion.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            className="mb-6 rounded-2xl bg-orange-50 border border-orange-200 p-4 flex items-start gap-3 shadow-sm"
          >
            <AlertCircle className="w-5 h-5 text-orange-600 shrink-0 mt-0.5" />
            <div>
              <h3 className="text-sm font-black text-orange-900 mb-1">Módosított foglalás!</h3>
              <p className="text-xs font-medium text-orange-800 leading-relaxed">
                Ezt a foglalást a partner módosította. Kérlek ellenőrizd az adatokat, majd nyomj a <strong>Véglegesítés</strong> vagy <strong>Kiküldés Sofőrnek</strong> gombra, hogy az új adatok eljussanak az utashoz és a sofőrhöz!
              </p>
            </div>
          </motion.div>
        )}

        <motion.header
          initial={{ opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, ease: "easeOut" }}
          className="mb-8"
        >
          {/* Felső sáv: Vissza gomb és Morzsamenü */}
          <div className="flex items-center gap-3 mb-6">
            <button
              onClick={() => {
                if (window.history.length > 1) router.back();
                else router.push("/");
              }}
              className="shrink-0 w-12 h-12 rounded-2xl bg-white border border-slate-200 text-slate-600 hover:text-slate-900 hover:shadow-md hover:-translate-y-0.5 transition-all flex items-center justify-center"
              title="Vissza"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-500">
                <Home className="w-4 h-4" />
                <button
                  onClick={() => router.push("/")}
                  className="hover:text-slate-800 transition"
                >
                  Irányítópult
                </button>
                <ChevronRight className="w-3.5 h-3.5" />
                <button
                  onClick={() => router.push("/bookings")}
                  className="hover:text-slate-800 transition"
                >
                  Foglalások
                </button>
                <ChevronRight className="w-3.5 h-3.5" />
                <span className="text-slate-800">#{booking.bookingCode}</span>
              </div>
            </div>
          </div>

          {/* Fő vezérlőpult - 56 éves felhasználóknak optimalizálva (Nagy gombok, egyértelmű feliratok) */}
          <div className="bg-white rounded-3xl shadow-xl shadow-slate-200/50 border border-slate-200 p-6">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
              
              {/* Bal oldal: Státusz */}
              <div className="flex-shrink-0">
                <div className="text-xs font-black tracking-widest uppercase text-slate-400 mb-2.5">
                  Foglalás státusza
                </div>
                <div className="relative">
                  <button
                    onClick={() => setStatusDropdownOpen((v) => !v)}
                    className={`inline-flex items-center justify-between gap-4 px-6 py-4 rounded-2xl ${sMeta.pill} shadow-lg hover:shadow-xl transition-all min-w-[240px]`}
                  >
                    <div className="flex items-center gap-3">
                      <div className="relative flex items-center justify-center">
                        <span className={`w-3.5 h-3.5 rounded-full ${sMeta.dot} ${statusValue === "in-progress" ? "animate-ping absolute" : ""}`} />
                        <span className={`w-3.5 h-3.5 rounded-full ${sMeta.dot} relative`} />
                      </div>
                      <span className="text-[15px] font-black tracking-wider uppercase">
                        {sMeta.label}
                      </span>
                    </div>
                    <ChevronDown className={`w-5 h-5 transition-transform ${statusDropdownOpen ? "rotate-180" : ""}`} />
                  </button>
                  
                  <AnimatePresence>
                    {statusDropdownOpen && (
                      <motion.div
                        initial={{ opacity: 0, y: -6, scale: 0.97 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: -6, scale: 0.97 }}
                        transition={{ duration: 0.15 }}
                        className="absolute left-0 top-full mt-3 w-72 rounded-3xl bg-white shadow-2xl shadow-slate-900/10 border border-slate-200 overflow-hidden z-50"
                      >
                        <div className="p-3 space-y-1">
                          {STATUS_OPTIONS.map((opt) => {
                            const active = opt.value === statusValue;
                            const m = statusMeta(opt.value);
                            return (
                              <button
                                key={opt.value}
                                onClick={() => handleStatusChange(opt.value)}
                                className={`w-full flex items-center gap-4 px-5 py-4 rounded-2xl text-left transition ${
                                  active
                                    ? "bg-slate-100"
                                    : "hover:bg-slate-50"
                                }`}
                              >
                                <span className={`w-4 h-4 rounded-full ${m.dot}`} />
                                <span className="flex-1 text-base font-black text-slate-800">{opt.label}</span>
                                {active && <Check className="w-5 h-5 text-slate-600" />}
                              </button>
                            );
                          })}
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              </div>

              {/* Jobb oldal: Műveletek */}
              <div className="flex-grow flex flex-col sm:flex-row items-center gap-3">
                <button
                  onClick={handleRefresh}
                  disabled={refreshing}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-2.5 px-6 py-4 rounded-2xl bg-white border-2 border-slate-200 text-slate-700 text-sm font-black tracking-wider uppercase hover:bg-slate-50 hover:border-slate-300 transition-all disabled:opacity-60"
                >
                  <RefreshCw className={`w-5 h-5 shrink-0 ${refreshing ? "animate-spin" : ""}`} />
                  <span>Frissítés</span>
                </button>

                <button
                  onClick={() => handleFinalize(false)}
                  disabled={finalizing}
                  className="w-full sm:w-auto flex-1 inline-flex items-center justify-center gap-2.5 px-6 py-4 rounded-2xl bg-slate-800 text-white text-sm font-black tracking-wider uppercase shadow-lg hover:bg-slate-900 hover:-translate-y-0.5 transition-all disabled:opacity-60"
                >
                  {finalizing ? <Loader2 className="w-5 h-5 shrink-0 animate-spin" /> : <CheckCircle2 className="w-5 h-5 shrink-0" />}
                  <span>Véglegesítés</span>
                </button>

                <button
                  onClick={() => handleFinalize(true)}
                  disabled={finalizingWithDriver}
                  className="w-full sm:w-auto flex-1 inline-flex items-center justify-center gap-2.5 px-6 py-4 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-600 text-white text-sm font-black tracking-wider uppercase shadow-lg shadow-emerald-500/30 hover:from-emerald-600 hover:to-teal-700 hover:-translate-y-0.5 transition-all disabled:opacity-60"
                >
                  {finalizingWithDriver ? <Loader2 className="w-5 h-5 shrink-0 animate-spin" /> : <Send className="w-5 h-5 shrink-0" />}
                  <span className="whitespace-nowrap">Kiküldés Sofőrnek</span>
                </button>
              </div>
            </div>
          </div>

          {/* Csak admin fióknak (tesztelés): a diszpécserek ezt nem látják, és a szerver is elutasítaná. */}
          {isAdmin && (
            <div className="mt-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border-2 border-dashed border-rose-200 bg-rose-50/60 px-5 py-3">
              <div className="flex items-center gap-2.5 text-[12px] font-bold text-rose-700">
                <ShieldCheck className="w-4 h-4 shrink-0" />
                <span>
                  <span className="font-black tracking-widest uppercase">Admin</span> · Csak az adminisztrációs fiók látja. Tesztútak végleges törléséhez.
                </span>
              </div>
              <button
                onClick={() => setShowAdminDelete(true)}
                className="shrink-0 inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-white border-2 border-rose-300 text-rose-700 text-xs font-black tracking-wider uppercase hover:bg-rose-600 hover:border-rose-600 hover:text-white transition-all"
              >
                <Trash2 className="w-4 h-4" />
                Adminisztrációs fiókkal törlöm az utat
              </button>
            </div>
          )}
        </motion.header>

        {booking.portal === "weboldal" && (
          <WebQuotePanel booking={booking} onChanged={handleRefresh} notify={pushToast} />
        )}

        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, delay: 0.08 }}
          className="mt-8 mb-6"
        >
          <div className="flex flex-col sm:flex-row sm:items-start gap-5">
            <div className={`shrink-0 w-20 h-20 rounded-3xl bg-gradient-to-br ${categoryGradient(booking.category, partnerMeta)} shadow-xl flex items-center justify-center ring-4 ring-white`}>
              <CalendarDays className="w-9 h-9 text-white" strokeWidth={2} />
            </div>
            <div className="flex-1 min-w-0">
              <div className="text-[15px] font-bold text-slate-600 mb-1">
                {formatHuDate(booking.pickupDate)}
              </div>
              <div className="flex items-baseline gap-4 flex-wrap">
                <div className={`font-black ${partnerTone ? partnerTone.text : "text-blue-600"} text-5xl sm:text-6xl tracking-tight font-mono leading-none`}>
                  {booking.pickupTime}
                </div>
                <div className="flex flex-wrap items-center gap-2.5 pt-2">
                  <span className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-2xl ${partnerTone ? `${partnerTone.soft} ${partnerTone.text} border ${partnerTone.border}` : "bg-gradient-to-r from-blue-500/15 to-indigo-500/15 text-blue-700 ring-1 ring-blue-500/20 border border-blue-200/70"} text-[11px] font-black tracking-wider uppercase`}>
                    #{booking.bookingCode}
                    {partnerMeta && <span className="ml-1 text-[9px] opacity-80 tracking-[0.18em]">{partnerMeta.short}</span>}
                  </span>
                  <span className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-2xl bg-gradient-to-r ${categoryGradient(booking.category, partnerMeta)} text-white text-[11px] font-black tracking-wider uppercase shadow-md`}>
                    {categoryLabel(booking.category, partnerMeta)}
                  </span>
                  <motion.span
                    key={booking.driverAcknowledged ? "driver-acknowledged" : booking.driverNotified ? "driver-notified" : "driver-pending"}
                    initial={booking.driverAcknowledged ? { scale: 0.82, opacity: 0.5 } : false}
                    animate={booking.driverAcknowledged ? { scale: [0.82, 1.08, 1], opacity: 1 } : { opacity: 1 }}
                    transition={{ duration: 0.55, ease: "easeOut" }}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-2xl border text-[11px] font-black tracking-wider uppercase ${
                      booking.driverAcknowledged
                        ? "bg-emerald-50 text-emerald-700 border-emerald-200 shadow-lg shadow-emerald-200/70"
                        : booking.driverNotified
                        ? "bg-blue-50 text-blue-700 border-blue-200"
                        : "bg-slate-50 text-slate-400 border-slate-200"
                    }`}
                  >
                    {booking.driverAcknowledged ? (
                      <><ShieldCheck className="w-3.5 h-3.5" /> Sofőr látta</>
                    ) : booking.driverNotified ? (
                      <><Clock className="w-3.5 h-3.5 animate-pulse" /> Sofőr értesítve</>
                    ) : (
                      <><EyeOff className="w-3.5 h-3.5" /> Sofőr még nem látta</>
                    )}
                  </motion.span>
                  <div className="relative group">
                    <span className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-2xl border text-[11px] font-black tracking-wider uppercase cursor-default ${
                      Array.isArray(booking.viewedBy) && booking.viewedBy.length > 0
                        ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                        : "bg-slate-50 text-slate-400 border-slate-200"
                    }`}>
                      {Array.isArray(booking.viewedBy) && booking.viewedBy.length > 0 ? (
                        <>
                          <Eye className="w-3.5 h-3.5" />
                          {booking.viewedBy.length === 1
                            ? `Diszpécser látta: ${booking.viewedBy[0].name || booking.viewedBy[0].email}`
                            : `${booking.viewedBy.length} diszpécser látta`}
                        </>
                      ) : (
                        <><EyeOff className="w-3.5 h-3.5" /> Diszpécser még nem látta</>
                      )}
                    </span>
                    {Array.isArray(booking.viewedBy) && booking.viewedBy.length > 0 && (
                      <div className="pointer-events-none absolute left-0 top-full mt-2 w-64 rounded-2xl bg-slate-900 text-white shadow-2xl p-3 opacity-0 translate-y-1 group-hover:opacity-100 group-hover:translate-y-0 transition-all z-30">
                        <div className="text-[10px] font-black tracking-[0.16em] uppercase text-slate-400 mb-2">Megtekintették</div>
                        <div className="space-y-1.5 max-h-40 overflow-y-auto">
                          {[...booking.viewedBy]
                            .sort((a, b) => b.viewedAt - a.viewedAt)
                            .map((v) => (
                              <div key={v.email} className="flex items-center justify-between gap-3 text-[12px]">
                                <span className="font-bold truncate">{v.name || v.email}</span>
                                <span className="text-slate-400 shrink-0">{relativeTime(v.viewedAt, now)}</span>
                              </div>
                            ))}
                        </div>
                      </div>
                    )}
                  </div>
                  {(() => {
                    const p = passengerNotice(booking);
                    const tone =
                      p.state === "notified"
                        ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                        : p.state === "failed"
                        ? "bg-red-50 text-red-700 border-red-300"
                        : p.state === "no-email"
                        ? "bg-amber-50 text-amber-700 border-amber-200"
                        : "bg-slate-50 text-slate-400 border-slate-200";
                    return (
                      <div className="relative group">
                        <motion.span
                          key={`passenger-${p.state}-${p.at ?? 0}`}
                          initial={p.state === "notified" ? { scale: 0.82, opacity: 0.5 } : false}
                          animate={p.state === "notified" ? { scale: [0.82, 1.08, 1], opacity: 1 } : { opacity: 1 }}
                          transition={{ duration: 0.55, ease: "easeOut" }}
                          className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-2xl border text-[11px] font-black tracking-wider uppercase cursor-default ${tone}`}
                        >
                          {p.state === "notified" ? (
                            <><MailCheck className="w-3.5 h-3.5" /> Utas értesítve</>
                          ) : p.state === "failed" ? (
                            <><MailX className="w-3.5 h-3.5" /> Utas e-mail sikertelen</>
                          ) : p.state === "no-email" ? (
                            <><MailX className="w-3.5 h-3.5" /> Nincs utas e-mail</>
                          ) : (
                            <><Mail className="w-3.5 h-3.5" /> Utas még nem értesítve</>
                          )}
                        </motion.span>
                        <div className="pointer-events-none absolute left-0 top-full mt-2 w-72 rounded-2xl bg-slate-900 text-white shadow-2xl p-3 opacity-0 translate-y-1 group-hover:opacity-100 group-hover:translate-y-0 transition-all z-30">
                          <div className="text-[10px] font-black tracking-[0.16em] uppercase text-slate-400 mb-2">Utas értesítése</div>
                          <div className="space-y-1.5 text-[12px]">
                            {p.state === "notified" || p.state === "failed" ? (
                              <>
                                {p.state === "failed" && (
                                  <div className="font-bold text-red-300">
                                    {p.previouslyNotified
                                      ? "Az utolsó kiküldés nem sikerült — az utas egy korábbi visszaigazolást kapott meg."
                                      : "A visszaigazoló e-mail kiküldése nem sikerült. Nyomj újra a Véglegesítésre."}
                                  </div>
                                )}
                                {p.at && (
                                  <div className="flex justify-between gap-3">
                                    <span className="text-slate-400">Mikor</span>
                                    <span className="font-bold text-right">
                                      {new Date(p.at).toLocaleString("hu-HU", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}
                                      <span className="text-slate-400 font-normal"> · {relativeTime(p.at, now)}</span>
                                    </span>
                                  </div>
                                )}
                                {p.by && (
                                  <div className="flex justify-between gap-3">
                                    <span className="text-slate-400">Ki küldte</span>
                                    <span className="font-bold truncate">{p.by}</span>
                                  </div>
                                )}
                                {p.to && (
                                  <div className="flex justify-between gap-3">
                                    <span className="text-slate-400">Címzett</span>
                                    <span className="font-bold truncate">{p.to}</span>
                                  </div>
                                )}
                              </>
                            ) : p.state === "no-email" ? (
                              <div>Az utasnak nincs e-mail címe, ezért a Véglegesítés nem tud neki visszaigazolást küldeni. Értesítsd telefonon.</div>
                            ) : (
                              <div>Az utas még nem kapott visszaigazolást. A <strong>Véglegesítés</strong> gomb küldi ki neki az e-mailt.</div>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })()}
                </div>
              </div>
              <div className="mt-5 flex flex-col sm:flex-row sm:items-center gap-3 rounded-2xl border-2 border-blue-200 bg-blue-50/70 px-5 py-3.5 shadow-sm">
                <div className="flex items-center gap-3 min-w-0">
                  <Clock className="w-6 h-6 shrink-0 text-blue-600" />
                  <span className="text-[11px] font-black tracking-[0.2em] uppercase text-blue-700 whitespace-nowrap">
                    Felvételi idő
                  </span>
                </div>
                {/* Kézzel beírható (pl. 0930, 9:30, 21) — a teljes ÓÓ:PP időpont automatikusan mentődik. */}
                <input
                  type="text"
                  inputMode="numeric"
                  autoComplete="off"
                  maxLength={5}
                  placeholder="ÓÓ:PP"
                  value={pickupTimeDraft}
                  onChange={(e) => {
                    const raw = e.target.value.replace(/[^0-9:.,]/g, "");
                    // Négy számjegy elválasztó nélkül ("0930") → azonnal "09:30".
                    setPickupTimeDraft(/^\d{4}$/.test(raw) ? `${raw.slice(0, 2)}:${raw.slice(2)}` : raw);
                  }}
                  onBlur={() => {
                    if (pickupTimeDraft.trim() === (booking.pickupTime || "")) return;
                    const normalized = normalizeTimeInput(pickupTimeDraft);
                    if (normalized) {
                      setPickupTimeDraft(normalized);
                    } else {
                      pushToast("error", "Érvénytelen időpont", "Írd be így: 09:30 (vagy 0930, 9:30).");
                      setPickupTimeDraft(booking.pickupTime || "");
                    }
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      e.currentTarget.blur();
                    } else if (e.key === "Escape") {
                      setPickupTimeDraft(booking.pickupTime || "");
                    }
                  }}
                  required
                  aria-label="Diszpécseri felvételi időpont"
                  className="w-full sm:w-32 rounded-xl border border-blue-300 bg-white px-4 py-2 text-center text-xl font-black tabular-nums text-blue-800 placeholder:text-blue-300 focus:border-blue-500 focus:outline-none focus:ring-4 focus:ring-blue-100"
                />
                <div className="sm:ml-auto flex items-center gap-2">
                  {pickupTimeSaving ? (
                    <span className="flex items-center gap-1.5 text-[10px] font-black tracking-[0.16em] uppercase text-blue-600">
                      <Loader2 className="w-3.5 h-3.5 animate-spin" /> Mentés...
                    </span>
                  ) : pickupTimeAutosaved ? (
                    <span className="flex items-center gap-1.5 text-[10px] font-black tracking-[0.16em] uppercase text-emerald-600">
                      <CheckCircle2 className="w-3.5 h-3.5" /> Automatikusan mentve
                    </span>
                  ) : pickupTimeDraft.trim() && pickupTimeDraft !== (booking.pickupTime || "") ? (
                    <button
                      type="button"
                      onClick={() => void handleSavePickupTime()}
                      className="rounded-xl bg-blue-600 px-4 py-2.5 text-[10px] font-black tracking-[0.16em] uppercase text-white transition hover:bg-blue-700"
                    >
                      Mentés most
                    </button>
                  ) : (
                    <span className="text-[10px] font-black tracking-[0.16em] uppercase text-blue-400">
                      Automatikusan mentődik
                    </span>
                  )}
                </div>
              </div>
              <div className="mt-3 flex flex-col sm:flex-row sm:items-center gap-3 rounded-2xl border-2 border-slate-200 bg-slate-50/70 px-5 py-3.5 shadow-sm">
                <div className="flex items-center gap-3 min-w-0">
                  <CalendarDays className="w-6 h-6 shrink-0 text-slate-600" />
                  <span className="text-[11px] font-black tracking-[0.2em] uppercase text-slate-600 whitespace-nowrap">
                    Felvételi dátum
                  </span>
                </div>
                <input
                  type="date"
                  value={pickupDateDraft}
                  onChange={(e) => setPickupDateDraft(e.target.value)}
                  required
                  aria-label="Diszpécseri felvételi dátum"
                  className="w-full sm:w-auto rounded-xl border border-slate-300 bg-white px-4 py-2 text-base font-black text-slate-800 focus:border-blue-500 focus:outline-none focus:ring-4 focus:ring-blue-100"
                />
                <div className="sm:ml-auto flex items-center gap-2">
                  {pickupDateSaving ? (
                    <span className="flex items-center gap-1.5 text-[10px] font-black tracking-[0.16em] uppercase text-slate-600">
                      <Loader2 className="w-3.5 h-3.5 animate-spin" /> Mentés...
                    </span>
                  ) : pickupDateAutosaved ? (
                    <span className="flex items-center gap-1.5 text-[10px] font-black tracking-[0.16em] uppercase text-emerald-600">
                      <CheckCircle2 className="w-3.5 h-3.5" /> Automatikusan mentve
                    </span>
                  ) : pickupDateDraft.trim() && pickupDateDraft !== (booking.pickupDate || "") ? (
                    <button
                      type="button"
                      onClick={() => void handleSavePickupDate(pickupDateDraft)}
                      className="rounded-xl bg-slate-800 px-4 py-2.5 text-[10px] font-black tracking-[0.16em] uppercase text-white transition hover:bg-slate-900"
                    >
                      Mentés most
                    </button>
                  ) : (
                    <span className="text-[10px] font-black tracking-[0.16em] uppercase text-slate-400">
                      Automatikusan mentődik
                    </span>
                  )}
                </div>
              </div>
            </div>
          </div>
        </motion.div>

        <motion.section
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, delay: 0.1 }}
          className="rounded-3xl bg-white shadow-2xl shadow-slate-900/[0.05] border border-slate-200/80 overflow-hidden mb-7"
        >
          <div className="grid grid-cols-1 lg:grid-cols-4 gap-0">
            <div className="p-7 lg:border-r border-slate-200">
              <div className="flex items-center gap-2 mb-4">
                <span className="inline-flex items-center justify-center w-8 h-8 rounded-xl bg-gradient-to-br from-sky-500/15 to-blue-500/15 border border-sky-200/60 text-sky-600">
                  <MapPin className="w-4 h-4" />
                </span>
                <span className="text-[10px] font-black tracking-[0.18em] uppercase text-slate-500">
                  Indulás · Cél
                </span>
              </div>
              <RouteLabelEditor
                booking={booking}
                onSaved={(b) => {
                  setBooking(b);
                  pushToast("success", "Útvonal mentve", b.routeLabel || "Automatikus");
                }}
                onError={(msg) => pushToast("error", "Útvonal mentése sikertelen", msg)}
              />
              <div className="relative space-y-6">
                <div>
                  <div className="text-[10px] font-black tracking-wider uppercase text-emerald-600 mb-1">
                    Honnan
                  </div>
                  {editingFrom ? (
                    <div className="space-y-2">
                      <textarea
                        value={fromDraft}
                        onChange={(e) => setFromDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" && !e.shiftKey) {
                            e.preventDefault();
                            void handleSavePickupAddress();
                          } else if (e.key === "Escape") {
                            setFromDraft(booking.fromAddress || "");
                            setEditingFrom(false);
                          }
                        }}
                        rows={2}
                        autoFocus
                        aria-label="Felvételi cím"
                        className="w-full rounded-xl border border-emerald-300 bg-white px-3 py-2 text-[14px] font-bold text-slate-900 focus:border-emerald-500 focus:outline-none focus:ring-4 focus:ring-emerald-100 resize-none"
                      />
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => void handleSavePickupAddress()}
                          disabled={fromSaving}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-slate-800 px-3.5 py-2 text-[10px] font-black tracking-[0.14em] uppercase text-white transition hover:bg-slate-900 disabled:opacity-60"
                        >
                          {fromSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                          Mentés
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setFromDraft(booking.fromAddress || "");
                            setEditingFrom(false);
                          }}
                          disabled={fromSaving}
                          className="rounded-xl border border-slate-200 px-3.5 py-2 text-[10px] font-black tracking-[0.14em] uppercase text-slate-500 transition hover:bg-slate-50"
                        >
                          Mégse
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="group flex items-start gap-2">
                      <div className="font-bold text-slate-900 text-[14px] leading-snug">
                        {booking.fromAddress}
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setFromDraft(booking.fromAddress || "");
                          setEditingFrom(true);
                        }}
                        title="Felvételi cím módosítása"
                        aria-label="Felvételi cím módosítása"
                        className="shrink-0 inline-flex items-center justify-center w-7 h-7 rounded-lg border border-slate-200 bg-white text-slate-400 hover:text-emerald-600 hover:border-emerald-300 transition"
                      >
                        <PencilLine className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                  {booking.fromType === "airport" && renderFlightNumber()}
                </div>
                <div>
                  <div className="text-[10px] font-black tracking-wider uppercase text-rose-600 mb-1">
                    Hova
                  </div>
                  {editingDest ? (
                    <div className="space-y-2">
                      <textarea
                        value={destDraft}
                        onChange={(e) => setDestDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" && !e.shiftKey) {
                            e.preventDefault();
                            void handleSaveDestination();
                          } else if (e.key === "Escape") {
                            setDestDraft(booking.toAddress || "");
                            setEditingDest(false);
                          }
                        }}
                        rows={2}
                        autoFocus
                        aria-label="Úti cél"
                        className="w-full rounded-xl border border-rose-300 bg-white px-3 py-2 text-[14px] font-bold text-slate-900 focus:border-rose-500 focus:outline-none focus:ring-4 focus:ring-rose-100 resize-none"
                      />
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => void handleSaveDestination()}
                          disabled={destSaving}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-slate-800 px-3.5 py-2 text-[10px] font-black tracking-[0.14em] uppercase text-white transition hover:bg-slate-900 disabled:opacity-60"
                        >
                          {destSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                          Mentés
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setDestDraft(booking.toAddress || "");
                            setEditingDest(false);
                          }}
                          disabled={destSaving}
                          className="rounded-xl border border-slate-200 px-3.5 py-2 text-[10px] font-black tracking-[0.14em] uppercase text-slate-500 transition hover:bg-slate-50"
                        >
                          Mégse
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="group flex items-start gap-2">
                      <div className="font-bold text-slate-900 text-[14px] leading-snug">{booking.toAddress}</div>
                      <button
                        type="button"
                        onClick={() => {
                          setDestDraft(booking.toAddress || "");
                          setEditingDest(true);
                        }}
                        title="Úti cél módosítása"
                        aria-label="Úti cél módosítása"
                        className="shrink-0 inline-flex items-center justify-center w-7 h-7 rounded-lg border border-slate-200 bg-white text-slate-400 hover:text-rose-600 hover:border-rose-300 transition"
                      >
                        <PencilLine className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                  {booking.fromType !== "airport" && (booking.toType === "airport" || !!booking.flightNumber) && renderFlightNumber()}
                </div>
                <AddressRequestPanel booking={booking} onUpdated={setBooking} onToast={pushToast} />
              </div>
            </div>

            <div className="p-7 lg:border-r border-slate-200 bg-gradient-to-br from-slate-50/50 to-transparent">
              <div className="flex items-center gap-2 mb-4">
                <span className="inline-flex items-center justify-center w-8 h-8 rounded-xl bg-gradient-to-br from-violet-500/15 to-fuchsia-500/15 border border-violet-200/60 text-violet-600">
                  <BadgeCheck className="w-4 h-4" />
                </span>
                <span className="text-[10px] font-black tracking-[0.18em] uppercase text-slate-500">
                  Típus
                </span>
              </div>
              <div className="space-y-3">
                <div>
                  <div className="text-[10px] font-black tracking-wider uppercase text-slate-400 mb-1.5">
                    Transfer
                  </div>
                  <div className="font-bold text-slate-900 text-[14px] flex flex-wrap items-center gap-1.5">
                    {partnerMeta && (
                      <span className="inline-flex items-center gap-1.5">
                        <BadgeCheck className={`w-4 h-4 ${partnerTone ? partnerTone.text : "text-blue-600"}`} />
                        {partnerBadgeLabel(partnerMeta)}
                      </span>
                    )}
                    {partnerMeta && <span className="text-slate-300">·</span>}
                    {booking.transferType === "executive" ? (
                      <span className="inline-flex items-center gap-1.5">
                        <BadgeCheck className="w-4 h-4 text-amber-500" />
                        Executive
                      </span>
                    ) : (
                      "Standard"
                    )}
                  </div>
                </div>
                <div className="relative">
                  <div className="text-[10px] font-black tracking-wider uppercase text-slate-400 mb-1.5">
                    Fizetés
                  </div>
                  <button
                    ref={paymentTriggerRef}
                    type="button"
                    onClick={() => setPaymentDropdownOpen((v) => !v)}
                    disabled={paymentSaving}
                    className={`inline-flex items-center gap-2 pl-1.5 pr-2.5 py-1.5 rounded-xl bg-white border border-slate-200 text-[12px] font-bold text-slate-700 hover:border-slate-300 hover:shadow-sm transition disabled:opacity-60 ${paymentDropdownOpen ? "border-blue-300 shadow-sm ring-4 ring-blue-50" : ""}`}
                  >
                    <span className={`inline-flex items-center justify-center w-6 h-6 rounded-lg ${paymentMeta(booking.paymentMethod).iconBg} ${paymentMeta(booking.paymentMethod).iconText}`}>
                      {(() => {
                        const PayIcon = paymentMeta(booking.paymentMethod).icon;
                        return <PayIcon className="w-3.5 h-3.5" />;
                      })()}
                    </span>
                    <span className="font-black">{paymentSaving ? "Mentés…" : paymentLabel(booking.paymentMethod)}</span>
                    <ChevronDown className={`w-3.5 h-3.5 text-slate-400 transition-transform ${paymentDropdownOpen ? "rotate-180" : ""}`} />
                  </button>
                  {typeof document !== "undefined" &&
                    createPortal(
                      <AnimatePresence>
                        {paymentDropdownOpen && paymentMenuPos && (
                          <motion.div
                            ref={paymentMenuRef}
                            initial={{ opacity: 0, y: -6, scale: 0.97 }}
                            animate={{ opacity: 1, y: 0, scale: 1 }}
                            exit={{ opacity: 0, y: -6, scale: 0.97 }}
                            transition={{ duration: 0.15 }}
                            style={{ position: "fixed", top: paymentMenuPos.top, left: paymentMenuPos.left, width: paymentMenuPos.width }}
                            className="rounded-2xl bg-white shadow-2xl shadow-slate-900/10 border border-slate-200 overflow-hidden z-50"
                          >
                            <div className="p-2 space-y-0.5">
                              {PAYMENT_OPTIONS.map((opt) => {
                                const active = opt.value === booking.paymentMethod;
                                const OptIcon = opt.icon;
                                return (
                                  <button
                                    key={opt.value}
                                    type="button"
                                    onClick={() => handleSavePaymentMethod(opt.value)}
                                    className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-left transition ${active ? "bg-slate-100" : "hover:bg-slate-50"}`}
                                  >
                                    <span className={`inline-flex items-center justify-center w-9 h-9 rounded-xl shrink-0 ${opt.iconBg} ${opt.iconText}`}>
                                      <OptIcon className="w-4 h-4" />
                                    </span>
                                    <span className="flex-1 min-w-0">
                                      <span className="block text-[13px] font-black text-slate-800">{opt.label}</span>
                                      <span className="block text-[10.5px] font-semibold text-slate-400 truncate">{opt.description}</span>
                                    </span>
                                    {active && <Check className="w-4 h-4 text-blue-600 shrink-0" />}
                                  </button>
                                );
                              })}
                            </div>
                          </motion.div>
                        )}
                      </AnimatePresence>,
                      document.body
                    )}
                </div>
              </div>
            </div>

            <div className="p-7 lg:border-r border-slate-200">
              <div className="flex items-center gap-2 mb-4">
                <span className="inline-flex items-center justify-center w-8 h-8 rounded-xl bg-gradient-to-br from-amber-500/15 to-orange-500/15 border border-amber-200/60 text-amber-600">
                  <Users2 className="w-4 h-4" />
                </span>
                <span className="text-[10px] font-black tracking-[0.18em] uppercase text-slate-500">
                  Utasok · Csomagok
                </span>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="rounded-2xl bg-gradient-to-br from-slate-50 to-white border border-slate-200 p-3.5 text-center">
                  <div className="w-10 h-10 rounded-xl bg-white border border-slate-200 flex items-center justify-center mx-auto mb-2">
                    <Users2 className="w-5 h-5 text-slate-600" />
                  </div>
                  <div className="text-[10px] font-black tracking-wider uppercase text-slate-400">
                    Utasok
                  </div>
                  {editingTravelers ? (
                    <div className="mt-1 flex items-center justify-center gap-1.5">
                      <input
                        type="number"
                        min={1}
                        max={99}
                        step={1}
                        inputMode="numeric"
                        value={travelersDraft}
                        onChange={(e) => setTravelersDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            void handleSaveTravelers();
                          } else if (e.key === "Escape") {
                            setTravelersDraft(String(booking.travelers ?? 1));
                            setEditingTravelers(false);
                          }
                        }}
                        autoFocus
                        aria-label="Utasok száma"
                        className="w-16 rounded-xl border border-slate-300 bg-white px-2 py-1.5 text-center text-xl font-black text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-4 focus:ring-blue-100"
                      />
                      <button
                        type="button"
                        onClick={() => void handleSaveTravelers()}
                        disabled={travelersSaving}
                        title="Mentés"
                        aria-label="Utasszám mentése"
                        className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-slate-800 text-white hover:bg-slate-900 disabled:opacity-60"
                      >
                        {travelersSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setTravelersDraft(String(booking.travelers ?? 1));
                          setEditingTravelers(false);
                        }}
                        disabled={travelersSaving}
                        title="Mégse"
                        aria-label="Mégse"
                        className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-slate-200 text-slate-400 hover:bg-slate-50"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ) : (
                    <div className="mt-0.5 flex items-center justify-center gap-2">
                      <div className="font-black text-slate-900 text-2xl tabular-nums">
                        {booking.travelers}
                        <span className="text-sm font-bold text-slate-400 ml-0.5">fő</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setTravelersDraft(String(booking.travelers ?? 1));
                          setEditingTravelers(true);
                        }}
                        title="Utasok számának módosítása"
                        aria-label="Utasok számának módosítása"
                        className="inline-flex items-center justify-center w-7 h-7 rounded-lg border border-slate-200 bg-white text-slate-400 hover:text-blue-600 hover:border-blue-300 transition"
                      >
                        <PencilLine className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
                <div className="rounded-2xl bg-gradient-to-br from-slate-50 to-white border border-slate-200 p-3.5 text-center">
                  <div className="w-10 h-10 rounded-xl bg-white border border-slate-200 flex items-center justify-center mx-auto mb-2">
                    <Luggage className="w-5 h-5 text-slate-600" />
                  </div>
                  <div className="text-[10px] font-black tracking-wider uppercase text-slate-400">
                    Csomagok
                  </div>
                  {editingLuggage ? (
                    <div className="mt-1 flex items-center justify-center gap-1.5">
                      <input
                        type="number"
                        min={0}
                        max={99}
                        step={1}
                        inputMode="numeric"
                        value={luggageDraft}
                        onChange={(e) => setLuggageDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            void handleSaveLuggage();
                          } else if (e.key === "Escape") {
                            setLuggageDraft(String(booking.luggage ?? 0));
                            setEditingLuggage(false);
                          }
                        }}
                        autoFocus
                        aria-label="Csomagok száma"
                        className="w-16 rounded-xl border border-slate-300 bg-white px-2 py-1.5 text-center text-xl font-black text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-4 focus:ring-blue-100"
                      />
                      <button
                        type="button"
                        onClick={() => void handleSaveLuggage()}
                        disabled={luggageSaving}
                        title="Mentés"
                        aria-label="Csomagszám mentése"
                        className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-slate-800 text-white hover:bg-slate-900 disabled:opacity-60"
                      >
                        {luggageSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setLuggageDraft(String(booking.luggage ?? 0));
                          setEditingLuggage(false);
                        }}
                        disabled={luggageSaving}
                        title="Mégse"
                        aria-label="Mégse"
                        className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-slate-200 text-slate-400 hover:bg-slate-50"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ) : (
                    <div className="mt-0.5 flex items-center justify-center gap-2">
                      <div className="font-black text-slate-900 text-2xl tabular-nums">
                        {booking.luggage}
                        <span className="text-sm font-bold text-slate-400 ml-0.5">db</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setLuggageDraft(String(booking.luggage ?? 0));
                          setEditingLuggage(true);
                        }}
                        title="Csomagok számának módosítása"
                        aria-label="Csomagok számának módosítása"
                        className="inline-flex items-center justify-center w-7 h-7 rounded-lg border border-slate-200 bg-white text-slate-400 hover:text-blue-600 hover:border-blue-300 transition"
                      >
                        <PencilLine className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div className="p-7 bg-gradient-to-br from-emerald-50/40 via-teal-50/20 to-transparent">
              <div className="flex items-center gap-2 mb-4">
                <span className="inline-flex items-center justify-center w-8 h-8 rounded-xl bg-gradient-to-br from-emerald-500/15 to-teal-500/15 border border-emerald-200/60 text-emerald-600">
                  <CreditCard className="w-4 h-4" />
                </span>
                <span className="text-[10px] font-black tracking-[0.18em] uppercase text-slate-500">
                  Ár · Hozzárendelés
                </span>
              </div>
              <div className="space-y-3.5">
                <div>
                  <div className="text-[10px] font-black tracking-wider uppercase text-slate-400 mb-1">
                    Összeg
                  </div>
                  {hasPrice ? (
                    <div className="font-black text-slate-900 text-2xl tabular-nums tracking-tight">
                      {formatPrice(booking.price, booking.priceCurrency)}
                    </div>
                  ) : (
                    <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-amber-50 border border-amber-200 text-[11px] font-bold text-amber-700">
                      Nincs ár megadva
                    </div>
                  )}
                </div>
                <div>
                  <div className="text-[10px] font-black tracking-wider uppercase text-slate-400 mb-1">
                    Hozzárendelés
                  </div>
                  {isAssigned ? (
                    <div className="rounded-2xl border-2 border-emerald-200 bg-gradient-to-br from-emerald-50 via-white to-teal-50 p-4 shadow-sm">
                      <div className="flex items-center gap-2 mb-3">
                        <ShieldCheck className="w-5 h-5 text-emerald-600" />
                        <span className="text-[11px] font-black tracking-wider uppercase text-emerald-700">
                          Hozzárendelve
                        </span>
                      </div>
                      <div className="flex items-start gap-3 mb-3">
                        <UserCircle2 className="w-7 h-7 shrink-0 text-blue-600" />
                        <div className="min-w-0">
                          <div className="text-[10px] font-black tracking-wider uppercase text-slate-400 mb-0.5">Sofőr</div>
                          <div className="text-lg font-black text-slate-900 leading-tight break-words">
                            {booking.assignedDriverName}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-start gap-3">
                        <CarFront className="w-7 h-7 shrink-0 text-emerald-600" />
                        <div className="min-w-0">
                          <div className="text-[10px] font-black tracking-wider uppercase text-slate-400 mb-0.5">Autó</div>
                          <div className="text-base font-black text-slate-800 leading-tight break-words">
                            {booking.assignedVehicleName}
                          </div>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50/80 p-3">
                      <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-500">
                        <Clock className="w-3.5 h-3.5" />
                        Várakozik a hozzárendelésre
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </motion.section>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 space-y-6">
            <motion.section
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45, delay: 0.15 }}
              className="rounded-3xl bg-white shadow-2xl shadow-slate-900/[0.05] border border-slate-200/80 overflow-hidden"
            >
              <div className="px-7 py-5 border-b border-slate-200/80">
                <div className="flex items-center gap-3.5">
                  <div className={`w-11 h-11 shrink-0 rounded-2xl ${partnerMeta ? `bg-gradient-to-br ${partnerMeta.gradient}` : "bg-gradient-to-br from-slate-700 to-slate-900"} text-white shadow-sm flex items-center justify-center`}>
                    <Building2 className="w-5 h-5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-[10px] font-black tracking-[0.24em] uppercase text-slate-400 mb-0.5">
                      Utas adatai
                    </div>
                    <h2 className="font-sans font-black text-[22px] tracking-tight text-slate-900 leading-none">
                      {booking.travelerName}
                    </h2>
                  </div>
                  {!editingTravelerInfo && (
                    <button
                      type="button"
                      onClick={startEditingTravelerInfo}
                      title="Utasok nevének és elérhetőségeinek módosítása"
                      className="shrink-0 inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-[10px] font-black tracking-[0.16em] uppercase text-slate-600 transition hover:border-slate-300 hover:bg-slate-100"
                    >
                      <PencilLine className="w-3.5 h-3.5" />
                      Utasok szerkesztése
                    </button>
                  )}
                </div>
              </div>

              <div className="p-7 space-y-6">
                {editingTravelerInfo ? (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void handleSaveTravelerInfo();
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Escape" && !travelerInfoSaving) setEditingTravelerInfo(false);
                    }}
                    className="rounded-2xl border border-blue-200 bg-blue-50/30 p-5 space-y-4"
                  >
                    <div className="text-[12px] font-semibold text-slate-500 leading-snug">
                      Ha egy utast ki kell venni, töröld a nevét és az elérhetőségeit. Ha a fő utas esik ki, a másik
                      utas adatait írd át a fő utas mezőibe. Az utasok számát fent, külön tudod módosítani.
                    </div>
                    <label className="block">
                      <span className="block text-[9.5px] font-black tracking-[0.18em] uppercase text-slate-500 mb-1">
                        Utas neve (több utas esetén mindegyiké)
                      </span>
                      <input
                        type="text"
                        value={travelerInfoDraft.travelerName}
                        onChange={(e) => setTravelerInfoDraft((d) => ({ ...d, travelerName: e.target.value }))}
                        autoFocus
                        maxLength={200}
                        className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-[14px] font-bold text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-4 focus:ring-blue-100"
                      />
                    </label>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <label className="block">
                        <span className="block text-[9.5px] font-black tracking-[0.18em] uppercase text-slate-500 mb-1">
                          Fő utas e-mail
                        </span>
                        <input
                          type="email"
                          value={travelerInfoDraft.travelerEmail}
                          onChange={(e) => setTravelerInfoDraft((d) => ({ ...d, travelerEmail: e.target.value }))}
                          className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-[13px] font-bold text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-4 focus:ring-blue-100"
                        />
                      </label>
                      <label className="block">
                        <span className="block text-[9.5px] font-black tracking-[0.18em] uppercase text-slate-500 mb-1">
                          Fő utas telefonszáma
                        </span>
                        <input
                          type="tel"
                          value={travelerInfoDraft.travelerPhone}
                          onChange={(e) => setTravelerInfoDraft((d) => ({ ...d, travelerPhone: e.target.value }))}
                          className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-[13px] font-bold text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-4 focus:ring-blue-100"
                        />
                      </label>
                      <label className="block">
                        <span className="block text-[9.5px] font-black tracking-[0.18em] uppercase text-slate-500 mb-1">
                          Második utas e-mail (több: vesszővel)
                        </span>
                        <input
                          type="text"
                          inputMode="email"
                          value={travelerInfoDraft.secondTravelerEmail}
                          onChange={(e) => setTravelerInfoDraft((d) => ({ ...d, secondTravelerEmail: e.target.value }))}
                          placeholder="Üresen hagyható"
                          className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-[13px] font-bold text-slate-900 placeholder:font-semibold placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-4 focus:ring-blue-100"
                        />
                      </label>
                      <label className="block">
                        <span className="block text-[9.5px] font-black tracking-[0.18em] uppercase text-slate-500 mb-1">
                          Második utas telefonszáma (több: vesszővel)
                        </span>
                        <input
                          type="text"
                          inputMode="tel"
                          value={travelerInfoDraft.secondTravelerPhone}
                          onChange={(e) => setTravelerInfoDraft((d) => ({ ...d, secondTravelerPhone: e.target.value }))}
                          placeholder="Üresen hagyható"
                          className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-[13px] font-bold text-slate-900 placeholder:font-semibold placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-4 focus:ring-blue-100"
                        />
                      </label>
                    </div>
                    <div className="flex items-center justify-end gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => setEditingTravelerInfo(false)}
                        disabled={travelerInfoSaving}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2 text-[12px] font-black text-slate-600 hover:bg-slate-50 disabled:opacity-60"
                      >
                        <X className="w-3.5 h-3.5" />
                        Mégse
                      </button>
                      <button
                        type="submit"
                        disabled={travelerInfoSaving}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-slate-800 px-4 py-2 text-[12px] font-black text-white hover:bg-slate-900 disabled:opacity-60"
                      >
                        {travelerInfoSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                        Mentés
                      </button>
                    </div>
                  </form>
                ) : (
                <>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                    <div className="text-[10px] font-black tracking-[0.2em] uppercase text-slate-400 mb-2">
                      Utas neve
                    </div>
                    <div className="font-black text-slate-900 text-[17px] leading-tight mb-3">
                      {booking.travelerName}
                    </div>
                    {booking.companyName && (
                      <div className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border w-fit ${partnerTone ? `${partnerTone.soft} ${partnerTone.text} ${partnerTone.border}` : "bg-slate-50 text-slate-700 border-slate-200"}`}>
                        <Building2 className="w-3.5 h-3.5 shrink-0" />
                        <span className="text-[11.5px] font-black tracking-tight">
                          {booking.companyName}
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
                    <a
                      href={`mailto:${booking.travelerEmail}`}
                      className="flex items-center gap-3 text-[13px] font-bold text-slate-700 hover:text-blue-600 transition group"
                    >
                      <span className="inline-flex items-center justify-center w-9 h-9 rounded-xl bg-slate-50 border border-slate-200 text-blue-600 shrink-0 group-hover:scale-[1.03] transition">
                        <Mail className="w-4 h-4" />
                      </span>
                      <div className="min-w-0">
                        <div className="text-[9.5px] font-black tracking-[0.18em] uppercase text-slate-400 mb-0.5">E-mail</div>
                        <span className="truncate block">{booking.travelerEmail}</span>
                      </div>
                    </a>
                    <div className="h-px bg-gradient-to-r from-slate-200/0 via-slate-200/60 to-slate-200/0" />
                    {editingPhone ? (
                      <div className="flex items-center gap-3">
                        <span className="inline-flex items-center justify-center w-9 h-9 rounded-xl bg-slate-50 border border-slate-200 text-slate-600 shrink-0">
                          <Phone className="w-4 h-4" />
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="text-[9.5px] font-black tracking-[0.18em] uppercase text-slate-400 mb-1">Telefonszám</div>
                          <div className="flex items-center gap-1.5">
                            <input
                              type="tel"
                              value={phoneDraft}
                              onChange={(e) => setPhoneDraft(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === "Enter") {
                                  e.preventDefault();
                                  void handleSavePhone();
                                } else if (e.key === "Escape") {
                                  setPhoneDraft(booking.travelerPhone || "");
                                  setEditingPhone(false);
                                }
                              }}
                              autoFocus
                              aria-label="Telefonszám"
                              className="min-w-0 flex-1 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-[13px] font-bold text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-4 focus:ring-blue-100"
                            />
                            <button
                              type="button"
                              onClick={() => void handleSavePhone()}
                              disabled={phoneSaving}
                              title="Mentés"
                              aria-label="Telefonszám mentése"
                              className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-slate-800 text-white hover:bg-slate-900 disabled:opacity-60 shrink-0"
                            >
                              {phoneSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setPhoneDraft(booking.travelerPhone || "");
                                setEditingPhone(false);
                              }}
                              disabled={phoneSaving}
                              title="Mégse"
                              aria-label="Mégse"
                              className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-slate-200 text-slate-400 hover:bg-slate-50 shrink-0"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-center gap-2">
                        <a
                          href={`tel:${booking.travelerPhone}`}
                          className="min-w-0 flex-1 flex items-center gap-3 text-[13px] font-bold text-slate-700 hover:text-slate-900 transition group"
                        >
                          <span className="inline-flex items-center justify-center w-9 h-9 rounded-xl bg-slate-50 border border-slate-200 text-slate-600 shrink-0 group-hover:scale-[1.03] transition">
                            <Phone className="w-4 h-4" />
                          </span>
                          <div className="min-w-0">
                            <div className="text-[9.5px] font-black tracking-[0.18em] uppercase text-slate-400 mb-0.5">Telefonszám</div>
                            <span className="truncate block">{booking.travelerPhone}</span>
                          </div>
                        </a>
                        <button
                          type="button"
                          onClick={() => {
                            setPhoneDraft(booking.travelerPhone || "");
                            setEditingPhone(true);
                          }}
                          title="Telefonszám módosítása"
                          aria-label="Telefonszám módosítása"
                          className="shrink-0 inline-flex items-center justify-center w-7 h-7 rounded-lg border border-slate-200 bg-white text-slate-400 hover:text-blue-600 hover:border-blue-300 transition"
                        >
                          <PencilLine className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                {(booking.secondTravelerEmail || booking.secondTravelerPhone) && (
                  <div className="rounded-2xl border border-slate-200 bg-gradient-to-br from-slate-50/70 to-white p-5">
                    <div className="flex items-center gap-2 mb-3">
                      <Users2 className="w-4 h-4 text-slate-500" />
                      <span className="text-[10px] font-black tracking-[0.2em] uppercase text-slate-500">
                        Második utas
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-3">
                      {(booking.secondTravelerEmail || "").split(/[\s,;]+/).filter(Boolean).map((email) => (
                        <a
                          key={`m-${email}`}
                          href={`mailto:${email}`}
                          className="inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-white border border-slate-200 text-[12px] font-bold text-slate-700 hover:text-blue-600 hover:border-blue-200 transition shadow-sm"
                        >
                          <Mail className="w-3.5 h-3.5 text-slate-500" />
                          <span className="truncate">{email}</span>
                        </a>
                      ))}
                      {(booking.secondTravelerPhone || "").split(/[,;]+/).map((p) => p.trim()).filter(Boolean).map((phone) => (
                        <a
                          key={`p-${phone}`}
                          href={`tel:${phone.replace(/[^\d+]/g, "")}`}
                          className="inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-white border border-slate-200 text-[12px] font-bold text-slate-700 hover:text-slate-900 hover:border-slate-300 transition shadow-sm"
                        >
                          <Phone className="w-3.5 h-3.5 text-slate-500" />
                          <span className="truncate">{phone}</span>
                        </a>
                      ))}
                    </div>
                  </div>
                )}

                {(booking.additionalPassengers?.length ?? 0) > 0 && (
                  <div className="rounded-2xl border border-slate-200 bg-gradient-to-br from-slate-50/70 to-white p-5">
                    <div className="flex items-center gap-2 mb-3">
                      <Users2 className="w-4 h-4 text-slate-500" />
                      <span className="text-[10px] font-black tracking-[0.2em] uppercase text-slate-500">
                        További utasok ({booking.additionalPassengers!.length})
                      </span>
                    </div>
                    <div className="space-y-3">
                      {booking.additionalPassengers!.map((p, i) => (
                        <div key={`ap-${i}`} className="rounded-xl bg-white border border-slate-200 p-3 shadow-sm">
                          <div className="text-[13px] font-black text-slate-800">
                            {i + 2}. {p.name}
                          </div>
                          <div className="flex flex-wrap items-center gap-2 mt-2">
                            {p.email && (
                              <a
                                href={`mailto:${p.email}`}
                                className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-slate-50 border border-slate-200 text-[12px] font-bold text-slate-700 hover:text-blue-600 hover:border-blue-200 transition"
                              >
                                <Mail className="w-3.5 h-3.5 text-slate-500" />
                                <span className="truncate">{p.email}</span>
                              </a>
                            )}
                            {p.phone && (
                              <a
                                href={`tel:${p.phone.replace(/[^\d+]/g, "")}`}
                                className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-slate-50 border border-slate-200 text-[12px] font-bold text-slate-700 hover:text-slate-900 hover:border-slate-300 transition"
                              >
                                <Phone className="w-3.5 h-3.5 text-slate-500" />
                                <span className="truncate">{p.phone}</span>
                              </a>
                            )}
                          </div>
                          {p.pickupAddress && (
                            <div className="mt-2 inline-flex items-start gap-2 px-3 py-2 rounded-lg bg-amber-50 border border-amber-200 text-[12px] font-bold text-amber-800">
                              <MapPin className="w-3.5 h-3.5 mt-0.5 shrink-0" />
                              <span>Felvételi hely: {p.pickupAddress}</span>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
                </>
                )}

                <div>
                  <div className="flex items-center justify-between gap-3 mb-3">
                    <div className="flex items-center gap-2">
                      <StickyNote className="w-4 h-4 text-slate-400" />
                      <span className="text-[10px] font-black tracking-[0.2em] uppercase text-slate-500">
                        Megjegyzés
                      </span>
                    </div>
                    {!isEditingNote && (
                      <button
                        type="button"
                        onClick={() => {
                          setNoteDraft(booking.comment || "");
                          setPickupTimeDraft(booking.pickupTime || "");
                          setIsEditingNote(true);
                        }}
                        className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-[10px] font-black tracking-[0.16em] uppercase text-slate-600 transition hover:border-slate-300 hover:bg-slate-100"
                      >
                        <Save className="w-3.5 h-3.5" />
                        {booking.comment ? "Szerkesztés" : "Hozzáadás"}
                      </button>
                    )}
                    <div className="flex-1 h-px bg-gradient-to-r from-slate-200 to-transparent" />
                  </div>

                  {isEditingNote ? (
                    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
                      <div>
                        <label className="text-[10px] font-black tracking-[0.2em] uppercase text-slate-400 mb-2 block">
                          Megjegyzés
                        </label>
                        <textarea
                          value={noteDraft}
                          onChange={(e) => setNoteDraft(e.target.value)}
                          rows={5}
                          placeholder="Írd le a fontos információt, a pontos felvételi utasításokat vagy a diszpécser megjegyzését..."
                          className="w-full resize-none rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm font-medium text-slate-700 placeholder:text-slate-400 focus:border-slate-400 focus:bg-white focus:outline-none focus:ring-4 focus:ring-slate-100"
                        />
                      </div>
                      <div className="flex justify-end gap-3">
                        <button
                          type="button"
                          onClick={() => {
                            setIsEditingNote(false);
                            setNoteDraft(booking.comment || "");
                            setPickupTimeDraft(booking.pickupTime || "");
                          }}
                          className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-[10px] font-black tracking-[0.16em] uppercase text-slate-600 transition hover:border-slate-300 hover:bg-slate-50"
                        >
                          Mégsem
                        </button>
                        <button
                          type="button"
                          onClick={handleSaveBookingMeta}
                          disabled={bookingMetaSaving}
                          className="rounded-xl bg-slate-900 px-4 py-2.5 text-[10px] font-black tracking-[0.16em] uppercase text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-70"
                        >
                          {bookingMetaSaving ? "Mentés..." : "Mentés"}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="rounded-2xl border border-slate-200 bg-slate-50/60 p-5">
                      <div className="flex flex-col gap-3">
                        <div className="flex items-center gap-3.5">
                          <div className="w-11 h-11 rounded-2xl bg-white border border-slate-200 flex items-center justify-center shrink-0 shadow-sm">
                            <StickyNote className="w-4.5 h-4.5 text-slate-300" />
                          </div>
                          <span className="text-[12.5px] text-slate-400 italic font-medium">
                            {booking.comment ? booking.comment : "Nincs megjegyzés a foglaláshoz"}
                          </span>
                        </div>
                        {booking.pickupTime && (
                          <div className="inline-flex items-center gap-2 rounded-xl border border-blue-200 bg-blue-50 px-3 py-2 text-[11px] font-black tracking-[0.18em] uppercase text-blue-700">
                            <Clock className="w-3.5 h-3.5" />
                            Felvételi idő: {booking.pickupTime}
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>

                <div>
                  <div className="flex items-center gap-2 mb-3.5">
                    <CreditCard className="w-4 h-4 text-slate-400" />
                    <span className="text-[10px] font-black tracking-[0.2em] uppercase text-slate-500">
                      Szolgáltatás díja
                    </span>
                    <div className="flex-1 h-px bg-gradient-to-r from-slate-200 to-transparent" />
                    {booking.priceApprovalStatus === 'pending_approval' && (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-50 border border-amber-200 text-[9.5px] font-black tracking-[0.18em] uppercase text-amber-700">
                        <Clock className="w-3 h-3" />
                        Jóváhagyásra vár
                      </span>
                    )}
                    {booking.priceApprovalStatus === 'approved' && (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-[9.5px] font-black tracking-[0.18em] uppercase text-emerald-700">
                        <CheckCircle2 className="w-3 h-3" />
                        Jóváhagyva
                      </span>
                    )}
                    {booking.priceApprovalStatus === 'rejected' && (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-rose-50 border border-rose-200 text-[9.5px] font-black tracking-[0.18em] uppercase text-rose-700">
                        <XCircle className="w-3 h-3" />
                        Elutasítva
                      </span>
                    )}
                    {hasPrice && !booking.priceApprovalStatus && (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-50 border border-slate-200 text-[9.5px] font-black tracking-[0.18em] uppercase text-slate-500">
                        <Clock className="w-3 h-3" />
                        Függőben
                      </span>
                    )}
                  </div>
                  {hasPrice && !isEditingPrice ? (
                    <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm flex items-center justify-between gap-4 flex-wrap">
                      <div>
                        <div className="text-[10px] font-black tracking-[0.2em] uppercase text-slate-400 mb-1.5">
                          Becsült teljes összeg
                        </div>
                        <div className="font-black text-slate-900 text-4xl tabular-nums tracking-tight">
                          {formatPrice(booking.price, booking.priceCurrency)}
                        </div>
                      </div>
                      <button
                        onClick={() => { setPriceValue(booking.price ? String(booking.price) : ""); setPriceCurrency(normalizeCurrency(booking.priceCurrency)); setIsEditingPrice(true); }}
                        className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-slate-700 text-xs font-black tracking-[0.18em] uppercase hover:bg-slate-100 hover:border-slate-300 transition-all"
                      >
                        <Save className="w-3.5 h-3.5" />
                        Szerkesztés
                      </button>
                    </div>
                  ) : (
                    <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
                      <div className="flex flex-col sm:flex-row sm:items-end gap-4">
                        <div className="flex-1">
                          <label className="text-[10px] font-black tracking-[0.2em] uppercase text-slate-400 mb-1.5 block">
                            Összeg
                          </label>
                          <div className="flex gap-2">
                            <div className="relative flex-1">
                              <input
                                type="text"
                                inputMode="numeric"
                                pattern="[0-9]*"
                                value={priceValue}
                                onChange={(e) => {
                                  // Csak számjegyek, felesleges vezető nulla nélkül - de a mező üresre törölhető.
                                  const digitsOnly = e.target.value.replace(/[^\d]/g, "");
                                  const cleaned = digitsOnly.replace(/^0+(?=\d)/, "");
                                  setPriceValue(cleaned);
                                  setPriceNeedsApproval(false);
                                }}
                                className={`w-full px-5 py-3.5 pr-16 rounded-xl bg-slate-50 border text-[20px] font-black text-slate-900 tabular-nums focus:outline-none focus:ring-4 transition ${priceNeedsApproval ? "border-amber-400 focus:border-amber-500 focus:ring-amber-100" : "border-slate-200 focus:border-slate-400 focus:ring-slate-100"}`}
                                placeholder="0"
                              />
                              {priceNeedsApproval && (
                                <span className="pointer-events-none absolute right-12 top-1/2 -translate-y-1/2">
                                  <Lock className="w-4 h-4 text-amber-500" />
                                </span>
                              )}
                              <span className="pointer-events-none absolute right-5 top-1/2 -translate-y-1/2 text-[11px] font-black tracking-[0.18em] uppercase text-slate-400">
                                {currencySymbol(priceCurrency)}
                              </span>
                            </div>
                            <select
                              value={priceCurrency}
                              onChange={(e) => { setPriceCurrency(normalizeCurrency(e.target.value)); setPriceNeedsApproval(false); }}
                              aria-label="Pénznem"
                              className="rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm font-black text-slate-700 focus:outline-none focus:ring-4 focus:ring-slate-100 focus:border-slate-400"
                            >
                              {CURRENCIES.map((c) => (
                                <option key={c.value} value={c.value}>{c.value}</option>
                              ))}
                            </select>
                          </div>
                        </div>
                        <button
                          onClick={handleSavePrice}
                          disabled={savingPrice}
                          className="inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl bg-gradient-to-r from-slate-800 to-slate-950 text-white text-xs font-black tracking-[0.18em] uppercase shadow-lg shadow-slate-900/15 hover:from-slate-700 hover:to-slate-900 hover:-translate-y-[1px] hover:shadow-xl transition-all disabled:opacity-70 disabled:cursor-not-allowed disabled:hover:translate-y-0 sm:min-w-[180px]"
                        >
                          {savingPrice ? (
                            <><Loader2 className="w-4 h-4 animate-spin" /> Mentés…</>
                          ) : (
                            <><Save className="w-4 h-4" /> Ár mentése</>
                          )}
                        </button>
                        {hasPrice && (
                          <button
                            onClick={() => { setIsEditingPrice(false); setPriceNeedsApproval(false); }}
                            className="inline-flex items-center justify-center gap-2 px-4 py-3.5 rounded-xl bg-slate-100 text-slate-700 text-xs font-black tracking-[0.18em] uppercase hover:bg-slate-200 transition-all"
                          >
                            Mégsem
                          </button>
                        )}
                      </div>

                      {priceNeedsApproval && (
                        <div className="mt-4 rounded-xl bg-amber-50 border border-amber-200 p-4">
                          <div className="flex items-start gap-3 mb-3">
                            <AlertCircle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                            <div>
                              <div className="text-sm font-black text-amber-900 mb-0.5">Az ár jóváhagyásra szorul</div>
                              <div className="text-xs text-amber-700">
                                A megadott ár ({formatPrice(Number(priceValue) || 0, priceCurrency)}) kívül esik az elfogadható tartományon.
                                {approvalRange && (
                                  <span> Elfogadható: {approvalRange.minAcceptable.toLocaleString("hu-HU")} – {approvalRange.maxAcceptable.toLocaleString("hu-HU")} Ft</span>
                                )}
                              </div>
                            </div>
                          </div>
                          <button
                            onClick={() => setShowApprovalModal(true)}
                            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-black tracking-[0.18em] uppercase shadow-md shadow-amber-600/20 transition-all"
                          >
                            <Lock className="w-3.5 h-3.5" />
                            Jóváhagyás kérése
                          </button>
                        </div>
                      )}

                      {booking.priceApprovalStatus === 'pending_approval' && booking.priceApprovalRequest && (
                        <div className="mt-4 rounded-xl bg-amber-50 border border-amber-200 p-4">
                          <div className="flex items-center gap-2 mb-1">
                            <Clock className="w-4 h-4 text-amber-600" />
                            <span className="text-xs font-black text-amber-900">Admin jóváhagyásra vár</span>
                          </div>
                          <div className="text-xs text-amber-700">
                            Kért ár: <strong>{formatPrice(booking.priceApprovalRequest.requestedPrice, booking.priceApprovalRequest.currency)}</strong>
                            {booking.priceApprovalRequest.reason && <> · Indok: {booking.priceApprovalRequest.reason}</>}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </motion.section>

            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45, delay: 0.18 }}
            >
              <RideGroupPanel
                bookingId={String(booking._id)}
                pickupDate={booking.pickupDate}
                bookingStatus={booking.status}
                group={rideGroup}
                sameDayGroups={sameDayRideGroups}
              />
            </motion.div>

            <motion.section
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45, delay: 0.2 }}
              className="rounded-3xl bg-white shadow-2xl shadow-slate-900/[0.05] border border-slate-200/80 overflow-hidden"
            >
              <div className="px-7 py-5 border-b border-slate-200/80">
                <div className="flex items-center gap-3.5">
                  <div className={`w-11 h-11 rounded-2xl ${partnerMeta ? `bg-gradient-to-br ${partnerMeta.gradient}` : "bg-gradient-to-br from-slate-700 to-slate-900"} text-white shadow-sm flex items-center justify-center`}>
                    <CarFront className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="text-[10px] font-black tracking-[0.24em] uppercase text-slate-400 mb-0.5">
                      Hozzárendelés
                    </div>
                    <h2 className="font-sans font-black text-[21px] tracking-tight text-slate-900 leading-none">
                      Sofőr és jármű
                    </h2>
                  </div>
                </div>
              </div>

              <div className="p-7 space-y-6">
                {isAssigned && (
                  <div className="rounded-2xl border border-slate-200 bg-gradient-to-br from-slate-50/80 to-white p-5 shadow-sm">
                    <div className="flex items-start justify-between gap-4 flex-wrap mb-4">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-slate-700 to-slate-900 text-white shadow-sm flex items-center justify-center">
                          <CheckCircle2 className="w-5 h-5" />
                        </div>
                        <div>
                          <div className="text-[10px] font-black tracking-[0.2em] uppercase text-slate-400 mb-0.5">
                            Aktív hozzárendelés
                          </div>
                          <div className="font-bold text-slate-900 text-[15px] leading-tight">
                            Jelenlegi lefoglalt erőforrások
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        {booking.driverNotified && (
                          <span className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-[10px] font-black tracking-[0.18em] uppercase ${booking.driverAcknowledged ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-blue-50 text-blue-700 border-blue-200'}`}>
                            {booking.driverAcknowledged ? (
                              <><ShieldCheck className="w-3.5 h-3.5" /> Sofőr látta</>
                            ) : (
                              <><Clock className="w-3.5 h-3.5 animate-pulse" /> Értesítve</>
                            )}
                          </span>
                        )}
                        <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 border border-slate-200 text-slate-700 text-[10px] font-black tracking-[0.18em] uppercase">
                          <ShieldCheck className="w-3.5 h-3.5" />
                          HOZZÁRENDELVE
                        </span>
                      </div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                      <div className="rounded-xl bg-white border border-slate-200 p-4 shadow-sm">
                        <div className="flex items-center gap-3">
                          <div className="w-10 h-10 rounded-xl bg-slate-50 border border-slate-200 text-slate-600 flex items-center justify-center shrink-0">
                            <UserCircle2 className="w-5 h-5" />
                          </div>
                          <div className="min-w-0">
                            <div className="text-[9.5px] font-black tracking-[0.2em] uppercase text-slate-400 mb-0.5">
                              Sofőr
                            </div>
                            <div className="font-black text-slate-900 text-[15px] truncate leading-tight">
                              {booking.assignedDriverName || "—"}
                            </div>
                          </div>
                        </div>
                      </div>
                      <div className="rounded-xl bg-white border border-slate-200 p-4 shadow-sm">
                        <div className="flex items-center gap-3">
                          <div className="w-10 h-10 rounded-xl bg-slate-50 border border-slate-200 text-slate-600 flex items-center justify-center shrink-0">
                            <CarFront className="w-5 h-5" />
                          </div>
                          <div className="min-w-0">
                            <div className="text-[9.5px] font-black tracking-[0.2em] uppercase text-slate-400 mb-0.5">
                              Jármű
                            </div>
                            <div className="font-black text-slate-900 text-[15px] truncate leading-tight">
                              {booking.assignedVehicleName || "—"}
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 gap-5">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <AssignmentSelect
                    label="Sofőr"
                    icon={UserCircle2}
                    value={selectedDriverId}
                    onChange={handleSelectDriver}
                    placeholder="Válassz sofőrt"
                    noneLabel="Egyik sem"
                    options={drivers.map((d) => {
                      const unavailable = d.status === "on_route" || d.status === "inactive" || d.status === "on_leave";
                      // A beosztás szerinti ütközés nem tiltja a választást: kiosztáskor felugrik a felülbírálás.
                      const sched = scheduleConflicts[String(d._id)] || [];
                      const schedKind = sched.some((c) => c.kind === "leave")
                        ? "Szabadság (beosztás)"
                        : sched.some((c) => c.kind === "day_off")
                          ? "Szabadnap (beosztás)"
                          : sched.length
                            ? `Különjárat ${sched[0].departures?.join(", ") || ""}`.trim()
                            : "";
                      return {
                        id: String(d._id),
                        title: d.name,
                        subtitle: `${d.phone || "Telefonszám nincs megadva"}${d.type === "substitute" ? " · Beugrós" : ""}`,
                        status: schedKind || (d.status === "on_route" ? "Úton van" : d.status === "on_leave" ? "Szabadság" : d.status === "inactive" ? "Inaktív" : "Szabad"),
                        statusClass: schedKind
                          ? "border-rose-200 bg-rose-50 text-rose-700"
                          : d.status === "active" ? "border-emerald-200 bg-emerald-50 text-emerald-700" : "border-amber-200 bg-amber-50 text-amber-700",
                        unavailable: unavailable && !forceAssignment,
                      };
                    })}
                  />

                      <AssignmentSelect
                        label="Jármű"
                        icon={CarFront}
                        variant="vehicle"
                        value={selectedVehicleId}
                        onChange={handleSelectVehicle}
                        placeholder="Válassz járművet"
                        noneLabel="Egyik sem"
                        options={sortedVehicles.map((v) => {
                          const unavailable = v.status === "on_route" || v.condition === "not_working";
                          return {
                            id: String(v._id),
                            title: v.name,
                            subtitle: [v.type, v.plates, v.seats ? `${v.seats} férőhely` : "", v.color].filter(Boolean).join(" · "),
                            status: v.status === "on_route" ? "Úton van" : v.condition === "not_working" ? "Szerviz / hibás" : v.condition === "debrecen_only" ? "Csak Debrecen" : "Elérhető",
                            statusClass: v.status === "on_route" || v.condition === "not_working" ? "border-rose-200 bg-rose-50 text-rose-700" : "border-emerald-200 bg-emerald-50 text-emerald-700",
                            unavailable: unavailable && !forceAssignment,
                          };
                        })}
                      />
                    </div>

                    {selectedDriverScheduleConflicts.length > 0 && (
                      <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3.5">
                        <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-rose-800">
                          <ShieldAlert className="w-4 h-4" /> Beosztás szerint nem elérhető
                        </div>
                        <ul className="mt-1.5 space-y-1 text-xs font-semibold leading-relaxed text-rose-700">
                          {selectedDriverScheduleConflicts.map((c) => (
                            <li key={`${c.entryId}-${c.day}`}>{c.message}</li>
                          ))}
                        </ul>
                        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-rose-600">
                          <span>Kiosztáskor név szerinti felülbírálással mégis kiosztható.</span>
                          <a href="/driver-schedule" target="_blank" rel="noreferrer" className="font-bold underline underline-offset-2">
                            Beosztás naptár megnyitása
                          </a>
                        </div>
                      </div>
                    )}

                    <label className="flex w-full items-start gap-3 rounded-2xl border border-amber-200 bg-gradient-to-r from-amber-50 to-orange-50/60 px-4 py-3.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={forceAssignment}
                        onChange={(event) => setForceAssignment(event.target.checked)}
                        className="mt-0.5 h-4 w-4 shrink-0 accent-amber-600"
                      />
                      <span>
                        <span className="block text-xs font-black uppercase tracking-wider text-amber-800">Manuális felülbírálás</span>
                        <span className="mt-1 block text-xs leading-relaxed text-amber-700">
                          Csak indokolt esetben engedi foglalt, úton lévő vagy szervizelt erőforrás kiosztását – név szerinti vállalással.
                        </span>
                      </span>
                    </label>
                  </div>

                  <div className="flex flex-col sm:flex-row gap-3 pt-2">
                  <button
                    onClick={() => handleAssign()}
                    disabled={assigning}
                    className={`flex-1 inline-flex items-center justify-center gap-3 px-6 py-4 rounded-xl text-white text-[12px] font-black tracking-[0.2em] uppercase shadow-lg hover:-translate-y-[1px] hover:shadow-xl transition-all disabled:opacity-70 disabled:cursor-not-allowed disabled:hover:translate-y-0 ${partnerMeta ? `bg-gradient-to-r ${partnerMeta.gradient}` : "bg-gradient-to-r from-slate-800 to-slate-950 shadow-slate-900/20 hover:from-slate-700 hover:to-slate-900"}`}
                  >
                    {assigning ? (
                      <><Loader2 className="w-4.5 h-4.5 animate-spin" /> Feldolgozás…</>
                    ) : (
                      <><CheckCircle2 className="w-4.5 h-4.5" /> Hozzárendelés</>
                    )}
                  </button>
                  {isAssigned && (
                    <button
                      onClick={handleUnassign}
                      disabled={unassigning}
                      className="sm:flex-none inline-flex items-center justify-center gap-2 px-5 py-4 rounded-xl bg-white border border-slate-200 text-slate-700 text-[11px] font-black tracking-[0.2em] uppercase shadow-sm hover:bg-slate-50 hover:border-slate-300 hover:shadow-md transition-all disabled:opacity-70 disabled:cursor-not-allowed sm:min-w-[240px]"
                    >
                      {unassigning ? (
                        <><Loader2 className="w-4 h-4 animate-spin" /> Feldolgozás…</>
                      ) : (
                        <><Link2Off className="w-4 h-4" /> Visszavonás</>
                      )}
                    </button>
                  )}
                </div>
              </div>
            </motion.section>
          </div>

          <div className="lg:col-span-1 space-y-6">
            <motion.section
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45, delay: 0.25 }}
              className="rounded-3xl bg-white shadow-2xl shadow-slate-900/[0.05] border border-slate-200/80 overflow-hidden"
            >
              <div className="px-6 py-5 border-b border-slate-200/80 bg-gradient-to-r from-white via-slate-50/50 to-blue-50/30 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-slate-500 to-slate-700 text-white shadow-lg flex items-center justify-center ring-2 ring-white">
                    <History className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="text-[10px] font-black tracking-[0.22em] uppercase text-slate-400 mb-0.5">
                      Napló
                    </div>
                    <h2 className="font-serif text-[20px] font-bold tracking-tight text-slate-900">
                      Műveletnapló
                    </h2>
                  </div>
                </div>
                <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-2xl bg-slate-50 border border-slate-200 text-[10.5px] font-black tracking-wider uppercase text-slate-500">
                  <Clock className="w-3.5 h-3.5" />
                  Legutóbbi 20
                </div>
              </div>
              <div className="p-6 max-h-[520px] overflow-y-auto">
                {auditLogs.length === 0 ? (
                  <div className="py-12 flex flex-col items-center justify-center text-center">
                    <div className="w-16 h-16 rounded-[24px] bg-gradient-to-br from-slate-50 to-slate-100 border border-slate-200 flex items-center justify-center mb-4 shadow-inner">
                      <History className="w-7 h-7 text-slate-300" strokeWidth={1.5} />
                    </div>
                    <div className="font-serif text-[15px] font-bold text-slate-600 mb-0.5">
                      Nincs még naplóbejegyzés
                    </div>
                    <div className="text-[11.5px] text-slate-400">
                      A műveletek innentől kezdődően lesznek rögzítve.
                    </div>
                  </div>
                ) : (
                  <ol className="relative">
                    <div className="absolute left-[17px] top-1.5 bottom-1.5 w-0.5 bg-gradient-to-b from-slate-200 via-slate-200/70 to-transparent" />
                    {auditLogs.slice(0, 20).map((log, idx) => {
                      const detailsStr = formatAuditDetails(log);
                      return (
                        <motion.li
                          key={log._id || idx}
                          initial={{ opacity: 0, x: -6 }}
                          animate={{ opacity: 1, x: 0 }}
                          transition={{ duration: 0.25, delay: 0.04 * idx }}
                          className="relative pl-11 pb-5 last:pb-0"
                        >
                          <span className="absolute left-0 top-1 w-[35px] h-[35px] rounded-2xl bg-white border border-slate-200 shadow-sm flex items-center justify-center z-10">
                            <span className={`w-2.5 h-2.5 rounded-full ${actionDotColor(log.action)}`} />
                          </span>
                          <div className="space-y-1.5">
                            <div className="flex items-center justify-between gap-2 flex-wrap">
                              <span
                                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-[9.5px] font-black tracking-wider uppercase border ${actionBadge(log.action)}`}
                              >
                                {actionLabel(log.action)}
                              </span>
                              <span className="text-[10.5px] font-bold text-slate-400">
                                {relativeTime(log.timestamp, now)}
                              </span>
                            </div>
                            <div className="text-[12.5px] font-black text-slate-800 truncate">
                              {log.actor || "Rendszer"}
                            </div>
                            {detailsStr && (
                              <div className="text-[11.5px] text-slate-500 font-medium leading-relaxed break-words">
                                {detailsStr.length > 140 ? detailsStr.slice(0, 140) + "…" : detailsStr}
                              </div>
                            )}
                          </div>
                        </motion.li>
                      );
                    })}
                  </ol>
                )}
              </div>
            </motion.section>
          </div>
        </div>
      </div>

      {/* Admin: út végleges törlése (megerősítés) */}
      <AnimatePresence>
        {isAdmin && showAdminDelete && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4"
            onClick={() => { if (!adminDeleting) setShowAdminDelete(false); }}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 12 }}
              transition={{ duration: 0.2 }}
              onClick={(e) => e.stopPropagation()}
              role="dialog"
              aria-modal="true"
              aria-label="Út törlése"
              className="bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-lg p-7"
            >
              <div className="flex items-center gap-3 mb-5">
                <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-rose-500 to-red-600 shadow-md shadow-rose-500/30 flex items-center justify-center text-white">
                  <Trash2 className="w-5 h-5" />
                </div>
                <div>
                  <div className="text-[10px] font-black tracking-[0.2em] uppercase text-slate-400">Admin művelet</div>
                  <h3 className="font-sans font-black text-[18px] tracking-tight text-slate-900 leading-none">Út végleges törlése</h3>
                </div>
              </div>

              <div className="rounded-xl bg-rose-50 border border-rose-200 px-4 py-3 mb-5">
                <div className="text-xl font-black tabular-nums text-rose-900">#{booking.bookingCode}</div>
                <div className="text-sm font-bold text-rose-800 mt-0.5">
                  {booking.travelerName} · {booking.pickupDate} {booking.pickupTime}
                </div>
                <div className="text-xs text-rose-700 mt-2 leading-relaxed">
                  Az út véglegesen törlődik a rendszerből (naptár, listák, partner portál). Ez nem vonható vissza, és senki nem kap róla e-mailt.
                </div>
              </div>

              <div className="flex gap-3">
                <button
                  onClick={() => setShowAdminDelete(false)}
                  disabled={adminDeleting}
                  className="flex-1 px-4 py-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-sm font-black tracking-[0.1em] uppercase transition disabled:opacity-60"
                >
                  Mégsem
                </button>
                <button
                  onClick={handleAdminDelete}
                  disabled={adminDeleting}
                  className="flex-1 px-4 py-3 rounded-xl bg-gradient-to-r from-rose-600 to-red-600 hover:from-rose-700 hover:to-red-700 text-white text-sm font-black tracking-[0.1em] uppercase shadow-lg shadow-rose-500/25 transition-all disabled:opacity-70 disabled:cursor-not-allowed"
                >
                  {adminDeleting ? (
                    <span className="flex items-center justify-center gap-2"><Loader2 className="w-4 h-4 animate-spin" /> Törlés…</span>
                  ) : (
                    <span className="flex items-center justify-center gap-2"><Trash2 className="w-4 h-4" /> Igen, törlöm</span>
                  )}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {overrideReason && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4"
            onClick={() => { if (!assigning) setOverrideReason(null); }}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 12 }}
              transition={{ duration: 0.2 }}
              onClick={(e) => e.stopPropagation()}
              role="dialog"
              aria-modal="true"
              aria-label="Kiosztás felülbírálása"
              className="bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-lg p-7"
            >
              <div className="flex items-center gap-3 mb-5">
                <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-amber-500 to-orange-600 shadow-md shadow-amber-500/30 flex items-center justify-center text-white">
                  <ShieldAlert className="w-5 h-5" />
                </div>
                <div>
                  <div className="text-[10px] font-black tracking-[0.2em] uppercase text-slate-400">Ütközés</div>
                  <h3 className="font-sans font-black text-[18px] tracking-tight text-slate-900 leading-none">Kiosztás felülbírálása</h3>
                </div>
              </div>

              <div className="rounded-xl bg-amber-50 border border-amber-200 px-4 py-3 mb-4">
                <div className="text-sm font-bold text-amber-900">
                  {drivers.find((d) => d._id === selectedDriverId)?.name || "Sofőr"} ·{" "}
                  {vehicles.find((v) => String(v._id) === selectedVehicleId)?.name || "Jármű"}
                </div>
                <div className="text-xs text-amber-800 mt-1.5 leading-relaxed">{overrideReason}</div>
              </div>

              <label className="block mb-4">
                <span className="block text-[10px] font-black tracking-[0.2em] uppercase text-slate-400 mb-1.5">Indoklás (opcionális, a naplóba kerül)</span>
                <textarea
                  value={overrideNote}
                  onChange={(e) => setOverrideNote(e.target.value)}
                  maxLength={500}
                  rows={2}
                  placeholder="pl. megbeszéltük vele, bevállalta a szabadnapján"
                  className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-semibold text-slate-800 outline-none focus:border-amber-400 focus:ring-4 focus:ring-amber-100"
                />
              </label>

              <label className="flex items-start gap-3 rounded-xl border-2 border-slate-200 px-4 py-3.5 mb-5 cursor-pointer has-[:checked]:border-amber-500 has-[:checked]:bg-amber-50/60 transition">
                <input
                  type="checkbox"
                  checked={overrideAccepted}
                  onChange={(e) => setOverrideAccepted(e.target.checked)}
                  className="mt-0.5 h-4 w-4 shrink-0 accent-amber-600"
                />
                <span className="text-sm font-bold text-slate-800 leading-relaxed">
                  Vállalom, hogy én, <span className="text-amber-700">„{overriderName}”</span>, ezt felülbírálom bármi áron.
                </span>
              </label>

              <div className="flex gap-3">
                <button
                  onClick={() => setOverrideReason(null)}
                  disabled={assigning}
                  className="flex-1 px-4 py-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-sm font-black tracking-[0.1em] uppercase transition disabled:opacity-60"
                >
                  Mégsem
                </button>
                <button
                  onClick={() => handleAssign({ force: true })}
                  disabled={!overrideAccepted || assigning}
                  className="flex-1 px-4 py-3 rounded-xl bg-gradient-to-r from-amber-500 to-orange-600 hover:from-amber-600 hover:to-orange-700 text-white text-sm font-black tracking-[0.1em] uppercase shadow-lg shadow-amber-500/25 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {assigning ? (
                    <span className="flex items-center justify-center gap-2"><Loader2 className="w-4 h-4 animate-spin" /> Kiosztás…</span>
                  ) : (
                    <span className="flex items-center justify-center gap-2"><ShieldAlert className="w-4 h-4" /> Felülbírálom</span>
                  )}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Jóváhagyás kérés modal */}
      <AnimatePresence>
        {showApprovalModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 12 }}
              transition={{ duration: 0.2 }}
              className="bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-lg p-7"
            >
              <div className="flex items-center gap-3 mb-5">
                <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-amber-400 to-orange-500 shadow-md shadow-amber-500/30 flex items-center justify-center text-white">
                  <Lock className="w-5 h-5" />
                </div>
                <div>
                  <div className="text-[10px] font-black tracking-[0.2em] uppercase text-slate-400">Ár jóváhagyás</div>
                  <h3 className="font-sans font-black text-[18px] tracking-tight text-slate-900 leading-none">Jóváhagyás kérése</h3>
                </div>
              </div>

              <div className="rounded-xl bg-amber-50 border border-amber-200 px-4 py-3 mb-5">
                <div className="text-xs font-bold text-amber-800 mb-0.5">Kért ár</div>
                <div className="text-2xl font-black tabular-nums text-amber-900">{formatPrice(Number(priceValue) || 0, priceCurrency)}</div>
                {approvalRange && (
                  <div className="text-xs text-amber-700 mt-1">
                    Elfogadható tartomány: {approvalRange.minAcceptable.toLocaleString("hu-HU")} – {approvalRange.maxAcceptable.toLocaleString("hu-HU")} Ft
                  </div>
                )}
              </div>

              <div className="mb-5">
                <label className="text-[10px] font-black tracking-[0.2em] uppercase text-slate-400 mb-1.5 block">
                  Indok (opcionális)
                </label>
                <textarea
                  value={approvalReason}
                  onChange={(e) => setApprovalReason(e.target.value)}
                  rows={3}
                  placeholder="Miért szükséges ez az ár? (pl. különleges igény, egyedi megállapodás...)"
                  className="w-full px-4 py-3 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:border-slate-400 focus:ring-4 focus:ring-slate-100 resize-none transition"
                />
              </div>

              <div className="flex gap-3">
                <button
                  onClick={() => { setShowApprovalModal(false); setApprovalReason(""); }}
                  className="flex-1 px-4 py-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-sm font-black tracking-[0.1em] uppercase transition"
                >
                  Mégsem
                </button>
                <button
                  onClick={handleSendApprovalRequest}
                  disabled={sendingApproval}
                  className="flex-1 px-4 py-3 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600 text-white text-sm font-black tracking-[0.1em] uppercase shadow-lg shadow-amber-500/25 transition-all disabled:opacity-70 disabled:cursor-not-allowed"
                >
                  {sendingApproval ? (
                    <span className="flex items-center justify-center gap-2"><Loader2 className="w-4 h-4 animate-spin" /> Küldés…</span>
                  ) : (
                    <span className="flex items-center justify-center gap-2"><Send className="w-4 h-4" /> Kérés elküldése</span>
                  )}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="fixed bottom-5 right-5 z-50 space-y-2.5 max-w-sm w-[calc(100%-2.5rem)] sm:w-auto pointer-events-none">
        <AnimatePresence>
          {toasts.map((t) => (
            <motion.div
              key={t.id}
              initial={{ opacity: 0, y: 14, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 10, scale: 0.97, x: 8 }}
              transition={{ duration: 0.22, ease: "easeOut" }}
              className="pointer-events-auto rounded-3xl bg-white shadow-2xl shadow-slate-900/[0.15] border border-slate-200 p-4.5 flex items-start gap-3.5"
            >
              <div
                className={`shrink-0 w-11 h-11 rounded-2xl flex items-center justify-center ring-2 ring-white shadow-md ${
                  t.type === "success"
                    ? "bg-gradient-to-br from-emerald-500 to-teal-600 text-white"
                    : t.type === "error"
                    ? "bg-gradient-to-br from-rose-500 to-red-600 text-white"
                    : "bg-gradient-to-br from-blue-500 to-indigo-600 text-white"
                }`}
              >
                {t.type === "success" ? (
                  <CheckCircle2 className="w-5.5 h-5.5" />
                ) : t.type === "error" ? (
                  <XCircle className="w-5.5 h-5.5" />
                ) : (
                  <Info className="w-5.5 h-5.5" />
                )}
              </div>
              <div className="flex-1 min-w-0 pt-0.5">
                <div className="text-[13px] font-black text-slate-900 leading-tight">{t.title}</div>
                {t.message && (
                  <div className="text-[11.5px] font-medium text-slate-500 mt-1 leading-relaxed">{t.message}</div>
                )}
              </div>
              <button
                onClick={() => setToasts((list) => list.filter((x) => x.id !== t.id))}
                className="shrink-0 w-8 h-8 rounded-xl border border-slate-200 bg-slate-50 text-slate-500 hover:text-slate-800 hover:bg-white transition flex items-center justify-center"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </div>
  );
}

function statusLabel(status: BookingStatus) {
  return STATUS_OPTIONS.find((o) => o.value === status)?.label || status;
}
