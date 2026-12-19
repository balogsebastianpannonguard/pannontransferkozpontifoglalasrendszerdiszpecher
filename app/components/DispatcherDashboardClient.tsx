"use client";

import { useEffect, useMemo, useState, useRef, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import {
  LogOut,
  CalendarCheck,
  CarFront,
  Users2,
  Clock,
  PlusCircle,
  UserPlus,
  UserCircle2,
  BarChart3,
  ShieldAlert,
  ShieldCheck,
  Star,
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  Home,
  ListChecks,
  FileBarChart,
  Settings,
  Bell,
  Search,
  MapPin,
  Gauge,
  X,
  Loader2,
  RefreshCw,
  Trash2,
  AlertTriangle,
  CheckCircle2,
  Bug,
  BookOpen,
  MessageSquareText,
  CalendarPlus,
  ImagePlus,
  XCircle,
  Link2,
  Smartphone,
  Globe,
  CalendarRange,
} from "lucide-react";
import Link from "next/link";
import type { RideGroupKind } from "@/lib/ride-groups-shared";

import { ClientsView } from "./ClientsView";
import GlobalSearch, { type SearchPage } from "./GlobalSearch";
import { DocumentationView } from "./DocumentationView";
import { FeedbackView } from "./FeedbackView";
import type { PartnerMeta } from "@/lib/partner-meta";
import { getPartnerColorClasses, resolvePartnerMeta, webKindLabel, webStageLabel } from "@/lib/partner-meta";
import { formatPrice, type Currency } from "@/lib/currency";
import { getStatusDisplay, type BookingStatus } from "@/lib/booking-status";
import { displayRouteLabel } from "@/lib/route-label";
import { incompleteAddressFields } from "@/lib/address-check";

interface DispatcherDashboardUser {
  email: string;
  name: string;
  role: "dispatcher" | "admin" | "partner";
  company?: string;
  loginAt: number;
  requireTwoFactor?: boolean;
  twoFactorEnabled?: boolean;
  staffId?: string;
}

type NavItemId =
  | "dashboard"
  | "calendar"
  | "bookings"
  | "notifications"
  | "feedback"
  | "error-reports"
  | "vehicles"
  | "drivers"
  | "clients"
  | "routes"
  | "reports"
  | "settings"
  | "documentation"
  | "advance-bookings"
  | "ride-groups"
  | "driver-app"
  | "web-bookings"
  | "driver-schedule";

const DASHBOARD_VIEWS: NavItemId[] = [
  "dashboard",
  "calendar",
  "bookings",
  "notifications",
  "feedback",
  "error-reports",
  "vehicles",
  "drivers",
  "clients",
  "routes",
  "reports",
  "settings",
  "documentation",
];

interface SidebarNavItem {
  id: NavItemId;
  label: string;
  subtitle: string;
  icon: React.ReactNode;
  accent?: string;
  badge?: string | number;
  locked?: boolean;
}

const HUN_MONTHS = [
  "Január", "Február", "Március", "Április", "Május", "Június",
  "Július", "Augusztus", "Szeptember", "Október", "November", "December",
];
const HUN_WEEKDAYS_LONG = ["Vasárnap", "Hétfő", "Kedd", "Szerda", "Csütörtök", "Péntek", "Szombat"];
const HUN_WEEKDAYS_SHORT = ["V", "H", "K", "Sz", "Cs", "P", "Szo"];

type BookingCategory = "airport" | "city" | "long-distance" | "vip" | "partner";

interface DemoBooking {
  id: string;
  day: number;
  month: number;
  year: number;
  time: string;
  client: string;
  /** Csak az utas neve (a cég külön jelenik meg a csempén) */
  travelerLabel: string;
  driver?: string;
  assignedVehicle?: string;
  route: string;
  /** Rövid útvonal a csempén (pl. "Db-Bp") – kézi vagy automatikus. */
  routeLabel?: string;
  /** Házszám nélküli cím (még nincs pontosítva) – kis jelzés a csempén. */
  addressIssue?: boolean;
  vehicle: string;
  pax: number;
  status: BookingStatus;
  category: BookingCategory;
  partnerMeta: PartnerMeta | null;
  companyName?: string;
  /** Előre felvett út (a diszpécserek vitték fel egy listából) */
  advance?: boolean;
  /** Aki felvette az utat (név vagy e-mail) */
  addedBy?: string;
  price?: number;
  priceCurrency?: Currency;
  createdAt?: number;
  /** Összeültetés (közös fuvar) */
  rideGroupId?: string;
  rideGroupCode?: string;
  rideGroupKind?: RideGroupKind;
  rideGroupOrder?: number;
  rideGroupSize?: number;
  /** Teszt foglalás (bookings.isTest) – csak admin kapja meg, zölden villog. */
  isTest?: boolean;
  /** A pannontransfer.eu weboldalról érkezett foglalás címkéje (pl. "Web · magán", "Autóbérlés"). */
  webLabel?: string;
  /** A weboldalas árajánlat-folyamat állása (pl. "Árajánlatra vár", "Ügyfél elfogadta"). */
  webStage?: string;
}

/**
 * Tömör "Kiválasztott nap" lista: egy sorban csak idő, cég, útvonal, autó, sofőr
 * (ár, utas, értesítés-állapot, teljes cím, létszám és gombok nélkül; a sorra kattintva nyílik a foglalás).
 * Felhasználónként kérhető – most: András (diszpécser).
 */
const COMPACT_DAY_LIST_EMAILS = new Set(["andras6508@gmail.com"]);

/**
 * Összecsukható oldalsáv (hamburger menü). Mindenki maga dönti el, kinyitva vagy
 * ikonsávként használja; a választás böngészőnként megmarad (localStorage).
 */
const SIDEBAR_COLLAPSED_KEY = "dispatcher-sidebar-collapsed";
const SIDEBAR_CHANGE_EVENT = "dispatcher-sidebar-change";
function readSidebarCollapsed(): boolean {
  try {
    return window.localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === "1";
  } catch {
    return false;
  }
}
function writeSidebarCollapsed(collapsed: boolean) {
  try {
    window.localStorage.setItem(SIDEBAR_COLLAPSED_KEY, collapsed ? "1" : "0");
  } catch {
    /* privát mód: csak erre a munkamenetre */
  }
  window.dispatchEvent(new Event(SIDEBAR_CHANGE_EVENT));
}
function subscribeSidebarCollapsed(onChange: () => void) {
  window.addEventListener(SIDEBAR_CHANGE_EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(SIDEBAR_CHANGE_EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}
/** Kinyitja az oldalsávot és a keresőbe teszi a kurzort (a szélesedés után). */
function openSidebarSearch() {
  writeSidebarCollapsed(false);
  window.setTimeout(() => {
    document.querySelector<HTMLInputElement>('[data-sidebar-search="true"] input')?.focus();
  }, 320);
}

interface RealBooking {
  _id: string;
  isTest?: boolean;
  fromType?: string;
  toType?: string;
  addressOk?: { from?: string; to?: string };
  addressRequest?: { status?: string };
  bookingCode: string;
  travelerName: string;
  travelerEmail: string;
  travelerPhone: string;
  portal?: string;
  webKind?: string;
  webQuote?: { status?: string };
  webFinalConfirmationSentAt?: number;
  customerType?: string;
  companyName?: string;
  userEmail?: string;
  fromAddress: string;
  toAddress: string;
  pickupDate: string;
  pickupTime: string;
  travelers: number;
  luggage: number;
  transferType: string;
  paymentMethod: string;
  status: BookingStatus;
  category: BookingCategory;
  assignedDriverName?: string;
  assignedVehicleName?: string;
  routeLabel?: string;
  price?: number;
  priceCurrency?: Currency;
  comment?: string;
  createdAt: number;
  createdBy?: string;
  createdByName?: string;
  advanceEntry?: boolean;
  rideGroupId?: string;
  rideGroupCode?: string;
  rideGroupKind?: RideGroupKind;
  rideGroupOrder?: number;
  rideGroupSize?: number;
}

interface RecentBookingNotif {
  _id: string;
  bookingCode: string;
  travelerName: string;
  companyName?: string;
  travelerEmail?: string;
  userEmail?: string;
  portal?: string;
  pickupDate: string;
  pickupTime: string;
  status: BookingStatus;
  category: BookingCategory;
  createdAt: number;
}

interface NotificationsResponse {
  pendingCount: number;
  recentBookings: RecentBookingNotif[];
  partnerModifications: PartnerModificationNotif[];
  notifications: NotificationEvent[];
}

interface PartnerModificationChange {
  field: string;
  oldValue: unknown;
  newValue: unknown;
}

interface PartnerModificationNotif {
  id: string;
  bookingId: string;
  bookingCode: string;
  travelerName: string;
  companyName?: string;
  pickupDate: string;
  pickupTime: string;
  fromAddress: string;
  toAddress: string;
  actor: string;
  updatedAt: number;
  message: string;
  changes: PartnerModificationChange[];
}

interface NotificationEvent {
  id: string;
  type: "new_booking" | "booking_modified" | "booking_cancelled" | "driver_acknowledged" | "booking_event";
  title: string;
  message: string;
  bookingId: string;
  bookingCode: string;
  travelerName: string;
  companyName?: string;
  pickupDate: string;
  pickupTime: string;
  actor?: string;
  timestamp: number;
  action: string;
  changes?: PartnerModificationChange[];
  /** Ha a foglalás egy közös fuvar (összeültetés) része. */
  rideGroupId?: string;
  rideGroupCode?: string;
}

interface NotificationToast {
  id: string;
  type: 'new_booking' | 'booking_modified' | 'status_change' | 'info';
  title: string;
  message: string;
  bookingId?: string;
  notificationId?: string;
  timestamp: number;
}

function monogramOf(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function formatGreeting(hour: number, name: string) {
  const n = name.split(/\s+/)[0] || name;
  if (hour < 6) return `Jó éjszakát, ${n}! 🌙`;
  if (hour < 11) return `Jó reggelt, ${n}! ☀️`;
  if (hour < 18) return `Szép napot, ${n}! 👋`;
  return `Jó estét, ${n}! 🌆`;
}

function statusColor(status: BookingStatus) {
  const d = getStatusDisplay(status);
  return { dot: d.dot, chip: d.chip, bar: `bg-gradient-to-r ${d.gradient}`, label: d.label };
}

function categoryLabel(cat: BookingCategory, partnerMeta?: PartnerMeta | null) {
  if (partnerMeta) return partnerMeta.short;
  return {
    airport: "Repülőtéri",
    city: "Városi",
    "long-distance": "Távolsági",
    vip: "VIP",
    partner: "Partner",
  }[cat];
}

/** Beállított partner nélküli, de céges út → szürke kocka a naptárban. */
function isUnconfiguredCompany(b: { partnerMeta?: PartnerMeta | null; companyName?: string }) {
  return !b.partnerMeta && !!(b.companyName || "").trim();
}

/**
 * A naptárban (hónap-rács, napi popover, kiválasztott nap panel) a csempék
 * színe a foglalás STÁTUSZÁT követi - ugyanazt az 5 színt használva, mint a
 * státusz-badge-ek máshol (lásd lib/booking-status.ts) -, nem a kategóriát/
 * partnert. A kategória/partner szín és címke (categoryGradient/tileLabel)
 * máshol (pl. a foglalás-részletezőn) változatlanul megmarad.
 */
function tileGradient(b: { status: BookingStatus; isTest?: boolean }) {
  if (b.isTest) return "from-emerald-400 via-green-500 to-emerald-500 test-booking-glow";
  // A sofőr appban lezárt (completed) út a naptárban kék marad, mint az
  // értesített - a zöld csempe csak a teszt foglalásoké.
  const d = getStatusDisplay(b.status === "completed" ? "confirmed" : b.status);
  return `${d.gradient} ${d.shadow}`;
}

function tileLabel(b: { category: BookingCategory; partnerMeta?: PartnerMeta | null; companyName?: string }) {
  if (isUnconfiguredCompany(b)) return (b.companyName || "").trim();
  return categoryLabel(b.category, b.partnerMeta);
}


/**
 * Naptár csempe tartalma: óra + rövid útvonal (pl. "Db-Bp"), alatta a cég TELJES neve
 * (nem vágjuk le, szükség esetén több sorba tördelődik), majd mindig látható sofőr + autó.
 */
function CalendarTileBody({ b }: { b: DemoBooking }) {
  const company = (b.companyName || "").trim();
  return (
    <>
      <div className="flex items-center justify-between gap-1.5">
        <div className="flex min-w-0 items-center gap-1.5">
          <span className="font-mono text-[13px] font-black tabular-nums tracking-tight opacity-95">{b.time}</span>
          {b.routeLabel && (
            <span
              className="min-w-0 truncate rounded bg-white px-1.5 py-[1px] text-[11px] font-black leading-[16px] text-slate-800 shadow-sm"
              title={`Útvonal: ${b.route}`}
            >
              {b.routeLabel}
            </span>
          )}
          {b.addressIssue && (
            <span
              className="shrink-0 rounded bg-amber-300 px-1 py-[1px] text-[9.5px] font-black leading-[14px] text-amber-950 shadow-sm"
              title="Hiányos cím: hiányzik a házszám"
            >
              CÍM?
            </span>
          )}
        </div>
        {b.rideGroupId ? (
          <span
            className="inline-flex shrink-0 items-center gap-0.5 rounded bg-white px-1 py-[1px] text-[9.5px] font-black leading-[14px] text-indigo-700 shadow-sm"
            title={`${b.rideGroupKind === "chain" ? "Összekötött utak" : "Közös autó"} · ${b.rideGroupCode || ""}`}
          >
            <Link2 className="h-2.5 w-2.5" />
            {b.rideGroupOrder && b.rideGroupSize ? `${b.rideGroupOrder}/${b.rideGroupSize}` : ""}
          </span>
        ) : b.advance && b.addedBy ? (
          <span className="shrink-0 rounded bg-white/25 px-1 text-[8px] font-black leading-[12px] tracking-wide">{actorInitials(b.addedBy)}</span>
        ) : (
          <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${b.status === "in-progress" ? "animate-pulse" : ""} bg-white/90`} />
        )}
      </div>
      {b.webLabel && (
        <div
          className="mt-1 inline-flex max-w-full items-center gap-1 rounded bg-[#F5C518] px-1.5 py-[1px] text-[9.5px] font-black uppercase leading-[14px] tracking-wide text-[#0B1A2A] shadow-sm"
          title="A pannontransfer.eu weboldalról érkezett foglalás"
        >
          <Globe className="h-2.5 w-2.5 shrink-0" />
          <span className="truncate">{b.webLabel}</span>
        </div>
      )}
      {b.webStage && (
        <div className="mt-0.5 truncate text-[10.5px] font-extrabold leading-[14px] text-[#FFE27A]" title={`Weboldalas árajánlat: ${b.webStage}`}>
          {b.webStage}
        </div>
      )}
      {company && !b.webLabel && (
        <div className="mt-1 break-words text-[11px] font-extrabold uppercase leading-[14px] tracking-wide" title={company}>
          {company}
        </div>
      )}
      <div className="-ml-2.5 -mr-2 -mb-1 mt-1.5 flex items-center gap-2 rounded-b-lg bg-black/20 px-2.5 py-1 text-[11px] font-semibold leading-tight">
        {b.driver || b.assignedVehicle ? (
          <>
            <span className="flex min-w-0 items-center gap-1" title="Sofőr">
              <UserCircle2 className="h-3 w-3 shrink-0 opacity-80" />
              <span className="truncate">{b.driver || "–"}</span>
            </span>
            <span className="flex min-w-0 items-center gap-1" title="Autó">
              <CarFront className="h-3 w-3 shrink-0 opacity-80" />
              <span className="truncate">{b.assignedVehicle || "–"}</span>
            </span>
          </>
        ) : (
          <span className="italic opacity-70">Még nincs kiosztva</span>
        )}
      </div>
    </>
  );
}

/** "szucs.eva@pannonguard.hu" / "szucs.eva" → "Szucs Eva" */
type DayPopoverAnchor = { top: number; bottom: number; left: number; right: number };

/**
 * A naptár napi popoverje. A document.body-ba renderelődik fix pozícióval, így a naptár
 * (overflow-hidden) kerete nem vágja le. A cella fölé nyílik; ha ott kevés a hely, alá.
 * Mindig a képernyőn belül marad, a magassága a rendelkezésre álló helyhez igazodik.
 */
function DayPopover({
  anchor,
  colIndex,
  onMouseLeave,
  children,
}: {
  anchor: DayPopoverAnchor;
  colIndex: number;
  onMouseLeave: () => void;
  children: React.ReactNode;
}) {
  const margin = 8;
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const width = Math.min(380, vw - margin * 2);
  const cellCenter = (anchor.left + anchor.right) / 2;
  const preferredLeft = colIndex < 2 ? anchor.left : colIndex > 4 ? anchor.right - width : cellCenter - width / 2;
  const left = Math.max(margin, Math.min(preferredLeft, vw - width - margin));
  const spaceAbove = anchor.top - margin;
  const spaceBelow = vh - anchor.bottom - margin;
  const placeAbove = spaceAbove >= 360 || spaceAbove >= spaceBelow;
  const maxHeight = Math.max(180, placeAbove ? spaceAbove : spaceBelow);
  const arrowLeft = Math.max(18, Math.min(cellCenter - left, width - 18)) - 6;

  return createPortal(
    <motion.div
      data-day-popover
      onMouseLeave={onMouseLeave}
      initial={{ opacity: 0, y: placeAbove ? 6 : -6, scale: 0.97 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
      className="fixed z-[200]"
      style={{
        left,
        width,
        ...(placeAbove ? { bottom: vh - anchor.top } : { top: anchor.bottom }),
        transformOrigin: placeAbove ? "bottom center" : "top center",
      }}
    >
      <div
        className="relative flex flex-col rounded-2xl border border-slate-200 bg-white shadow-2xl shadow-slate-900/[0.12] overflow-hidden"
        style={{ maxHeight }}
      >
        {children}
      </div>
      {/* Nyíl: a kattintott nap közepére mutat */}
      <div
        className={`absolute w-3 h-3 rotate-45 bg-white border-slate-200 ${
          placeAbove ? "-bottom-1.5 border-r border-b" : "-top-1.5 border-l border-t"
        }`}
        style={{ left: arrowLeft }}
      />
    </motion.div>,
    document.body
  );
}

function prettyActor(value?: string) {
  const source = value && value.includes("@") ? value.split("@")[0] : value || "";
  return source
    .split(/[._\-\s]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

function actorInitials(value?: string) {
  return prettyActor(value)
    .split(" ")
    .map((part) => part.charAt(0))
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

function AddedByChip({ b }: { b: { advance?: boolean; addedBy?: string } }) {
  if (!b.advance || !b.addedBy) return null;
  return (
    <span className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[8.5px] font-black uppercase tracking-wider text-slate-500">
      <UserCircle2 className="h-2.5 w-2.5" /> Felvette: {prettyActor(b.addedBy)}
    </span>
  );
}

/** Összeültetés jelölés a listákban: kattintásra a közös fuvar oldalára visz. */
function RideGroupChip({ b }: { b: Pick<DemoBooking, "rideGroupId" | "rideGroupCode" | "rideGroupKind" | "rideGroupOrder" | "rideGroupSize"> }) {
  if (!b.rideGroupId) return null;
  return (
    <Link
      href={`/ride-groups/${b.rideGroupId}`}
      onClick={(e) => e.stopPropagation()}
      title={`Közös fuvar megnyitása (${b.rideGroupCode || ""})`}
      className="inline-flex items-center gap-1 rounded-md border border-indigo-200 bg-indigo-50 px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wider text-indigo-700 hover:bg-indigo-100"
    >
      <Link2 className="h-3 w-3" />
      {b.rideGroupKind === "chain" ? "Összekötve" : "Közös autó"}
      {b.rideGroupOrder && b.rideGroupSize ? ` ${b.rideGroupOrder}/${b.rideGroupSize}` : ""}
    </Link>
  );
}

function dateKeyOf(year: number, month: number, day: number) {
  return `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function todayString() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function formatModificationChange(change: PartnerModificationChange): string {
  const labels: Record<string, string> = {
    pickupDate: "dátum",
    pickupTime: "felvételi idő",
    fromAddress: "indulási cím",
    toAddress: "érkezési cím",
    travelers: "utasok száma",
    luggage: "csomagok száma",
    travelerPhone: "utas telefonszáma",
    secondTravelerEmail: "második utas e-mailje",
    secondTravelerPhone: "második utas telefonszáma",
    comment: "megjegyzés",
  };
  const value = (input: unknown) => input === null || input === undefined || input === "" ? "—" : String(input);
  return `${labels[change.field] || change.field}: ${value(change.oldValue)} → ${value(change.newValue)}`;
}

interface ErrorReportAttachmentItem {
  id: string;
  name: string;
  mime: string;
  size: number;
}

interface ErrorReportItem {
  _id?: string;
  title: string;
  description: string;
  reporterName: string;
  createdAt: number;
  status: "open" | "in_progress" | "resolved";
  attachments?: ErrorReportAttachmentItem[];
}

const MAX_REPORT_ATTACHMENTS = 5;
const MAX_REPORT_ATTACHMENT_BYTES = 2_500_000;

function ErrorReportsView() {
  const [reports, setReports] = useState<ErrorReportItem[]>([]);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [filePreviews, setFilePreviews] = useState<string[]>([]);
  const [attachmentError, setAttachmentError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  async function loadReports() {
    setLoading(true);
    try {
      const response = await fetch("/api/error-reports", { credentials: "include" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "A hibajegyek nem tölthetők be.");
      setReports(data.reports || []);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "A hibajegyek nem tölthetők be.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadReports();
  }, []);

  function addFiles(selected: FileList | File[]) {
    setAttachmentError(null);
    const incoming = Array.from(selected).filter((file) => file.type.startsWith("image/"));
    if (incoming.length === 0 && selected.length > 0) {
      setAttachmentError("Csak kép (PNG, JPG, WEBP, GIF) csatolható.");
      return;
    }
    const combined = [...files, ...incoming];
    if (combined.length > MAX_REPORT_ATTACHMENTS) {
      setAttachmentError(`Legfeljebb ${MAX_REPORT_ATTACHMENTS} kép csatolható.`);
      return;
    }
    const tooBig = incoming.find((file) => file.size > MAX_REPORT_ATTACHMENT_BYTES);
    if (tooBig) {
      setAttachmentError(`A(z) "${tooBig.name}" kép túl nagy (legfeljebb 2,5 MB).`);
      return;
    }
    setFiles(combined);
    setFilePreviews((prev) => [...prev, ...incoming.map((file) => URL.createObjectURL(file))]);
  }

  function removeFile(index: number) {
    setFiles((prev) => prev.filter((_, i) => i !== index));
    setFilePreviews((prev) => {
      URL.revokeObjectURL(prev[index]);
      return prev.filter((_, i) => i !== index);
    });
  }

  async function submitReport(event: React.FormEvent) {
    event.preventDefault();
    setMessage(null);
    setSending(true);
    try {
      let response: Response;
      if (files.length > 0) {
        const form = new FormData();
        form.set("title", title);
        form.set("description", description);
        for (const file of files) form.append("files", file);
        response = await fetch("/api/error-reports", { method: "POST", credentials: "include", body: form });
      } else {
        response = await fetch("/api/error-reports", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({ title, description }),
        });
      }
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "A hibabejelentés nem küldhető el.");
      setTitle("");
      setDescription("");
      filePreviews.forEach((url) => URL.revokeObjectURL(url));
      setFiles([]);
      setFilePreviews([]);
      if (fileInputRef.current) fileInputRef.current.value = "";
      setMessage("A hibabejelentés elküldve és e-mailben továbbítva.");
      await loadReports();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "A hibabejelentés nem küldhető el.");
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="space-y-6">
      <section className="rounded-[2rem] border border-slate-200/80 bg-white p-7 shadow-xl shadow-slate-900/[0.04]">
        <div className="mb-6 flex items-start gap-4">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-50 text-rose-600">
            <Bug className="h-6 w-6" />
          </div>
          <div>
            <h2 className="font-serif text-2xl font-bold text-slate-900">Hibabejelentés</h2>
            <p className="mt-1 text-sm text-slate-500">
              A bejelentés csak Ön számára látható. Elküldés után a rendszer azonnal értesíti az üzemeltetőt.
            </p>
          </div>
        </div>
        <form onSubmit={submitReport} className="space-y-4">
          <input
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            maxLength={160}
            required
            placeholder="Hiba rövid címe"
            className="w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm outline-none focus:border-blue-400 focus:ring-4 focus:ring-blue-100"
          />
          <textarea
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            maxLength={10000}
            required
            rows={6}
            placeholder="Írja le részletesen, mi történt, milyen lépésekkel reprodukálható, és mikor jelentkezett."
            className="w-full resize-y rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm outline-none focus:border-blue-400 focus:ring-4 focus:ring-blue-100"
          />

          <div>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif"
              multiple
              className="hidden"
              onChange={(event) => {
                if (event.target.files) addFiles(event.target.files);
                event.target.value = "";
              }}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-2 rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-2.5 text-xs font-bold text-slate-600 transition hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700"
            >
              <ImagePlus className="h-4 w-4" />
              Kép / képernyőfotó csatolása
              <span className="text-slate-400 font-normal">(max. {MAX_REPORT_ATTACHMENTS} db, 2,5 MB/kép)</span>
            </button>
            {attachmentError && <p className="mt-2 text-xs font-semibold text-rose-600">{attachmentError}</p>}
            {filePreviews.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-3">
                {filePreviews.map((src, index) => (
                  <div key={src} className="group relative h-20 w-20 overflow-hidden rounded-xl border border-slate-200 bg-slate-100">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={src} alt={files[index]?.name || "csatolt kép"} className="h-full w-full object-cover" />
                    <button
                      type="button"
                      onClick={() => removeFile(index)}
                      aria-label="Kép eltávolítása"
                      className="absolute right-1 top-1 flex h-5 w-5 items-center justify-center rounded-full bg-slate-900/70 text-white opacity-0 transition group-hover:opacity-100"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="flex items-center justify-between gap-4">
            {message && <p className="text-sm font-medium text-slate-600">{message}</p>}
            <button
              type="submit"
              disabled={sending}
              className="ml-auto rounded-xl bg-slate-900 px-5 py-3 text-sm font-bold text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {sending ? "Küldés…" : "Hibabejelentés elküldése"}
            </button>
          </div>
        </form>
      </section>
      <section className="rounded-[2rem] border border-slate-200/80 bg-white p-7 shadow-xl shadow-slate-900/[0.04]">
        <h3 className="mb-4 font-serif text-xl font-bold text-slate-900">Saját korábbi hibabejelentéseim</h3>
        {loading ? (
          <p className="text-sm text-slate-500">Betöltés…</p>
        ) : reports.length === 0 ? (
          <p className="text-sm text-slate-500">Még nem rögzített hibabejelentést.</p>
        ) : (
          <div className="space-y-3">
            {reports.map((report) => (
              <article key={report._id} className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="font-bold text-slate-800">{report.title}</h4>
                  <time className="text-xs text-slate-400">
                    {new Date(report.createdAt).toLocaleString("hu-HU")}
                  </time>
                </div>
                <p className="mt-2 whitespace-pre-wrap text-sm text-slate-600">{report.description}</p>
                {report.attachments && report.attachments.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {report.attachments.map((attachment) => (
                      <a
                        key={attachment.id}
                        href={`/api/error-reports/files/${attachment.id}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex h-16 w-16 items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-white transition hover:border-blue-300"
                        title={attachment.name}
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={`/api/error-reports/files/${attachment.id}`} alt={attachment.name} className="h-full w-full object-cover" />
                      </a>
                    ))}
                  </div>
                )}
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

/** "9:05" / "09:05" → percek; hiányzó vagy hibás idő a nap végére kerül. */
function pickupMinutes(time: string | undefined | null): number {
  const m = /^\s*(\d{1,2})[:.](\d{2})/.exec(time || "");
  return m ? Number(m[1]) * 60 + Number(m[2]) : 24 * 60 + 1;
}

function compareByPickupTime(a: { time: string }, b: { time: string }): number {
  return pickupMinutes(a.time) - pickupMinutes(b.time);
}

export default function DispatcherDashboardClient({
  initialUser,
}: {
  initialUser: DispatcherDashboardUser;
}) {
  const router = useRouter();
  const [user, setUser] = useState(initialUser);
  const compactDay = COMPACT_DAY_LIST_EMAILS.has((user.email || "").trim().toLowerCase());
  const sidebarCollapsed = useSyncExternalStore(subscribeSidebarCollapsed, readSidebarCollapsed, () => false);
  const [railTip, setRailTip] = useState<{ label: string; subtitle?: string; top: number; left: number } | null>(null);
  function toggleSidebar() {
    setRailTip(null);
    writeSidebarCollapsed(!sidebarCollapsed);
  }
  function showRailTip(e: React.MouseEvent<HTMLElement> | React.FocusEvent<HTMLElement>, label: string, subtitle?: string) {
    if (!sidebarCollapsed) return;
    const r = e.currentTarget.getBoundingClientRect();
    setRailTip({ label, subtitle, top: r.top + r.height / 2, left: r.right + 12 });
  }
  // ⌘B / Ctrl+B: oldalsáv ki/be; "/" összecsukott állapotban kinyitja és a keresőre ugrik.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const t = e.target as HTMLElement | null;
      const typing = !!t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable);
      if (typing || e.altKey) return;
      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && e.key.toLowerCase() === "b") {
        e.preventDefault();
        writeSidebarCollapsed(!readSidebarCollapsed());
      } else if (e.key === "/" && !e.metaKey && !e.ctrlKey && readSidebarCollapsed()) {
        openSidebarSearch();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const [active, setActive] = useState<NavItemId>("dashboard");
  const [dashboardViewHydrated, setDashboardViewHydrated] = useState(false);
  const [hour, setHour] = useState(new Date().getHours());
  const [renderNow, setRenderNow] = useState(() => Date.now());

  // A külön oldalon nyíló menüpontokat előre betöltjük, így kattintásra azonnal váltanak
  useEffect(() => {
    router.prefetch("/bookings");
    router.prefetch("/vehicles");
    router.prefetch("/drivers");
    router.prefetch("/advance-bookings");
    router.prefetch("/ride-groups");
    router.prefetch("/driver-schedule");
  }, [router]);

  useEffect(() => {
    const requested = new URLSearchParams(window.location.search).get("view") as NavItemId | null;
    if (requested && DASHBOARD_VIEWS.includes(requested)) {
      setActive(requested);
    }
    setDashboardViewHydrated(true);
  }, []);

  useEffect(() => {
    if (!dashboardViewHydrated) return;
    const url = new URL(window.location.href);
    if (active === "dashboard") {
      url.searchParams.delete("view");
    } else {
      url.searchParams.set("view", active);
    }
    window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
  }, [active, dashboardViewHydrated]);

  const today = useMemo(() => new Date(), []);
  const [cursorDate, setCursorDate] = useState(new Date(today.getFullYear(), today.getMonth(), 1));
  // Hónapváltás iránya – csak a naptár csúszó animációjához kell
  const [monthSlideDir, setMonthSlideDir] = useState<"next" | "prev" | "none">("none");
  const monthGridKey = `${cursorDate.getFullYear()}-${cursorDate.getMonth()}`;
  const monthSlideClass =
    monthSlideDir === "next" ? "cal-month-next" : monthSlideDir === "prev" ? "cal-month-prev" : "";

  function changeCursorMonth(target: Date) {
    const diff =
      (target.getFullYear() - cursorDate.getFullYear()) * 12 + (target.getMonth() - cursorDate.getMonth());
    if (diff !== 0) setMonthSlideDir(diff > 0 ? "next" : "prev");
    setCursorDate(target);
  }

  const [selectedDateKey, setSelectedDateKey] = useState<string>(
    `${today.getFullYear()}-${today.getMonth()}-${today.getDate()}`
  );

  const [showNotificationsDropdown, setShowNotificationsDropdown] = useState(false);
  const [notifLoading, setNotifLoading] = useState(false);
  const [recentBookings, setRecentBookings] = useState<RecentBookingNotif[]>([]);
  const [partnerModifications, setPartnerModifications] = useState<PartnerModificationNotif[]>([]);
  const [notificationEvents, setNotificationEvents] = useState<NotificationEvent[]>([]);
  const [unreadBookingCount, setUnreadBookingCount] = useState(0);
  const [unreadModificationCount, setUnreadModificationCount] = useState(0);
  const [pendingCount, setPendingCount] = useState(0);
  const lastPollTimestamp = useRef<number>(0);

  const [notificationToasts, setNotificationToasts] = useState<NotificationToast[]>([]);
  const [newBookingBanner, setNewBookingBanner] = useState<{bookings: RecentBookingNotif[], show: boolean} | null>(null);
  const lastSeenBookingIds = useRef<Set<string>>(new Set());
  const lastSeenModificationIds = useRef<Set<string>>(new Set());
  const isFirstLoad = useRef(true);
  const [viewedBookingIds, setViewedBookingIds] = useState<Set<string>>(new Set());
  const readNotificationIds = useRef<Set<string>>(new Set());

  const [realBookings, setRealBookings] = useState<RealBooking[]>([]);
  const [bookingsLoading, setBookingsLoading] = useState(true);
  const [bookingsMeta, setBookingsMeta] = useState({ pendingCount: 0, totalCount: 0 });

  // Teljes törlés modal state
  const [deleteAllModal, setDeleteAllModal] = useState<"closed" | "confirm1" | "confirm2" | "deleting" | "done">("closed");
  const [deleteAllConfirmText, setDeleteAllConfirmText] = useState("");
  const [deleteAllResult, setDeleteAllResult] = useState<{ deletedCount: number } | null>(null);
  const [deleteAllError, setDeleteAllError] = useState<string | null>(null);

  const notificationsRef = useRef<HTMLDivElement>(null);
  const [popoverKey, setPopoverKey] = useState<string | null>(null);
  // A kattintott naptárcella helye: a napi popover ehhez igazodik (portálban, hogy a naptár kerete ne vágja le).
  const [popoverAnchor, setPopoverAnchor] = useState<DayPopoverAnchor | null>(null);

  // Görgetésre / átméretezésre a popover bezárul (a helye már nem lenne pontos) — a saját listájának görgetése kivétel.
  useEffect(() => {
    if (!popoverKey) return;
    const close = (e: Event) => {
      if (e.target instanceof Element && e.target.closest("[data-day-popover]")) return;
      setPopoverKey(null);
    };
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    return () => {
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
    };
  }, [popoverKey]);

  useEffect(() => {
    const t = setInterval(() => setHour(new Date().getHours()), 60_000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    try {
      const stored = window.localStorage.getItem("dispatcher-read-notification-ids");
      if (stored) readNotificationIds.current = new Set(JSON.parse(stored));
    } catch {}
  }, []);

  // Másodpercenkénti újrarajzolás csak akkor kell, ha látható értesítés-toast fut (folyamatsáv);
  // egyébként percenként elég frissíteni ("ÚJ" jelzés), így a naptár nem rajzolódik újra feleslegesen.
  const hasToasts = notificationToasts.length > 0;
  useEffect(() => {
    const tick = () => setRenderNow(Date.now());
    const kick = setTimeout(tick, 0);
    const t = setInterval(tick, hasToasts ? 1_000 : 60_000);
    return () => {
      clearTimeout(kick);
      clearInterval(t);
    };
  }, [hasToasts]);

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (notificationsRef.current && !notificationsRef.current.contains(e.target as Node)) {
        setShowNotificationsDropdown(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // Auto-dismiss toasts after 6 seconds
  useEffect(() => {
    if (notificationToasts.length === 0) return;
    const timer = setInterval(() => {
      const now = Date.now();
      setNotificationToasts(prev => prev.filter(t => now - t.timestamp < 6000));
    }, 1000);
    return () => clearInterval(timer);
  }, [notificationToasts.length]);

  // Auto-dismiss new booking banner after 15 seconds
  useEffect(() => {
    if (!newBookingBanner?.show) return;
    const timer = setTimeout(() => {
      setNewBookingBanner(prev => prev ? { ...prev, show: false } : null);
    }, 15000);
    return () => clearTimeout(timer);
  }, [newBookingBanner?.show]);

  function dismissToast(toastId: string) {
    setNotificationToasts(prev => prev.filter(t => t.id !== toastId));
  }

  function dismissBanner() {
    setNewBookingBanner(prev => prev ? { ...prev, show: false } : null);
  }

  const greeting = useMemo(() => formatGreeting(hour, user.name || user.email), [hour, user.name, user.email]);

  const roleMeta = useMemo(() => {
    const isAdmin = user.role === "admin";
    return {
      badgeClass: isAdmin
        ? "bg-gradient-to-r from-slate-800 to-slate-950 text-white border-slate-700 shadow-slate-900/25"
        : "bg-gradient-to-r from-blue-600 to-indigo-700 text-white border-blue-500 shadow-blue-600/25",
      starClass: isAdmin
        ? "bg-gradient-to-br from-amber-400 to-amber-600 text-white shadow-amber-500/40"
        : "bg-gradient-to-br from-amber-400 to-amber-600 text-white shadow-amber-500/40",
      label: isAdmin ? "ADMIN" : "DISZPÉCSER",
      accessLevel: isAdmin ? 10 : 8,
      avatarClass: isAdmin
        ? "bg-gradient-to-br from-slate-700 via-slate-800 to-slate-950 shadow-slate-900/40 text-white"
        : "bg-gradient-to-br from-blue-500 via-blue-600 to-indigo-700 shadow-blue-700/40 text-white",
    };
  }, [user.role]);

  const navItems: SidebarNavItem[] = useMemo(
    () => [
      {
        id: "dashboard",
        label: "Irányítópult",
        subtitle: "Áttekintés",
        icon: (
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.7} className="w-5 h-5">
            <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 3v11.25A2.25 2.25 0 006 16.5h2.25M3.75 3h-1.5m1.5 0h16.5m0 0h1.5m-1.5 0v11.25A2.25 2.25 0 0118 16.5h-2.25m-7.5 0h7.5m-7.5 0l-1 3m8.5-3l1 3m0 0l.5 1.5m-.5-1.5h-9.5m0 0l-.5 1.5M9 11.25v1.5M12 9v3.75m3-6v6" />
          </svg>
        ),
      },
      {
        id: "calendar",
        label: "Naptár & Menetrend",
        subtitle: "Foglalások naptárban",
        icon: <CalendarIcon className="w-5 h-5" />,
        accent: "from-blue-500 to-indigo-600",
      },
      {
        id: "driver-schedule",
        label: "Beosztás naptár",
        subtitle: "Szabadnap · szabadság · különjárat",
        icon: <CalendarRange className="w-5 h-5" />,
        accent: "from-violet-500 to-fuchsia-600",
      },
      {
        id: "bookings",
        label: "Foglalások",
        subtitle: "Összes rendelés",
        icon: <ListChecks className="w-5 h-5" />,
        badge: pendingCount > 0 ? pendingCount : undefined,
      },
      {
        id: "web-bookings",
        label: "Weboldal foglalások",
        subtitle: "Árajánlat · autóbérlés",
        icon: <Globe className="w-5 h-5" />,
        accent: "from-amber-400 to-yellow-500",
      },
      {
        id: "notifications",
        label: "Értesítések",
        subtitle: "Rendszeresemények",
        icon: <Bell className="w-5 h-5" />,
        badge: unreadBookingCount + unreadModificationCount > 0
          ? unreadBookingCount + unreadModificationCount
          : undefined,
        accent: "from-amber-400 to-orange-500",
      },
      {
        id: "feedback",
        label: "Visszajelzések",
        subtitle: "Utasok véleménye",
        icon: <MessageSquareText className="w-5 h-5" />,
        accent: "from-emerald-400 to-teal-500",
      },
      {
        id: "error-reports",
        label: "Hibabejelentés",
        subtitle: "Saját hibajegyek",
        icon: <Bug className="w-5 h-5" />,
        accent: "from-rose-400 to-red-500",
      },
      {
        id: "vehicles",
        label: "Járművek",
        subtitle: "Flotta kezelés",
        icon: <CarFront className="w-5 h-5" />,
      },
      {
        id: "drivers",
        label: "Sofőrök",
        subtitle: "Munkatársak kezelése",
        icon: <UserCircle2 className="w-5 h-5" />,
      },
      // Csak adminnak (a diszpécserek – pl. Rebeka, András – nem látják); az oldal és az API is ellenőrzi.
      ...(user.role === "admin"
        ? [
            {
              id: "driver-app" as NavItemId,
              label: "Sofőr applikáció",
              subtitle: "Csak admin · Sofőr app",
              icon: <Smartphone className="w-5 h-5" />,
              accent: "from-emerald-500 to-teal-600",
            },
          ]
        : []),
      {
        id: "clients",
        label: "Ügyfelek",
        subtitle: "Partnercégek",
        icon: <Users2 className="w-5 h-5" />,
      },
      {
        id: "routes",
        label: "Útvonalak",
        subtitle: "Mentett útvonalak",
        icon: <MapPin className="w-5 h-5" />,
        locked: true,
      },
      {
        id: "reports",
        label: "Jelentések",
        subtitle: "Statisztikák",
        icon: <FileBarChart className="w-5 h-5" />,
        locked: true,
      },
      {
        id: "ride-groups",
        label: "Összeültetés",
        subtitle: "Közös fuvarok",
        icon: <Link2 className="w-5 h-5" />,
        accent: "from-indigo-500 to-violet-600",
      },
      {
        id: "advance-bookings",
        label: "Előre felvett utak",
        subtitle: "Menetrend felvitele",
        icon: <CalendarPlus className="w-5 h-5" />,
        accent: "from-blue-500 to-indigo-600",
      },
      {
        id: "documentation",
        label: "Dokumentáció",
        subtitle: "Használati útmutató",
        icon: <BookOpen className="w-5 h-5" />,
      },
      {
        id: "settings",
        label: "Beállítások",
        subtitle: "Profil & rendszer",
        icon: <Settings className="w-5 h-5" />,
      },
    ],
    [pendingCount, unreadBookingCount, unreadModificationCount, user.role]
  );

  const transformedBookings: DemoBooking[] = useMemo(() => {
    return realBookings.map((b) => {
      const parts = b.pickupDate.split("-");
      const y = parseInt(parts[0], 10);
      const m = parseInt(parts[1], 10) - 1;
      const d = parseInt(parts[2], 10);
      const partnerMeta = resolvePartnerMeta(b);
      return {
        id: b._id,
        day: d,
        month: m,
        year: y,
        time: b.pickupTime,
        client:
          b.advanceEntry && (!b.travelerName || b.travelerName === "Nincs megadva")
            ? `${b.companyName || "Előre felvett út"} · ${b.travelers} fő`
            : b.travelerName + (b.companyName ? ` · ${b.companyName}` : ""),
        travelerLabel:
          b.advanceEntry && (!b.travelerName || b.travelerName === "Nincs megadva")
            ? `${b.travelers} fő`
            : b.travelerName,
        driver: b.assignedDriverName || undefined,
        assignedVehicle: b.assignedVehicleName || undefined,
        route: b.fromAddress + " → " + b.toAddress,
        routeLabel: displayRouteLabel(b) || undefined,
        addressIssue:
          (b.status === "pending" || b.status === "modified" || b.status === "confirmed") &&
          (b.addressRequest?.status === "active" || incompleteAddressFields(b).length > 0),
        vehicle: b.assignedVehicleName || "Hozzárendelés függőben",
        pax: b.travelers,
        status: b.status,
        category: b.category,
        partnerMeta,
        webLabel: b.portal === "weboldal" ? webKindLabel(b) : undefined,
        webStage: b.portal === "weboldal" ? webStageLabel(b) : undefined,
        companyName: b.companyName,
        advance: b.advanceEntry === true,
        addedBy: b.advanceEntry ? b.createdByName || b.createdBy : undefined,
        price: b.price,
        priceCurrency: b.priceCurrency,
        createdAt: b.createdAt,
        rideGroupId: b.rideGroupId,
        rideGroupCode: b.rideGroupCode,
        rideGroupKind: b.rideGroupKind,
        rideGroupOrder: b.rideGroupOrder,
        rideGroupSize: b.rideGroupSize,
        isTest: b.isTest === true,
      };
    });
  }, [realBookings]);

  const monthBookings = useMemo(() => {
    const y = cursorDate.getFullYear();
    const m = cursorDate.getMonth();
    const map = new Map<string, DemoBooking[]>();
    for (const b of transformedBookings) {
      if (b.year !== y || b.month !== m) continue;
      const key = `${y}-${m}-${b.day}`;
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(b);
    }
    // Egy napon belül időrendben (a naptár cellájában és a felugró listában is).
    for (const list of map.values()) list.sort(compareByPickupTime);
    return map;
  }, [transformedBookings, cursorDate]);

  const realBookingsAll = realBookings;
  const stats = useMemo(() => {
    const realBookings = realBookingsAll.filter((b) => !b.isTest);
    const todayStr = todayString();
    const todayBookings = realBookings.filter((b) => b.pickupDate === todayStr);
    const confirmed = realBookings.filter((b) => b.status === "confirmed" || b.status === "in-progress").length;
    const pending = realBookings.filter((b) => b.status === "pending" || b.status === "modified").length;
    const revenue = realBookings
      .filter((b) => b.price && (b.status === "confirmed" || b.status === "in-progress" || b.status === "completed"))
      .reduce((s, b) => s + (b.price || 0), 0);
    return {
      today: todayBookings.length,
      confirmed,
      pending,
      revenue,
      inProgress: realBookings.filter((b) => b.status === "in-progress").length,
    };
  }, [realBookingsAll]);

  const calendarCells = useMemo(() => {
    const y = cursorDate.getFullYear();
    const m = cursorDate.getMonth();
    const firstOfMonth = new Date(y, m, 1);
    const firstWeekday = firstOfMonth.getDay();
    const daysInMonth = new Date(y, m + 1, 0).getDate();
    const daysInPrev = new Date(y, m, 0).getDate();

    const cells: { day: number; month: number; year: number; inMonth: boolean; key: string }[] = [];
    const startOffset = (firstWeekday + 6) % 7;
    for (let i = startOffset - 1; i >= 0; i--) {
      const d = daysInPrev - i;
      const date = new Date(y, m - 1, d);
      cells.push({
        day: d, month: date.getMonth(), year: date.getFullYear(), inMonth: false,
        key: `${date.getFullYear()}-${date.getMonth()}-${d}`,
      });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      cells.push({ day: d, month: m, year: y, inMonth: true, key: `${y}-${m}-${d}` });
    }
    while (cells.length % 7 !== 0) {
      const nextD = cells.length - (startOffset + daysInMonth) + 1;
      const date = new Date(y, m + 1, nextD);
      cells.push({
        day: nextD, month: date.getMonth(), year: date.getFullYear(), inMonth: false,
        key: `${date.getFullYear()}-${date.getMonth()}-${nextD}`,
      });
    }
    return cells;
  }, [cursorDate]);

  const selectedBookings = useMemo(() => monthBookings.get(selectedDateKey) || [], [monthBookings, selectedDateKey]);
  const selectedDateParts = selectedDateKey.split("-").map(Number);
  const selectedDateObj = new Date(selectedDateParts[0], selectedDateParts[1], selectedDateParts[2]);
  const isSelectedToday =
    selectedDateParts[0] === today.getFullYear() &&
    selectedDateParts[1] === today.getMonth() &&
    selectedDateParts[2] === today.getDate();

  async function fetchNotifications(showLoading = false, history = false) {
    if (showLoading) setNotifLoading(true);
    try {
      const since = lastPollTimestamp.current || Date.now() - 60_000;
      const res = await fetch(`/api/notifications?since=${since}${history ? "&history=1" : ""}`, { credentials: "include" });
      if (res.ok) {
        const data: NotificationsResponse = await res.json();
        const firstLoad = isFirstLoad.current;
        setPendingCount(data.pendingCount);
        setRecentBookings(data.recentBookings || []);
        const modifications = data.partnerModifications || [];
        const events = data.notifications || [];
        if (events.length > 0) {
          setNotificationEvents((current) => {
            const merged = [...events, ...current];
            return Array.from(new Map(merged.map((item) => [item.id, item])).values())
              .sort((a, b) => b.timestamp - a.timestamp)
              .slice(0, 200);
          });
        }
        setPartnerModifications((current) => {
          const merged = [...modifications, ...current];
          return Array.from(new Map(merged.map((item) => [item.id, item])).values())
            .sort((a, b) => b.updatedAt - a.updatedAt)
            .slice(0, 20);
        });
        // Keep a short overlap between polls so an update written during a request
        // cannot disappear between two polling windows; event IDs deduplicate it.
        lastPollTimestamp.current = Date.now() - 5_000;

        const newBookingEvents = events.filter((event) => event.type === "new_booking");
        const currentIds = new Set(newBookingEvents.map((event) => event.bookingId));

        if (firstLoad || history) {
          lastSeenBookingIds.current = currentIds;
        } else {
          const newBookings = newBookingEvents
            .filter((event) => !lastSeenBookingIds.current.has(event.bookingId))
            .map((event) => ({
              _id: event.bookingId,
              bookingCode: event.bookingCode,
              travelerName: event.travelerName,
              companyName: event.companyName,
              pickupDate: event.pickupDate,
              pickupTime: event.pickupTime,
              status: "pending" as BookingStatus,
              category: "partner" as BookingCategory,
              createdAt: event.timestamp,
            }));
          if (newBookings.length > 0) {

            const newToasts: NotificationToast[] = newBookings.map(b => ({
              id: `toast-${b._id}-${Date.now()}`,
              type: 'new_booking' as const,
              title: 'Új foglalás érkezett!',
              message: `${b.travelerName}${b.companyName ? ` (${b.companyName})` : ''} — ${b.pickupDate} ${b.pickupTime}`,
              bookingId: b._id,
              timestamp: Date.now(),
            }));
            setNotificationToasts(prev => [...newToasts, ...prev].slice(0, 10));
            setUnreadBookingCount((count) => count + newBookings.filter((booking) => {
              return !Array.from(readNotificationIds.current).some((id) => id.startsWith(`${booking._id}-`));
            }).length);

            setNewBookingBanner({ bookings: newBookings, show: true });
          }
          lastSeenBookingIds.current = currentIds;
        }

        const newModifications = modifications.filter(
          (item) => !lastSeenModificationIds.current.has(item.id)
        );
        if (firstLoad || history) {
          lastSeenModificationIds.current = new Set(modifications.map((item) => item.id));
        } else if (newModifications.length > 0) {
          setUnreadModificationCount((count) => count + newModifications.filter(
            (item) => !readNotificationIds.current.has(item.id)
          ).length);
          const newToasts: NotificationToast[] = newModifications.map((item) => ({
            id: `toast-${item.id}`,
            type: "booking_modified",
            title: "Foglalás módosult",
            message: `#${item.bookingCode} · ${item.travelerName} — ${item.changes
              .map((change) => formatModificationChange(change))
              .join(", ") || item.message}`,
            bookingId: item.bookingId,
            timestamp: Date.now(),
          }));
          setNotificationToasts((current) => [...newToasts, ...current].slice(0, 10));
          lastSeenModificationIds.current = new Set([
            ...lastSeenModificationIds.current,
            ...modifications.map((item) => item.id),
          ]);
        }
        isFirstLoad.current = false;
      }
    } catch {}
    if (showLoading) setNotifLoading(false);
  }

  async function fetchBookings() {
    setBookingsLoading(true);
    try {
      const res = await fetch("/api/bookings", { credentials: "include" });
      if (res.ok) {
        const data = await res.json();
        setRealBookings(data.bookings || []);
        if (data.meta) {
          setBookingsMeta(data.meta);
          if (typeof data.meta.pendingCount === "number") {
            setPendingCount(data.meta.pendingCount);
          }
        }
      }
    } catch {}
    setBookingsLoading(false);
  }

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void fetchBookings();
      void fetchNotifications();
    }, 0);

    const notifTimer = setInterval(() => fetchNotifications(false), 30_000);
    const bookingTimer = setInterval(() => fetchBookings(), 60_000);

    return () => {
      clearTimeout(timer);
      clearInterval(notifTimer);
      clearInterval(bookingTimer);
    };
  }, []);

  function gotoMonth(offset: number) {
    changeCursorMonth(new Date(cursorDate.getFullYear(), cursorDate.getMonth() + offset, 1));
  }
  function gotoToday() {
    changeCursorMonth(new Date(today.getFullYear(), today.getMonth(), 1));
    setSelectedDateKey(`${today.getFullYear()}-${today.getMonth()}-${today.getDate()}`);
  }

  function scrollToCalendar() {
    const el = document.querySelector('[data-calendar-section="true"]');
    if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function openSelectedDay(dayKey: string, cell?: { inMonth: boolean; year: number; month: number }) {
    setSelectedDateKey(dayKey);
    if (cell && !cell.inMonth) {
      changeCursorMonth(new Date(cell.year, cell.month, 1));
    }
    setPopoverKey(null);
    setActive("dashboard");
    window.setTimeout(() => {
      const el = document.querySelector('[data-selected-day-section="true"]');
      el?.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 50);
  }

  function toggleNotifications() {
    const willOpen = !showNotificationsDropdown;
    setShowNotificationsDropdown(willOpen);
    if (willOpen) {
      fetchNotifications(true, true);
    }
  }

  function markNotificationRead(notificationId: string, type?: NotificationEvent["type"]) {
    if (!notificationId || readNotificationIds.current.has(notificationId)) return;
    readNotificationIds.current.add(notificationId);
    try {
      window.localStorage.setItem(
        "dispatcher-read-notification-ids",
        JSON.stringify(Array.from(readNotificationIds.current).slice(-500))
      );
    } catch {}
    if (type === "new_booking") {
      setUnreadBookingCount((count) => Math.max(0, count - 1));
    } else if (type === "booking_modified") {
      setUnreadModificationCount((count) => Math.max(0, count - 1));
    }
  }

  function markBookingNotificationsRead(bookingId: string) {
    const matching = notificationEvents.filter((event) => event.bookingId === bookingId);
    matching.forEach((event) => markNotificationRead(event.id, event.type));
  }

  function openNotificationsPage() {
    setActive("notifications");
    void fetchNotifications(true, true);
  }

  async function handleLogout() {
    try { await fetch("/api/auth/logout", { method: "POST" }); } catch {}
    router.replace("/login");
  }

  async function handleDeleteAllBookings() {
    setDeleteAllModal("deleting");
    setDeleteAllError(null);
    try {
      const res = await fetch("/api/bookings/delete-all", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ confirm: "TOROL_MINDEN_FOGLALAST" }),
      });
      const data = await res.json();
      if (!res.ok) {
        setDeleteAllError(data.error || "Ismeretlen hiba");
        setDeleteAllModal("confirm2");
        return;
      }
      setDeleteAllResult({ deletedCount: data.deletedCount });
      setDeleteAllModal("done");
      // Frissítjük a lokális state-et
      setRealBookings([]);
      setBookingsMeta({ pendingCount: 0, totalCount: 0 });
      setPendingCount(0);
      setRecentBookings([]);
      setNotificationToasts([]);
      setNewBookingBanner(null);
      setShowNotificationsDropdown(false);
      lastSeenBookingIds.current = new Set();
    } catch (err) {
      setDeleteAllError("Hálózati hiba a törlés közben.");
      setDeleteAllModal("confirm2");
    }
  }

  function closeDeleteAllModal() {
    setDeleteAllModal("closed");
    setDeleteAllConfirmText("");
    setDeleteAllResult(null);
    setDeleteAllError(null);
  }

  function openBooking(bookingId: string) {
    router.push(`/bookings/${bookingId}`);
  }

  function markAsViewed(bookingId: string) {
    setViewedBookingIds(prev => new Set([...prev, bookingId]));
  }

  function isNewBooking(b: { id?: string; _id?: string; status: BookingStatus; createdAt?: number }) {
    const id = b.id || b._id;
    if (id && viewedBookingIds.has(id)) return false;
    if (b.status !== "pending") return false;
    if (!b.createdAt) return false;
    return renderNow - b.createdAt < 24 * 60 * 60 * 1000;
  }

  const unreadNotificationTotal = unreadBookingCount + unreadModificationCount;

  function openNavItem(id: NavItemId) {
    if (id === "vehicles") return router.push("/vehicles");
    if (id === "drivers") return router.push("/drivers");
    if (id === "bookings") return router.push("/bookings");
    if (id === "advance-bookings") return router.push("/advance-bookings");
    if (id === "ride-groups") return router.push("/ride-groups");
    if (id === "driver-app") return router.push("/driver-app");
    if (id === "web-bookings") return router.push("/web-bookings");
    if (id === "driver-schedule") return router.push("/driver-schedule");
    if (id === "notifications") return openNotificationsPage();
    setActive(id);
  }

  const searchPages: SearchPage[] = useMemo(() => {
    const extraKeywords: Partial<Record<NavItemId, string[]>> = {
      dashboard: ["főoldal", "kezdőlap", "áttekintés", "home"],
      calendar: ["naptár", "menetrend", "hónap", "naptar"],
      bookings: ["foglalás", "lista", "rendelés", "utak"],
      notifications: ["értesítés", "csengő", "esemény"],
      feedback: ["visszajelzés", "vélemény", "értékelés", "feedback"],
      "error-reports": ["hiba", "hibajegy", "bejelentés", "bug"],
      vehicles: ["jármű", "flotta", "autó", "kocsi", "rendszám"],
      drivers: ["sofőr", "munkatárs", "driver", "gépjárművezető"],
      clients: ["ügyfél", "partner", "cég", "partnercég"],
      "advance-bookings": ["előre", "felvett", "menetrend felvitele", "tömeges"],
      "driver-app": ["sofőr app", "sofőr applikáció", "alkalmazás", "telefon", "belépés"],
      "driver-schedule": ["beosztás", "szabadnap", "szabadság", "különjárat", "chengtou", "munkásszállítás", "busz"],
      "ride-groups": ["összeültetés", "közös fuvar", "összekötés", "utak összekötése", "egy autóban", "csoport"],
      documentation: ["dokumentáció", "súgó", "útmutató", "segítség", "help"],
      settings: ["beállítás", "profil", "jelszó", "fiók"],
    };
    const items: SearchPage[] = navItems
      .filter((n) => !n.locked)
      .map((n) => ({
        id: n.id,
        label: n.label,
        subtitle: n.subtitle,
        keywords: extraKeywords[n.id],
        icon: n.icon,
        onSelect: () => openNavItem(n.id),
      }));
    items.unshift({
      id: "new-booking",
      label: "Új foglalás",
      subtitle: "Foglalás rögzítése",
      keywords: ["létrehozás", "új út", "felvétel", "hozzáadás"],
      icon: <PlusCircle className="w-4 h-4" />,
      onSelect: () => router.push("/bookings/new"),
    });
    return items;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [navItems, router]);


  const renderSelectedDayCard = (extraClass: string, bodyMaxH?: string, compactList = compactDay) => (
    <div className={`${extraClass} rounded-3xl bg-white shadow-xl shadow-slate-900/[0.04] border border-slate-200/80 overflow-hidden`}>
      <div className={`${compactDay ? "px-3 py-2 gap-2" : "px-6 py-5 gap-3"} border-b border-slate-200/80 bg-gradient-to-r from-white via-slate-50/70 to-blue-50/40 flex flex-wrap items-center justify-between`}>
        <div>
          {!compactDay && (
            <div className="text-[10px] font-black tracking-[0.22em] uppercase text-slate-400 mb-0.5">Kiválasztott nap</div>
          )}
          <h3 className={`font-serif ${compactDay ? "text-[15px] gap-2" : "text-[22px] gap-3"} font-bold tracking-tight text-slate-900 flex flex-wrap items-center gap-y-1`}>
            {isSelectedToday && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-gradient-to-r from-blue-600 to-indigo-700 text-white text-[10px] font-black tracking-widest uppercase shadow shadow-blue-600/30">
                Ma
              </span>
            )}
            <span className="whitespace-nowrap">
              {selectedDateObj.toLocaleDateString("hu-HU", { month: "long", day: "numeric", year: "numeric" })} ·{" "}
              <span className="text-slate-500">{HUN_WEEKDAYS_LONG[selectedDateObj.getDay()]}</span>
            </span>
          </h3>
        </div>
        <div className={`flex flex-wrap items-center [&>*]:whitespace-nowrap ${compactDay ? "gap-1.5 [&>*]:!px-2 [&>*]:!py-1 [&>*]:!text-[9.5px] [&>*]:!tracking-wider [&>*]:!shadow-none" : "gap-2"}`}>
          <div className="px-3 py-1.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-bold text-slate-600 flex items-center gap-1.5">
            <CalendarCheck className="w-3.5 h-3.5 text-blue-600" />
            {selectedBookings.length} foglalás
          </div>
          {selectedBookings.length >= 2 && (
            <button
              onClick={() =>
                router.push(`/ride-groups/new?date=${dateKeyOf(selectedDateParts[0], selectedDateParts[1], selectedDateParts[2])}`)
              }
              className="px-3.5 py-2 rounded-xl border border-indigo-200 bg-indigo-50 text-indigo-700 text-[11px] font-black tracking-widest uppercase hover:bg-indigo-100 hover:-translate-y-0.5 transition flex items-center gap-1.5"
            >
              <Link2 className="w-3.5 h-3.5" />
              Összeültetés
            </button>
          )}
          <button
            onClick={() => router.push("/bookings/new")}
            className="px-3.5 py-2 rounded-xl bg-gradient-to-r from-slate-900 to-slate-800 text-white text-[11px] font-black tracking-widest uppercase shadow-lg shadow-slate-900/25 hover:-translate-y-0.5 transition flex items-center gap-1.5"
          >
            <PlusCircle className="w-3.5 h-3.5" />
            Új foglalás erre a napra
          </button>
        </div>
      </div>
      <div key={selectedDateKey} className={`p-2 ${bodyMaxH ?? (compactDay ? "max-h-[calc(100vh-140px)]" : "max-h-[460px]")} overflow-y-auto cal-day-in`}>
        {selectedBookings.length === 0 ? (
          <div className="py-16 px-8 flex flex-col items-center justify-center text-center">
            <div className="w-20 h-20 rounded-[28px] bg-gradient-to-br from-slate-50 to-slate-100 border border-slate-200 flex items-center justify-center mb-4 shadow-inner">
              <CalendarIcon className="w-10 h-10 text-slate-300" strokeWidth={1.4} />
            </div>
            <div className="font-serif text-xl font-bold text-slate-700 mb-1">Nincs foglalás ezen a napon</div>
              <div className="text-sm text-slate-500 mb-4 max-w-sm">Kattints az &quot;Erre a napra&quot; gombra új foglalás létrehozásához, vagy válaszd ki egy másik napot a naptárból.</div>
          </div>
        ) : (
          compactList ? (
          <ul className="p-2 space-y-1.5">
            {selectedBookings.map((b) => (
              <li
                key={b.id}
                onClick={() => { markAsViewed(b.id); openBooking(b.id); }}
                className="relative flex cursor-pointer items-center gap-2.5 overflow-hidden rounded-xl border border-slate-200 bg-white py-2 pl-4 pr-3 transition-all hover:border-slate-300 hover:shadow-md"
              >
                <div className={`absolute left-0 top-0 bottom-0 w-1.5 bg-gradient-to-b ${tileGradient(b)}`} />
                {/* Arial: egyszerű számjegyek (a mono betű kitöltött/áthúzott 0-ja helyett), hogy ne lehessen benézni. */}
                <span
                  className="shrink-0 w-[46px] text-[16px] font-bold tabular-nums text-slate-900"
                  style={{ fontFamily: "Arial, Helvetica, sans-serif" }}
                >
                  {b.time}
                </span>
                <span className={`shrink-0 inline-flex items-center rounded-md bg-gradient-to-r ${tileGradient(b)} px-2 py-0.5 text-[9.5px] font-black uppercase tracking-wider text-white shadow-sm`}>
                  {tileLabel(b)}
                </span>
                {b.routeLabel && (
                  <span className="shrink-0 rounded bg-slate-800 px-1.5 py-[1px] text-[10px] font-black text-white">{b.routeLabel}</span>
                )}
                <span className="shrink-0 text-[12px] font-bold text-slate-700">{b.assignedVehicle || "–"}</span>
                <span className="min-w-0 truncate text-[12.5px] font-bold text-slate-900">{b.driver || <span className="italic font-semibold text-slate-400">nincs sofőr</span>}</span>
              </li>
            ))}
          </ul>
          ) : (
          <ul className="p-4 space-y-3">
            {selectedBookings.map((b) => {
              const s = statusColor(b.status);
              const isNewBadge = isNewBooking(b);
              return (
                <li
                  key={b.id}
                  className="group relative rounded-2xl border border-slate-200 bg-white hover:shadow-lg hover:border-slate-300 transition-all p-4 overflow-hidden"
                >
                  <div className={`absolute left-0 top-0 bottom-0 w-1.5 bg-gradient-to-b ${tileGradient(b)}`} />
                  <div className="flex items-start gap-4 pl-2">
                    {/* Időpont: sima fekete szöveg, színes négyzet nélkül — így mindig jól olvasható */}
                    <div className="shrink-0 w-16 pt-0.5 flex flex-col items-center gap-1">
                      <span className="font-mono font-black text-[18px] leading-none tracking-tight tabular-nums text-slate-900">{b.time}</span>
                      {isNewBadge && (
                        <span className="px-1 py-[1px] rounded bg-white text-blue-700 text-[8px] font-black shadow-sm border border-blue-200">
                          ÚJ
                        </span>
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 mb-1.5">
                        <span className="font-bold text-slate-900 truncate">{b.client}</span>
                        <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[9.5px] font-black tracking-wider uppercase ${s.chip}`}>
                          <span className={`w-1.5 h-1.5 rounded-full ${s.dot} ${b.status === "in-progress" ? "animate-pulse" : ""}`} />
                          {s.label}
                        </span>
                        <span className={`inline-flex items-center px-2 py-0.5 rounded-md bg-gradient-to-r ${tileGradient(b)} text-white text-[9.5px] font-black tracking-wider uppercase shadow-sm`}>
                          {tileLabel(b)}
                        </span>
                        <AddedByChip b={b} />
                        <RideGroupChip b={b} />
                        {isNewBadge && (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-blue-100 text-blue-700 border border-blue-200 text-[9.5px] font-black tracking-wider uppercase">
                            🔵 ÚJ
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-slate-600 font-medium">
                        <span className="inline-flex items-center gap-1.5">
                          <MapPin className="w-3.5 h-3.5 text-slate-400" />
                          {b.routeLabel && <span className="shrink-0 rounded bg-slate-800 px-1.5 py-[1px] text-[10px] font-black text-white">{b.routeLabel}</span>}
                                <span className="truncate max-w-[24rem]">{b.route}</span>
                        </span>
                        <span className="inline-flex items-center gap-1.5">
                          <CarFront className="w-3.5 h-3.5 text-slate-400" />
                          {b.vehicle}
                        </span>
                        <span className="inline-flex items-center gap-1.5">
                          <Users2 className="w-3.5 h-3.5 text-slate-400" />
                          {b.pax} fő
                        </span>
                      </div>
                    </div>
                    <div className="shrink-0 flex flex-col items-end gap-1.5">
                      {b.price !== undefined && (
                        <div className="font-black text-slate-900 text-lg tracking-tight tabular-nums">
                          {formatPrice(b.price, b.priceCurrency)}
                        </div>
                      )}
                      <div className="flex gap-1.5">
                        <button
                          onClick={() => { markAsViewed(b.id); openBooking(b.id); }}
                          className="px-3 py-1.5 rounded-xl border border-slate-200 text-[10.5px] font-bold text-slate-600 hover:bg-slate-50 transition"
                        >
                          Részletek
                        </button>
                        <button
                          onClick={() => { markAsViewed(b.id); openBooking(b.id); }}
                          className="px-3 py-1.5 rounded-xl bg-gradient-to-r from-slate-900 to-slate-800 text-white text-[10.5px] font-black tracking-wider uppercase shadow hover:-translate-y-0.5 transition"
                        >
                          Szerkesztés
                        </button>
                      </div>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
          )
        )}
      </div>
    </div>
  );

  return (
    <div className="min-h-screen text-slate-900 antialiased _dbg-grad-bg bg-gradient-to-br from-slate-50 via-blue-50/30 to-indigo-50/40">
      <div className="fixed inset-0 pointer-events-none overflow-hidden">
        <div className="absolute -top-40 -left-32 w-[32rem] h-[32rem] rounded-full bg-gradient-to-br from-blue-400/30 to-indigo-500/30 blur-3xl opacity-60" />
        <div className="absolute -bottom-40 -right-20 w-[36rem] h-[36rem] rounded-full bg-gradient-to-tr from-violet-400/20 via-fuchsia-400/10 to-rose-400/20 blur-3xl opacity-70" />
        <div className="absolute top-1/3 right-1/4 w-80 h-80 rounded-full bg-amber-300/10 blur-3xl" />
      </div>
      <div className="relative z-10 flex min-h-screen w-full">
        <aside
          className={`${sidebarCollapsed ? "w-[84px]" : "w-[292px]"} shrink-0 bg-white/85 backdrop-blur-2xl border-r border-slate-200/70 flex flex-col sticky top-0 h-screen overflow-hidden transition-[width] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]`}
        >
          {/* Logo */}
          <div className={`${sidebarCollapsed ? "px-0 pt-6 pb-5 flex justify-center" : "px-6 pt-6 pb-5"} border-b border-slate-200/70`}>
            {sidebarCollapsed ? (
              <button
                type="button"
                onClick={toggleSidebar}
                onMouseEnter={(e) => showRailTip(e, "Menü kinyitása", "⌘B / Ctrl+B")}
                onMouseLeave={() => setRailTip(null)}
                aria-label="Menü kinyitása"
                className="relative w-11 h-11 rounded-2xl bg-gradient-to-br from-blue-600 via-blue-700 to-indigo-800 shadow-lg shadow-blue-700/30 flex items-center justify-center ring-2 ring-white transition duration-200 ease-out hover:-translate-y-0.5 hover:shadow-xl active:scale-95"
              >
                <span className="text-white font-black text-lg tracking-tight">P</span>
                <div className="absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 rounded-full bg-gradient-to-br from-amber-400 to-amber-600 ring-2 ring-white" />
              </button>
            ) : (
            <div className="flex items-center gap-3.5 whitespace-nowrap">
              <div className="relative shrink-0 w-11 h-11 rounded-2xl bg-gradient-to-br from-blue-600 via-blue-700 to-indigo-800 shadow-lg shadow-blue-700/30 flex items-center justify-center ring-2 ring-white">
                <span className="text-white font-black text-lg tracking-tight">P</span>
                <div className="absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 rounded-full bg-gradient-to-br from-amber-400 to-amber-600 ring-2 ring-white" />
              </div>
              <div className="flex min-w-0 flex-1 flex-col leading-tight">
                <span className="truncate font-serif text-[15px] font-bold tracking-tight text-slate-900">Diszpécser Központ</span>
                <span className="truncate text-[10px] font-black tracking-[0.18em] text-slate-400 uppercase">Pannon Transfer</span>
              </div>
            </div>
            )}
          </div>

          {/* Szűrés / quick search */}
          <div className={sidebarCollapsed ? "hidden" : "px-5 pt-3 pb-1.5"} data-sidebar-search="true">
            <GlobalSearch bookings={realBookings} pages={searchPages} onRefresh={() => void fetchBookings()} />
          </div>
          {sidebarCollapsed && (
            <div className="pt-3 pb-1.5 flex justify-center">
              <button
                type="button"
                onClick={openSidebarSearch}
                onMouseEnter={(e) => showRailTip(e, "Keresés", "Foglalás, ügyfél, jármű…  ( / )")}
                onMouseLeave={() => setRailTip(null)}
                aria-label="Keresés"
                className="w-12 h-11 rounded-2xl border border-slate-200 bg-slate-50/80 text-slate-500 hover:text-slate-900 hover:bg-white hover:shadow-sm hover:border-slate-300 transition-all duration-200 ease-out active:scale-95 flex items-center justify-center"
              >
                <Search className="w-[18px] h-[18px]" />
              </button>
            </div>
          )}

          {/* Nav */}
          <nav
            onScroll={() => setRailTip(null)}
            className={`flex-1 overflow-y-auto overflow-x-hidden ${sidebarCollapsed ? "px-3.5" : "px-3"} pb-4 pt-1 scroll-smooth [scrollbar-width:thin]`}
          >
            {sidebarCollapsed ? (
              <div className="mx-auto mb-2 mt-1 h-px w-8 rounded-full bg-slate-200" />
            ) : (
              <div className="px-3 mb-1 whitespace-nowrap">
                <span className="text-[10px] font-black tracking-[0.22em] uppercase text-slate-400">Menü</span>
              </div>
            )}
            <ul className="space-y-1.5">
              {navItems.map((item) => {
                const isActive = active === item.id;
                return (
                  <li key={item.id}>
                    <button
                      onClick={() => {
                        setRailTip(null);
                        openNavItem(item.id);
                      }}
                      onMouseEnter={(e) => showRailTip(e, item.label, item.subtitle)}
                      onMouseLeave={() => setRailTip(null)}
                      onFocus={(e) => showRailTip(e, item.label, item.subtitle)}
                      onBlur={() => setRailTip(null)}
                      aria-label={sidebarCollapsed ? item.label : undefined}
                      title={sidebarCollapsed ? undefined : `${item.label} – ${item.subtitle}`}
                      className={`w-full flex items-center whitespace-nowrap ${sidebarCollapsed ? "justify-center gap-0 px-0" : "gap-3 px-3"} py-2.5 rounded-xl text-sm font-semibold transition-[background-color,box-shadow,color,scale] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-[0.98] group relative ${
                        isActive
                          ? "text-white"
                          : "text-slate-600 hover:bg-white hover:text-slate-900 hover:shadow-sm"
                      }`}
                    >
                      {isActive && (
                        <motion.span
                          layoutId="sidebar-active-pill"
                          transition={{ type: "spring", stiffness: 520, damping: 42, mass: 0.9 }}
                          className="absolute inset-0 rounded-xl bg-gradient-to-r from-slate-900 to-slate-800 shadow-lg shadow-slate-900/20 _dbg-grad-nav-active"
                        >
                          <span className={`absolute left-0 top-1/2 -translate-y-1/2 w-[3px] h-7 rounded-r-full bg-gradient-to-b ${item.accent || "from-blue-400 to-indigo-500"}`} />
                        </motion.span>
                      )}
                      <span className={`relative shrink-0 w-9 h-9 rounded-xl flex items-center justify-center transition duration-300 ease-out ${
                        isActive
                          ? "bg-white/15 text-white ring-1 ring-white/20"
                          : "bg-slate-100 text-slate-500 group-hover:bg-white group-hover:text-slate-700 ring-1 ring-slate-200/70 group-hover:ring-slate-200"
                      }`}>
                        {item.icon}
                        {sidebarCollapsed && item.badge !== undefined && (
                          <span className="absolute -top-1.5 -right-1.5 h-[18px] min-w-[18px] px-1 rounded-full text-[9px] font-black flex items-center justify-center bg-gradient-to-r from-blue-500 to-indigo-600 text-white ring-2 ring-white shadow-sm shadow-blue-500/30">
                            {item.badge}
                          </span>
                        )}
                      </span>
                      {!sidebarCollapsed && (<>
                      <span className="relative min-w-0 flex-1 text-left flex flex-col items-stretch leading-tight">
                        <span className={`truncate text-[13.5px] transition-colors duration-300 ${isActive ? "text-white" : ""}`}>{item.label}</span>
                        {item.subtitle && (
                          <span className={`truncate text-[10.5px] font-medium mt-0.5 transition-colors duration-300 ${isActive ? "text-slate-300" : "text-slate-400"}`}>{item.subtitle}</span>
                        )}
                      </span>
                      {item.locked && (
                        <div className="relative shrink-0 w-6 h-6 rounded-md bg-slate-100 flex items-center justify-center text-slate-400 group-hover:bg-amber-50 group-hover:text-amber-500 transition-colors">
                          <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                            <path strokeLinecap="round" strokeLinejoin="round" d="M16.5 10.5V6.75a4.5 4.5 0 10-9 0v3.75m-.75 11.25h10.5a2.25 2.25 0 002.25-2.25v-6.75a2.25 2.25 0 00-2.25-2.25H6.75a2.25 2.25 0 00-2.25 2.25v6.75a2.25 2.25 0 002.25 2.25z" />
                          </svg>
                        </div>
                      )}
                      {item.badge !== undefined && (
                        <span className={`relative shrink-0 h-5 min-w-[1.25rem] px-1.5 rounded-full text-[10px] font-black flex items-center justify-center transition-colors duration-300 ${
                          isActive
                            ? "bg-white text-slate-900"
                            : "bg-gradient-to-r from-blue-500 to-indigo-600 text-white shadow-sm shadow-blue-500/30"
                        }`}>
                          {item.badge}
                        </span>
                      )}
                      </>)}
                    </button>
                  </li>
                );
              })}
            </ul>
          </nav>

          {/* User block */}
          {sidebarCollapsed ? (
          <div className="py-3 border-t border-slate-200/80 bg-gradient-to-br from-slate-50/90 to-white/90 backdrop-blur-xl flex flex-col items-center gap-2.5">
            {user.requireTwoFactor && !user.twoFactorEnabled && (
              <button
                onClick={() => router.push("/two-factor")}
                onMouseEnter={(e) => showRailTip(e, "Kétfaktoros védelem bekapcsolása")}
                onMouseLeave={() => setRailTip(null)}
                aria-label="Kétfaktoros védelem bekapcsolása"
                className="w-9 h-9 rounded-xl bg-gradient-to-r from-amber-50 to-orange-50 border border-amber-200 text-amber-600 flex items-center justify-center hover:shadow-sm transition"
              >
                <ShieldAlert className="w-4 h-4" />
              </button>
            )}
            <div
              className="relative"
              onMouseEnter={(e) => showRailTip(e, user.name || user.email.split("@")[0], `${roleMeta.label} · ${user.email}`)}
              onMouseLeave={() => setRailTip(null)}
            >
              <div className={`w-10 h-10 rounded-2xl ring-2 ring-white shadow-md flex items-center justify-center font-black text-[13px] bg-gradient-to-br ${roleMeta.avatarClass}`}>
                {monogramOf(user.name || user.email)}
              </div>
              <div className={`absolute -bottom-0.5 -right-0.5 w-4 h-4 rounded-lg shadow-sm flex items-center justify-center ${roleMeta.starClass}`}>
                <Star className="w-2 h-2" fill="currentColor" strokeWidth={0} />
              </div>
            </div>
            <button
              onClick={handleLogout}
              onMouseEnter={(e) => showRailTip(e, "Kijelentkezés")}
              onMouseLeave={() => setRailTip(null)}
              aria-label="Kijelentkezés"
              className="w-8 h-8 rounded-xl border border-slate-200 bg-white text-slate-500 hover:text-rose-600 hover:border-rose-200 hover:bg-rose-50 transition-all flex items-center justify-center"
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className="w-4 h-4">
                <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 9V5.25A2.25 2.25 0 0013.5 3h-6a2.25 2.25 0 00-2.25 2.25v13.5A2.25 2.25 0 007.5 21h6a2.25 2.25 0 002.25-2.25V15M12 9l-3 3m0 0l3 3m-3-3h12.75" />
              </svg>
            </button>
          </div>
          ) : (
          <div className="px-4 py-3 border-t border-slate-200/80 bg-gradient-to-br from-slate-50/90 to-white/90 backdrop-blur-xl whitespace-nowrap">
            {user.requireTwoFactor && !user.twoFactorEnabled && (
              <button
                onClick={() => router.push("/two-factor")}
                className="w-full mb-3 px-3 py-2 rounded-xl bg-gradient-to-r from-amber-50 to-orange-50 border border-amber-200 text-amber-800 text-[11px] font-bold flex items-center gap-2 hover:shadow-sm transition"
              >
                <ShieldAlert className="w-3.5 h-3.5 shrink-0 text-amber-600" />
                Kétfaktoros védelem bekapcsolása
              </button>
            )}
            <div className="flex items-center gap-3">
              <div className="relative shrink-0">
                <div className={`w-10 h-10 rounded-2xl ring-2 ring-white shadow-md flex items-center justify-center font-black text-[13px] bg-gradient-to-br ${roleMeta.avatarClass}`}>
                  {monogramOf(user.name || user.email)}
                </div>
                <div className={`absolute -bottom-0.5 -right-0.5 w-4 h-4 rounded-lg shadow-sm flex items-center justify-center ${roleMeta.starClass}`}>
                  <Star className="w-2 h-2" fill="currentColor" strokeWidth={0} />
                </div>
              </div>
              <div className="flex-1 min-w-0">
                <div className="text-[13px] font-bold text-slate-900 truncate leading-tight">
                  {user.name || user.email.split("@")[0]}
                </div>
                <div className="flex items-center gap-2 mt-1 flex-wrap">
                  <span className={`inline-flex items-center gap-1 px-1.5 py-[1px] rounded-md text-[8.5px] font-black tracking-widest uppercase ring-1 ring-inset border ${roleMeta.badgeClass}`}>
                    <Star className="w-[10px] h-[10px]" fill="currentColor" strokeWidth={0} />
                    {roleMeta.label}
                  </span>
                  <span className="text-[10.5px] text-slate-500 font-medium truncate">{user.email}</span>
                </div>
              </div>
              <button
                onClick={handleLogout}
                title="Kijelentkezés"
                className="shrink-0 w-8 h-8 rounded-xl border border-slate-200 bg-white text-slate-500 hover:text-rose-600 hover:border-rose-200 hover:bg-rose-50 transition-all flex items-center justify-center"
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className="w-4 h-4">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 9V5.25A2.25 2.25 0 0013.5 3h-6a2.25 2.25 0 00-2.25 2.25v13.5A2.25 2.25 0 007.5 21h6a2.25 2.25 0 002.25-2.25V15M12 9l-3 3m0 0l3 3m-3-3h12.75" />
                </svg>
              </button>
            </div>
          </div>
          )}
        </aside>

        {/* Összecsukott menü: felirat a kijelölt ikon mellett */}
        {sidebarCollapsed && railTip && (
          <motion.div
            key={railTip.label}
            initial={{ opacity: 0, x: -6 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
            className="pointer-events-none fixed z-[90] -translate-y-1/2"
            style={{ top: railTip.top, left: railTip.left }}
          >
            <div className="relative rounded-xl bg-slate-900 px-3 py-2 shadow-xl shadow-slate-900/25 ring-1 ring-white/10 whitespace-nowrap">
              <span className="absolute -left-1 top-1/2 -translate-y-1/2 w-2.5 h-2.5 rotate-45 rounded-[2px] bg-slate-900" />
              <div className="relative text-[12.5px] font-bold text-white leading-tight">{railTip.label}</div>
              {railTip.subtitle && <div className="relative mt-0.5 text-[10.5px] font-medium text-slate-400 leading-tight">{railTip.subtitle}</div>}
            </div>
          </motion.div>
        )}

        {/* ========== MAIN ========== */}
        <main className="flex-1 min-w-0 flex flex-col h-screen overflow-hidden">
          {/* Top bar */}
          <header className="shrink-0 z-20 bg-white/70 backdrop-blur-2xl border-b border-slate-200/70 px-8 py-4">
            <div className="flex items-center justify-between gap-6">
              <div className="flex items-center gap-4 min-w-0">
              <button
                type="button"
                onClick={toggleSidebar}
                aria-label={sidebarCollapsed ? "Menü kinyitása" : "Menü összecsukása"}
                aria-expanded={!sidebarCollapsed}
                title={`${sidebarCollapsed ? "Menü kinyitása" : "Menü összecsukása"} (⌘B / Ctrl+B)`}
                className="group shrink-0 w-11 h-11 rounded-2xl bg-white border border-slate-200 text-slate-600 shadow-sm hover:text-slate-900 hover:border-slate-300 hover:shadow-md active:scale-95 transition-all duration-200 ease-out flex items-center justify-center"
              >
                <span className="relative block w-[18px] h-[14px]">
                  <span className="absolute left-0 top-0 h-[2px] w-full rounded-full bg-current transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]" />
                  <span
                    className={`absolute left-0 top-1/2 -translate-y-1/2 h-[2px] rounded-full bg-current transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                      sidebarCollapsed ? "w-full" : "w-[62%] group-hover:w-full"
                    }`}
                  />
                  <span
                    className={`absolute left-0 bottom-0 h-[2px] rounded-full bg-current transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                      sidebarCollapsed ? "w-full" : "w-[82%] group-hover:w-full"
                    }`}
                  />
                </span>
              </button>
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-xs font-bold text-slate-500">
                  <Home className="w-3.5 h-3.5" />
                  <span>Diszpécser Központ</span>
                  <ChevronRight className="w-3 h-3" />
                  <span className="text-slate-700">{navItems.find((n) => n.id === active)?.label}</span>
                </div>
                <h1 className="font-serif text-[26px] font-bold tracking-tight text-slate-900 mt-1 flex items-center gap-3">
                  {greeting}
                  <span className="px-2.5 py-1 rounded-lg text-[10px] font-black tracking-widest uppercase bg-gradient-to-r from-emerald-500/15 to-teal-500/15 text-emerald-700 ring-1 ring-emerald-500/20 border border-emerald-200/70">
                    {roleMeta.accessLevel} / 10 Jogosultság
                  </span>
                </h1>
              </div>
              </div>
              <div className="flex items-center gap-3">
                <div className="hidden md:flex items-center gap-2 px-4 py-2 rounded-2xl bg-white border border-slate-200 shadow-sm">
                  <Clock className="w-3.5 h-3.5 text-slate-400" />
                  <span className="text-xs font-mono font-bold text-slate-700 tabular-nums">
                    {today.toLocaleDateString("hu-HU", { year: "numeric", month: "2-digit", day: "2-digit" })}
                  </span>
                </div>
                <div className="relative" ref={notificationsRef}>
                  <button
                    onClick={toggleNotifications}
                    className={`relative w-10 h-10 rounded-2xl bg-white border border-slate-200 text-slate-600 hover:text-slate-900 hover:shadow-md transition-all flex items-center justify-center ${
                      unreadNotificationTotal > 0 ? "ring-2 ring-rose-200 ring-offset-1 animate-pulse" : ""
                    }`}
                  >
                    {notifLoading ? (
                      <Loader2 className="w-[18px] h-[18px] animate-spin" />
                    ) : (
                      <Bell className={`w-[18px] h-[18px] ${unreadNotificationTotal > 0 ? "animate-bounce text-rose-600" : ""}`} />
                    )}
                    {unreadNotificationTotal > 0 && (
                      <span className="absolute -top-1 -right-1 h-3 w-3 rounded-full bg-rose-500 ring-2 ring-white animate-ping" />
                    )}
                    {unreadNotificationTotal > 0 && (
                      <span className="absolute top-1 right-1.5 px-1.5 py-0.5 text-[9px] font-black rounded-full bg-rose-500 text-white ring-2 ring-white min-w-[1.1rem] flex items-center justify-center">
                        {unreadNotificationTotal > 99 ? "99+" : unreadNotificationTotal}
                      </span>
                    )}
                  </button>
                  {showNotificationsDropdown && (
                    <div className="absolute top-full right-0 mt-2 w-[420px] shadow-2xl border border-slate-200 rounded-2xl bg-white overflow-hidden z-50">
                      <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 bg-gradient-to-br from-slate-50 to-white">
                        <div className="flex items-center gap-2.5">
                          <span className="font-bold text-slate-900 text-[14px]">Értesítések</span>
                          {unreadNotificationTotal > 0 && (
                            <span className="h-5 min-w-[1.25rem] px-1.5 rounded-full text-[10px] font-black flex items-center justify-center bg-gradient-to-r from-rose-500 to-red-500 text-white shadow-sm">
                              {unreadNotificationTotal}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            onClick={() => fetchNotifications(true, true)}
                            className="px-2.5 py-1 rounded-lg text-[10.5px] font-bold text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition flex items-center gap-1"
                          >
                            <RefreshCw className={`w-3 h-3 ${notifLoading ? "animate-spin" : ""}`} />
                            Frissítés
                          </button>
                          <button
                            onClick={() => setShowNotificationsDropdown(false)}
                            className="w-7 h-7 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-600 transition flex items-center justify-center"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                      <div className="max-h-[420px] overflow-y-auto">
                        {notificationEvents.length === 0 ? (
                          <div className="py-14 px-8 flex flex-col items-center justify-center text-center">
                            <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-slate-50 to-slate-100 border border-slate-200 flex items-center justify-center mb-3">
                              <Bell className="w-7 h-7 text-slate-300" strokeWidth={1.5} />
                            </div>
                            <div className="font-bold text-sm text-slate-700 mb-1">Nincs új értesítés</div>
                            <div className="text-xs text-slate-500">Minden foglalás feldolgozva van.</div>
                          </div>
                        ) : (
                          <ul className="divide-y divide-slate-100">
                            {notificationEvents.slice(0, 30).map((event) => (
                              <li key={event.id}>
                                <button
                                  onClick={() => {
                                    router.push(`/bookings/${event.bookingId}`);
                                    setShowNotificationsDropdown(false);
                                  }}
                                  className="w-full text-left px-5 py-3.5 hover:bg-slate-50 transition flex items-start gap-3 group"
                                >
                                  <div className={`shrink-0 mt-0.5 w-9 h-9 rounded-xl shadow-sm flex items-center justify-center text-white ${
                                    event.type === "new_booking"
                                      ? "bg-gradient-to-br from-blue-500 to-indigo-600"
                                      : event.type === "booking_modified"
                                        ? "bg-gradient-to-br from-amber-500 to-orange-600"
                                        : event.type === "booking_cancelled"
                                          ? "bg-gradient-to-br from-rose-500 to-red-600"
                                        : event.type === "driver_acknowledged"
                                          ? "bg-gradient-to-br from-emerald-500 to-teal-600"
                                          : "bg-gradient-to-br from-slate-600 to-slate-800"
                                  }`}>
                                    {event.type === "new_booking" ? <PlusCircle className="w-4 h-4" /> : event.type === "booking_modified" ? <RefreshCw className="w-4 h-4" /> : event.type === "booking_cancelled" ? <XCircle className="w-4 h-4" /> : event.type === "driver_acknowledged" ? <CheckCircle2 className="w-4 h-4" /> : <Bell className="w-4 h-4" />}
                                  </div>
                                  <div className="flex-1 min-w-0">
                                    <div className="flex items-center gap-2 flex-wrap mb-0.5">
                                      <span className="font-mono text-[11px] font-black text-slate-600 bg-slate-100 px-1.5 py-0.5 rounded">
                                        {event.bookingCode}
                                      </span>
                                      <span className="font-black text-[13px] text-slate-900 truncate">{event.title}</span>
                                    </div>
                                    <div className="text-[11.5px] text-slate-700 font-semibold">
                                      {event.travelerName} · {event.pickupDate} {event.pickupTime}
                                    </div>
                                    <div className="mt-1 text-[10.5px] text-slate-600 leading-relaxed">
                                      {event.changes?.map(formatModificationChange).join(" · ") || event.message}
                                    </div>
                                  </div>
                                  <ChevronRight className="w-4 h-4 text-slate-300 group-hover:text-blue-600 shrink-0 mt-1.5 transition" />
                                </button>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                      <div className="border-t border-slate-200 px-5 py-3 bg-slate-50/50">
                        <button
                          onClick={() => {
                            openNotificationsPage();
                            setShowNotificationsDropdown(false);
                          }}
                          className="w-full text-center text-[12px] font-bold text-blue-600 hover:text-blue-700 transition py-1 rounded-lg hover:bg-blue-50"
                        >
                          Összes értesítés megtekintése →
                        </button>
                      </div>
                    </div>
                  )}
                </div>
                <button
                  onClick={() => router.push("/bookings")}
                  className="px-4 py-2.5 rounded-2xl bg-gradient-to-r from-blue-600 to-indigo-700 text-white text-xs font-black tracking-wider uppercase shadow-lg shadow-blue-600/30 hover:-translate-y-0.5 hover:shadow-xl hover:shadow-blue-600/40 transition-all flex items-center gap-2"
                >
                  <PlusCircle className="w-4 h-4" />
                  Új foglalás
                </button>
              </div>
            </div>
          </header>

          {/* New booking banner */}
          {newBookingBanner?.show && (
            <div
              className="shrink-0 relative overflow-hidden"
              style={{
                animation: 'slideDown 0.4s cubic-bezier(0.16, 1, 0.3, 1)',
              }}
            >
              <style>{`
                @keyframes slideDown {
                  from { transform: translateY(-100%); opacity: 0; }
                  to { transform: translateY(0); opacity: 1; }
                }
                @keyframes borderPulse {
                  0%, 100% { border-color: rgba(99, 102, 241, 0.5); }
                  50% { border-color: rgba(99, 102, 241, 1); }
                }
              `}</style>
              <div
                className="mx-4 mt-2 rounded-2xl bg-gradient-to-r from-blue-600 via-indigo-600 to-blue-700 text-white shadow-xl shadow-indigo-600/30 border-2 border-indigo-400"
                style={{ animation: 'borderPulse 2s ease-in-out infinite' }}
              >
                <div className="px-6 py-4 flex items-center gap-4">
                  <div className="shrink-0 w-12 h-12 rounded-2xl bg-white/20 backdrop-blur-sm flex items-center justify-center ring-2 ring-white/30">
                    <Bell className="w-6 h-6 text-white animate-bounce" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1">
                      <span className="text-lg font-black tracking-tight">Új foglalás érkezett!</span>
                      {newBookingBanner.bookings.length > 1 && (
                        <span className="px-2.5 py-0.5 rounded-full bg-white/20 text-xs font-black backdrop-blur-sm">
                          +{newBookingBanner.bookings.length} új
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-3">
                      {newBookingBanner.bookings.slice(0, 3).map((b) => (
                        <button
                          key={b._id}
                          onClick={() => {
                            markBookingNotificationsRead(b._id);
                            markAsViewed(b._id);
                            router.push(`/bookings/${b._id}`);
                            dismissBanner();
                          }}
                          className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 backdrop-blur-sm transition-all text-left group"
                        >
                          <span className="font-mono text-[11px] font-black text-white/80">{b.bookingCode}</span>
                          <span className="font-bold text-sm truncate max-w-[160px]">{b.travelerName}</span>
                          {b.companyName && <span className="text-xs text-white/70 truncate max-w-[100px]">({b.companyName})</span>}
                          <span className="text-xs font-mono font-bold text-white/90 bg-white/10 px-1.5 py-0.5 rounded">{b.pickupTime}</span>
                          <ChevronRight className="w-3.5 h-3.5 text-white/50 group-hover:text-white/90 transition" />
                        </button>
                      ))}
                      {newBookingBanner.bookings.length > 3 && (
                        <span className="text-xs font-bold text-white/70">+{newBookingBanner.bookings.length - 3} további...</span>
                      )}
                    </div>
                  </div>
                  <button
                    onClick={dismissBanner}
                    className="shrink-0 w-8 h-8 rounded-xl bg-white/10 hover:bg-white/25 flex items-center justify-center transition"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Content */}
          <div key={active} className="flex-1 px-8 py-6 pb-10 overflow-x-hidden view-enter">
            {active === "notifications" ? (
              <NotificationsView
                events={notificationEvents}
                loading={notifLoading}
                onRefresh={() => fetchNotifications(true)}
                onOpenBooking={(bookingId) => {
                  markBookingNotificationsRead(bookingId);
                  markAsViewed(bookingId);
                  router.push(`/bookings/${bookingId}`);
                }}
                onRead={markNotificationRead}
              />
            ) : active === "feedback" ? (
              <FeedbackView isAdmin={user.role === "admin"} defaultTestEmail={user.email} />
            ) : active === "error-reports" ? (
              <ErrorReportsView />
            ) : active === "clients" ? (
              <ClientsView bookings={realBookings} />
            ) : active === "documentation" ? (
              <DocumentationView />
            ) : active === "settings" ? (
              <SettingsView
                user={user}
                totalBookings={bookingsMeta.totalCount || realBookings.length}
                onDeleteAll={() => setDeleteAllModal("confirm1")}
              />
            ) : active === "calendar" ? (
              <div className="h-full flex items-start gap-4">
                <section className="flex-1 min-w-0 flex flex-col rounded-[2.5rem] bg-white shadow-xl shadow-slate-900/[0.04] border border-slate-200/80 min-h-[800px] overflow-hidden">
                  {/* Calendar toolbar */}
                  <div className={`px-6 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200/80 w-full bg-gradient-to-br from-slate-50/80 via-white to-blue-50/40 shrink-0`}>
                    <div className="flex items-center gap-4 w-full">
                      <div className="flex-1 min-w-0">
                        <div className="text-[10px] font-black tracking-[0.22em] uppercase text-slate-400 mb-0.5">Teljes képernyős naptár</div>
                        <h2 key={monthGridKey} className={`font-serif text-[28px] font-bold tracking-tight text-slate-900 leading-tight ${monthSlideDir !== "none" ? "cal-title-in" : ""}`}>
                          {HUN_MONTHS[cursorDate.getMonth()]} <span className="text-slate-400">{cursorDate.getFullYear()}</span>
                        </h2>
                      </div>
                      <div className="flex items-center gap-1.5 p-1 rounded-2xl bg-slate-100/80 border border-slate-200 shrink-0">
                        <button
                          onClick={() => gotoMonth(-1)}
                          className="w-9 h-9 rounded-xl hover:bg-white text-slate-600 hover:text-slate-900 flex items-center justify-center transition duration-200 ease-out shadow-sm hover:shadow active:scale-90"
                        >
                          <ChevronLeft className="w-[18px] h-[18px]" />
                        </button>
                        <button
                          onClick={gotoToday}
                          className="h-9 px-3.5 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-700 text-white text-[11px] font-black tracking-widest uppercase shadow-md shadow-blue-600/25 hover:-translate-y-0.5 hover:shadow-lg active:translate-y-0 active:scale-95 transition-all duration-200 ease-out"
                        >
                          Ma
                        </button>
                        <button
                          onClick={() => gotoMonth(1)}
                          className="w-9 h-9 rounded-xl hover:bg-white text-slate-600 hover:text-slate-900 flex items-center justify-center transition duration-200 ease-out shadow-sm hover:shadow active:scale-90"
                        >
                          <ChevronRight className="w-[18px] h-[18px]" />
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Weekday header */}
                  <div className="grid grid-cols-7 w-full min-w-0 bg-slate-50/60 border-b border-slate-200/80 shrink-0">
                    {(["Hétfő", "Kedd", "Szerda", "Csütörtök", "Péntek", "Szombat", "Vasárnap"] as const).map((d, i) => {
                      const weekend = i >= 5;
                      return (
                        <div key={d} className={`px-3 py-1.5 text-[11px] font-black tracking-[0.16em] uppercase text-center ${weekend ? "text-rose-500/80" : "text-slate-500"}`}>
                          {d}
                        </div>
                      );
                    })}
                  </div>

                  {/* Calendar grid (Full height) */}
                  <div key={monthGridKey} className={`flex-1 grid grid-cols-7 w-full min-w-0 overflow-y-auto ${monthSlideClass}`}>
                    {calendarCells.map((cell, idx) => {
                      const colIndex = idx % 7;
                      const isToday =
                        cell.inMonth &&
                        cell.day === today.getDate() &&
                        cell.month === today.getMonth() &&
                        cell.year === today.getFullYear();
                      const isSelected = cell.key === selectedDateKey;
                      const bookings = (cell.inMonth ? monthBookings.get(cell.key) : null) || [];
                      const weekend = new Date(cell.year, cell.month, cell.day).getDay() % 6 === 0;
                      return (
                        <div
                          key={cell.key}
                          onClick={() => {
                            if (!cell.inMonth) {
                              changeCursorMonth(new Date(cell.year, cell.month, 1));
                            }
                            // A nap a jobb oldali panelen nyílik meg, nem kell popover.
                            setSelectedDateKey(cell.key);
                          }}
                          onMouseLeave={() => {
                            setPopoverKey(null);
                          }}
                          className={`group relative min-h-[140px] p-2.5 text-left border-b border-r border-slate-200/70 transition-[background-color,box-shadow] duration-200 ease-out cursor-pointer flex flex-col ${
                            cell.inMonth ? "bg-white" : "bg-slate-50/40"
                          } ${isSelected ? "ring-2 ring-blue-500 ring-inset z-10 bg-blue-50/60" : "hover:bg-slate-50 active:bg-slate-100/80"}`}
                        >
                          {/* Corner: date number */}
                          <div className="flex items-center justify-between mb-2 shrink-0">
                            <span
                              className={`inline-flex items-center justify-center min-w-[1.9rem] h-7 px-2 rounded-full text-[12px] font-bold transition duration-200 ease-out group-active:scale-90 ${
                                isToday
                                  ? "bg-gradient-to-br from-blue-600 to-indigo-700 text-white shadow-md shadow-blue-600/30 ring-2 ring-blue-100"
                                  : cell.inMonth
                                  ? weekend
                                    ? "text-rose-600/80"
                                    : "text-slate-700 group-hover:bg-slate-100"
                                  : "text-slate-400 group-hover:text-slate-500"
                              }`}
                            >
                              {cell.day}
                            </span>
                            {bookings.length > 0 && (
                              <span
                                className={`select-none px-1.5 h-4 rounded-md text-[9px] font-black flex items-center justify-center transition ${
                                  bookings.some((b) => b.status === "pending" || b.status === "modified")
                                    ? "bg-blue-100 text-blue-700 border border-blue-200"
                                    : "bg-blue-50 text-blue-700 border border-blue-200"
                                } ${popoverKey === cell.key ? "ring-2 ring-blue-400 scale-105 shadow-md shadow-blue-500/20" : ""}`}
                              >
                                {bookings.length}
                              </span>
                            )}
                          </div>
                          {/* Bookings list */}
                          <div className="flex-1 space-y-1.5 overflow-hidden">
                            {bookings.slice(0, 3).map((b) => {
                              const isNewBadge = isNewBooking(b);
                              return (
                                <div
                                  key={b.id}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    markAsViewed(b.id);
                                    openBooking(b.id);
                                  }}
                                  title={b.advance && b.addedBy ? `${b.client} – Felvette: ${prettyActor(b.addedBy)}` : undefined}
                                  className={`relative pl-2.5 pr-2 pt-1.5 pb-1 rounded-lg text-[12px] leading-tight font-semibold bg-gradient-to-r ${tileGradient(b)} ${b.webLabel ? `web-booking-tile web-booking-tile--${b.status}` : ""} text-white shadow-sm cursor-pointer transition-[translate,scale,filter,box-shadow] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] hover:brightness-110 hover:-translate-y-px hover:shadow-md active:translate-y-0 active:scale-[0.97]`}
                                >
                                  {isNewBadge && (
                                    <span className="absolute -top-0.5 -left-0.5 px-1 py-[1px] rounded bg-white text-blue-700 text-[7px] font-black shadow-sm border border-blue-200">
                                      ÚJ
                                    </span>
                                  )}
                                  <CalendarTileBody b={b} />
                                </div>
                              );
                            })}
                            {bookings.length > 3 && (
                              <div className="text-[10px] font-bold text-slate-500 px-1">+{bookings.length - 3} további…</div>
                            )}
                          </div>
                          {/* CLICK POPOVER — portálban, a cella fölé (vagy ha ott nincs hely, alá) */}
                          {bookings.length > 0 && popoverKey === cell.key && popoverAnchor && (
                            <DayPopover
                              anchor={popoverAnchor}
                              colIndex={colIndex}
                              onMouseLeave={() => {
                                setPopoverKey(null);
                              }}
                            >
                                <div className="shrink-0 px-4 py-3 border-b border-slate-200/80 bg-gradient-to-r from-slate-50/80 via-white to-blue-50/40 flex items-center justify-between">
                                  <div>
                                    <div className="text-[9px] font-black tracking-[0.22em] uppercase text-slate-400 mb-0.5">
                                      {HUN_WEEKDAYS_LONG[new Date(cell.year, cell.month, cell.day).getDay()]}
                                    </div>
                                    <div className="font-serif text-[17px] font-bold tracking-tight text-slate-900">
                                      {new Date(cell.year, cell.month, cell.day).toLocaleDateString("hu-HU", { month: "long", day: "numeric", year: "numeric" })}
                                    </div>
                                  </div>
                                  <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-blue-50 border border-blue-200">
                                    <CalendarCheck className="w-3.5 h-3.5 text-blue-600" />
                                    <span className="text-[11px] font-black text-blue-700">{bookings.length} foglalás</span>
                                  </div>
                                </div>

                                <div className="min-h-0 max-h-[380px] overflow-y-auto overscroll-contain p-2 space-y-1.5">
                                  {[...bookings]
                                    .sort(compareByPickupTime)
                                    .map((b) => {
                                      const s = statusColor(b.status);
                                      const isNewBadge = isNewBooking(b);
                                      return (
                                        <div
                                          key={b.id}
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            markAsViewed(b.id);
                                            openBooking(b.id);
                                          }}
                                          className="group relative flex items-center gap-3 rounded-xl border border-slate-200/80 bg-white p-3 cursor-pointer hover:shadow-md hover:border-slate-300 hover:-translate-y-[1px] active:translate-y-0 active:scale-[0.99] transition-all duration-200 ease-out overflow-hidden"
                                        >
                                          <div className={`absolute left-0 top-0 bottom-0 w-1 bg-gradient-to-b ${tileGradient(b)}`} />

                                          {/* Időpont: sima fekete szöveg, színes négyzet nélkül — így mindig jól olvasható */}
                                          <div className="shrink-0 w-14 flex flex-col items-center justify-center gap-1">
                                            <span className="font-mono font-black text-[15px] leading-none tracking-tight tabular-nums text-slate-900">{b.time}</span>
                                            {isNewBadge && (
                                              <span className="px-1 py-[1px] rounded bg-white text-blue-700 text-[7px] font-black shadow-sm border border-blue-200">
                                                ÚJ
                                              </span>
                                            )}
                                          </div>

                                          <div className="flex-1 min-w-0 pl-1">
                                            <div className="flex flex-wrap items-center gap-1.5 mb-1">
                                              <span className="font-bold text-[13px] text-slate-900 truncate">{b.client}</span>
                                              <span className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full border text-[8.5px] font-black tracking-wider uppercase ${s.chip}`}>
                                                <span className={`w-1 h-1 rounded-full ${s.dot} ${b.status === "in-progress" ? "animate-pulse" : ""}`} />
                                                {s.label}
                                              </span>
                                              <span className={`inline-flex items-center px-1.5 py-0.5 rounded-md bg-gradient-to-r ${tileGradient(b)} text-white text-[8.5px] font-black tracking-wider uppercase shadow-sm`}>
                                                {tileLabel(b)}
                                              </span>
                                              <AddedByChip b={b} />
                                      <RideGroupChip b={b} />
                                            </div>
                                            <div className="flex items-center gap-1 text-[11px] text-slate-500 font-medium">
                                              <MapPin className="w-3 h-3 text-slate-400 shrink-0" />
                                              {b.routeLabel && <span className="shrink-0 rounded bg-slate-800 px-1.5 py-[1px] text-[10px] font-black text-white">{b.routeLabel}</span>}
                                              <span className="truncate">{b.route}</span>
                                            </div>
                                            <div className="mt-0.5 flex items-center gap-1 text-[11px] text-slate-700 font-semibold">
                                              <Users2 className="w-3 h-3 text-slate-400 shrink-0" />
                                              <span className="truncate">{b.travelerLabel}</span>
                                            </div>
                                            <div className="mt-0.5 flex items-center gap-3 text-[10.5px] text-slate-500 font-medium">
                                              <span className="flex min-w-0 items-center gap-1"><UserCircle2 className="w-3 h-3 text-slate-400 shrink-0" /><span className="truncate">{b.driver || "Nincs sofőr"}</span></span>
                                              <span className="flex min-w-0 items-center gap-1"><CarFront className="w-3 h-3 text-slate-400 shrink-0" /><span className="truncate">{b.assignedVehicle || "–"}</span></span>
                                            </div>
                                          </div>

                                          <div className="shrink-0 flex flex-col items-end gap-1">
                                            {b.price !== undefined && b.price > 0 && (
                                              <div className="font-black text-slate-900 text-[13px] tracking-tight tabular-nums whitespace-nowrap">
                                                {formatPrice(b.price, b.priceCurrency)}
                                              </div>
                                            )}
                                            <ChevronRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-blue-600 group-hover:translate-x-0.5 transition" />
                                          </div>
                                        </div>
                                      );
                                    })}
                                </div>

                                <div className="shrink-0 px-4 py-2.5 border-t border-slate-200/80 bg-slate-50/50 flex items-center justify-between">
                                  {bookings.length >= 2 ? (
                                    <Link
                                      href={`/ride-groups/new?date=${dateKeyOf(cell.year, cell.month, cell.day)}`}
                                      onClick={(e) => e.stopPropagation()}
                                      className="text-[10.5px] font-black tracking-widest uppercase text-indigo-700 hover:text-indigo-800 flex items-center gap-1 rounded-md px-1.5 py-0.5 focus:outline-none focus:ring-2 focus:ring-indigo-200"
                                    >
                                      <Link2 className="w-3 h-3" />
                                      Összeültetés
                                    </Link>
                                  ) : (
                                    <span className="text-[10px] font-bold tracking-[0.18em] uppercase text-slate-400">Kattints a részletekért</span>
                                  )}
                                  <span
                                    role="button"
                                    tabIndex={0}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      openSelectedDay(cell.key, cell);
                                    }}
                                    onKeyDown={(e) => {
                                      if (e.key === "Enter" || e.key === " ") {
                                        e.preventDefault();
                                        e.stopPropagation();
                                        openSelectedDay(cell.key, cell);
                                      }
                                    }}
                                    className="cursor-pointer text-[10.5px] font-black tracking-widest uppercase text-blue-700 hover:text-blue-800 flex items-center gap-1 transition focus:outline-none focus:ring-2 focus:ring-blue-200 rounded-md px-1.5 py-0.5"
                                  >
                                    Nap megnyitása
                                    <ChevronRight className="w-3 h-3" />
                                  </span>
                                </div>
                            </DayPopover>
                          )}
                          {/* END POPOVER */}
                        </div>
                      );
                    })}
                  </div>
                </section>
                <aside className="w-[30%] min-w-[320px] max-w-[480px] shrink-0 sticky top-0" data-selected-day-section="true">
                  {renderSelectedDayCard("", "max-h-[calc(100vh-130px)]", true)}
                </aside>
              </div>
            ) : (
              <div className="flex flex-col lg:flex-row gap-6">
                {/* === LEFT: STAT CARDS === */}
                <div className="lg:w-[26%] xl:w-[22%] shrink-0 flex flex-col gap-5">
                <StatCardRaw
                  title="MAI FOGLALÁSOK"
                  subtitle="Napi menetrend"
                  value={stats.today}
                  suffix="db"
                  iconBoxClass="bg-gradient-to-br from-blue-500 to-indigo-600"
                  barClass="bg-gradient-to-r from-blue-500 to-indigo-600"
                  icon={<CalendarCheck className="w-5 h-5" />}
                  trend={stats.today > 0 ? `${stats.today} foglalás ma` : "Nincs foglalás"}
                />
                <StatCardRaw
                  title="MEGERŐSÍTVE"
                  subtitle="Aktív foglalások"
                  value={stats.confirmed}
                  suffix="db"
                  iconBoxClass="bg-gradient-to-br from-emerald-500 to-teal-600"
                  barClass="bg-gradient-to-r from-emerald-500 to-teal-600"
                  icon={<ShieldCheck className="w-5 h-5" />}
                  trend={stats.confirmed > 0 ? `${stats.confirmed} megerősítve` : "Nincs adat"}
                />
                <div onClick={scrollToCalendar} className="cursor-pointer">
                  <StatCardRaw
                    title="FÜGGŐ BEN LESZ"
                    subtitle="Jóváhagyásra vár"
                    value={stats.pending}
                    suffix="db"
                    iconBoxClass="bg-gradient-to-br from-amber-400 to-orange-600"
                    barClass="bg-gradient-to-r from-amber-400 to-orange-600"
                    icon={<Clock className="w-5 h-5" />}
                    trend={stats.pending > 0 ? "Görgessen a naptárhoz" : "Nincs adat"}
                  />
                </div>
                <StatCardRaw
                  title="ELÉRHETŐ JÁRMŰ"
                  subtitle="Aktív flotta"
                  value={0}
                  suffix="db"
                  iconBoxClass="bg-gradient-to-br from-violet-500 to-fuchsia-600"
                  barClass="bg-gradient-to-r from-violet-500 to-fuchsia-600"
                  icon={<CarFront className="w-5 h-5" />}
                  trend="Nincs adat"
                />
              </div>

              {/* === RIGHT: CALENDAR + SIDE PANEL === */}
              <div className="flex-1 min-w-0 space-y-6" data-calendar-section="true">
                {/* Calendar card */}
                <section className="rounded-[28px] bg-white shadow-xl shadow-slate-900/[0.04] border border-slate-200/80 overflow-hidden w-full">
                  {/* Calendar toolbar */}
                  <div className="px-7 pt-6 pb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200/80 w-full bg-gradient-to-br from-slate-50/80 via-white to-blue-50/40 _dbg-grad-calendar-head">
                    <div className="flex items-center gap-4 w-full">
                      <div className="flex-1 min-w-0">
                        <div className="text-[10px] font-black tracking-[0.22em] uppercase text-slate-400 mb-0.5">Menetrend naptár</div>
                        <h2 key={monthGridKey} className={`font-serif text-[28px] font-bold tracking-tight text-slate-900 leading-tight ${monthSlideDir !== "none" ? "cal-title-in" : ""}`}>
                          {HUN_MONTHS[cursorDate.getMonth()]} <span className="text-slate-400">{cursorDate.getFullYear()}</span>
                        </h2>
                      </div>
                      <div className="flex items-center gap-1.5 p-1 rounded-2xl bg-slate-100/80 border border-slate-200 shrink-0">
                        <button
                          onClick={() => gotoMonth(-1)}
                          className="w-9 h-9 rounded-xl hover:bg-white text-slate-600 hover:text-slate-900 flex items-center justify-center transition duration-200 ease-out shadow-sm hover:shadow active:scale-90"
                        >
                          <ChevronLeft className="w-[18px] h-[18px]" />
                        </button>
                        <button
                          onClick={gotoToday}
                          className="h-9 px-3.5 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-700 text-white text-[11px] font-black tracking-widest uppercase shadow-md shadow-blue-600/25 hover:-translate-y-0.5 hover:shadow-lg active:translate-y-0 active:scale-95 transition-all duration-200 ease-out"
                        >
                          Ma
                        </button>
                        <button
                          onClick={() => gotoMonth(1)}
                          className="w-9 h-9 rounded-xl hover:bg-white text-slate-600 hover:text-slate-900 flex items-center justify-center transition duration-200 ease-out shadow-sm hover:shadow active:scale-90"
                        >
                          <ChevronRight className="w-[18px] h-[18px]" />
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Weekday header */}
                  <div className="grid grid-cols-7 w-full min-w-0 bg-slate-50/60 border-b border-slate-200/80">
                    {(["Hétfő", "Kedd", "Szerda", "Csütörtök", "Péntek", "Szombat", "Vasárnap"] as const).map((d, i) => {
                      const weekend = i >= 5;
                      return (
                        <div key={d} className={`px-3 py-3 text-[11px] font-black tracking-[0.16em] uppercase text-center ${weekend ? "text-rose-500/80" : "text-slate-500"}`}>
                          {d}
                        </div>
                      );
                    })}
                  </div>

                  {/* Calendar grid */}
                  <div key={monthGridKey} className={`grid grid-cols-7 w-full min-w-0 ${monthSlideClass}`}>
                    {calendarCells.map((cell, idx) => {
                      const colIndex = idx % 7;
                      const isToday =
                        cell.inMonth &&
                        cell.day === today.getDate() &&
                        cell.month === today.getMonth() &&
                        cell.year === today.getFullYear();
                      const isSelected = cell.key === selectedDateKey;
                      const bookings = (cell.inMonth ? monthBookings.get(cell.key) : null) || [];
                      const weekend = new Date(cell.year, cell.month, cell.day).getDay() % 6 === 0;
                      return (
                        <div
                          key={cell.key}
                          onClick={(e) => {
                            if (!cell.inMonth) {
                              changeCursorMonth(new Date(cell.year, cell.month, 1));
                            }
                            setSelectedDateKey(cell.key);
                            if (bookings.length > 0) {
                              const r = e.currentTarget.getBoundingClientRect();
                              setPopoverAnchor({ top: r.top, bottom: r.bottom, left: r.left, right: r.right });
                              setPopoverKey(popoverKey === cell.key ? null : cell.key);
                            }
                          }}
                          onMouseLeave={() => {
                            setPopoverKey(null);
                          }}
                          className={`group relative min-h-[120px] p-2.5 text-left border-b border-r border-slate-200/70 transition-[background-color,box-shadow] duration-200 ease-out cursor-pointer ${
                            cell.inMonth ? "bg-white" : "bg-slate-50/40"
                          } ${isSelected ? "ring-2 ring-blue-500 ring-inset z-10 bg-blue-50/60" : "hover:bg-slate-50 active:bg-slate-100/80"}`}
                        >
                          {/* Corner: date number */}
                          <div className="flex items-center justify-between mb-2">
                            <span
                              className={`inline-flex items-center justify-center min-w-[1.9rem] h-7 px-2 rounded-full text-[12px] font-bold transition duration-200 ease-out group-active:scale-90 ${
                                isToday
                                  ? "bg-gradient-to-br from-blue-600 to-indigo-700 text-white shadow-md shadow-blue-600/30 ring-2 ring-blue-100"
                                  : cell.inMonth
                                  ? weekend
                                    ? "text-rose-600/80"
                                    : "text-slate-700 group-hover:bg-slate-100"
                                  : "text-slate-400 group-hover:text-slate-500"
                              }`}
                            >
                              {cell.day}
                            </span>
                            {bookings.length > 0 && (
                              <span
                                className={`select-none px-1.5 h-4 rounded-md text-[9px] font-black flex items-center justify-center transition ${
                                  bookings.some((b) => b.status === "pending" || b.status === "modified")
                                    ? "bg-blue-100 text-blue-700 border border-blue-200"
                                    : "bg-blue-50 text-blue-700 border border-blue-200"
                                } ${popoverKey === cell.key ? "ring-2 ring-blue-400 scale-105 shadow-md shadow-blue-500/20" : ""}`}
                              >
                                {bookings.length}
                              </span>
                            )}
                          </div>
                          {/* Bookings list */}
                          <div className="space-y-1.5 overflow-hidden">
                              {bookings.slice(0, 3).map((b) => {
                              const isNewBadge = isNewBooking(b);
                              return (
                                <div
                                  key={b.id}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    markAsViewed(b.id);
                                    openBooking(b.id);
                                  }}
                                  title={b.advance && b.addedBy ? `${b.client} – Felvette: ${prettyActor(b.addedBy)}` : undefined}
                                  className={`relative pl-2.5 pr-2 pt-1.5 pb-1 rounded-lg text-[12px] leading-tight font-semibold bg-gradient-to-r ${tileGradient(b)} ${b.webLabel ? `web-booking-tile web-booking-tile--${b.status}` : ""} text-white shadow-sm cursor-pointer transition-[translate,scale,filter,box-shadow] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] hover:brightness-110 hover:-translate-y-px hover:shadow-md active:translate-y-0 active:scale-[0.97]`}
                                >
                                  {isNewBadge && (
                                    <span className="absolute -top-0.5 -left-0.5 px-1 py-[1px] rounded bg-white text-blue-700 text-[7px] font-black shadow-sm border border-blue-200">
                                      ÚJ
                                    </span>
                                  )}
                                  <CalendarTileBody b={b} />
                                </div>
                              );
                            })}
                            {bookings.length > 3 && (
                              <div className="text-[10px] font-bold text-slate-500 px-1">+{bookings.length - 3} további…</div>
                            )}
                          </div>
                          {/* CLICK POPOVER — portálban, a cella fölé (vagy ha ott nincs hely, alá) */}
                          {bookings.length > 0 && popoverKey === cell.key && popoverAnchor && (
                            <DayPopover
                              anchor={popoverAnchor}
                              colIndex={colIndex}
                              onMouseLeave={() => {
                                setPopoverKey(null);
                              }}
                            >
                                <div className="shrink-0 px-4 py-3 border-b border-slate-200/80 bg-gradient-to-r from-slate-50/80 via-white to-blue-50/40 flex items-center justify-between">
                                  <div>
                                    <div className="text-[9px] font-black tracking-[0.22em] uppercase text-slate-400 mb-0.5">
                                      {HUN_WEEKDAYS_LONG[new Date(cell.year, cell.month, cell.day).getDay()]}
                                    </div>
                                    <div className="font-serif text-[17px] font-bold tracking-tight text-slate-900">
                                      {new Date(cell.year, cell.month, cell.day).toLocaleDateString("hu-HU", { month: "long", day: "numeric", year: "numeric" })}
                                    </div>
                                  </div>
                                  <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-blue-50 border border-blue-200">
                                    <CalendarCheck className="w-3.5 h-3.5 text-blue-600" />
                                    <span className="text-[11px] font-black text-blue-700">{bookings.length} foglalás</span>
                                  </div>
                                </div>

                                <div className="min-h-0 max-h-[380px] overflow-y-auto overscroll-contain p-2 space-y-1.5">
                                  {[...bookings]
                                    .sort(compareByPickupTime)
                                    .map((b) => {
                                      const s = statusColor(b.status);
                                      const isNewBadge = isNewBooking(b);
                                      return (
                                        <div
                                          key={b.id}
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            markAsViewed(b.id);
                                            openBooking(b.id);
                                          }}
                                          className="group relative flex items-center gap-3 rounded-xl border border-slate-200/80 bg-white p-3 cursor-pointer hover:shadow-md hover:border-slate-300 hover:-translate-y-[1px] active:translate-y-0 active:scale-[0.99] transition-all duration-200 ease-out overflow-hidden"
                                        >
                                          <div className={`absolute left-0 top-0 bottom-0 w-1 bg-gradient-to-b ${tileGradient(b)}`} />

                                          {/* Időpont: sima fekete szöveg, színes négyzet nélkül — így mindig jól olvasható */}
                                          <div className="shrink-0 w-14 flex flex-col items-center justify-center gap-1">
                                            <span className="font-mono font-black text-[15px] leading-none tracking-tight tabular-nums text-slate-900">{b.time}</span>
                                            {isNewBadge && (
                                              <span className="px-1 py-[1px] rounded bg-white text-blue-700 text-[7px] font-black shadow-sm border border-blue-200">
                                                ÚJ
                                              </span>
                                            )}
                                          </div>

                                          <div className="flex-1 min-w-0 pl-1">
                                            <div className="flex flex-wrap items-center gap-1.5 mb-1">
                                              <span className="font-bold text-[13px] text-slate-900 truncate">{b.client}</span>
                                              <span className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full border text-[8.5px] font-black tracking-wider uppercase ${s.chip}`}>
                                                <span className={`w-1 h-1 rounded-full ${s.dot} ${b.status === "in-progress" ? "animate-pulse" : ""}`} />
                                                {s.label}
                                              </span>
                                              <span className={`inline-flex items-center px-1.5 py-0.5 rounded-md bg-gradient-to-r ${tileGradient(b)} text-white text-[8.5px] font-black tracking-wider uppercase shadow-sm`}>
                                                {tileLabel(b)}
                                              </span>
                                              <AddedByChip b={b} />
                                      <RideGroupChip b={b} />
                                            </div>
                                            <div className="flex items-center gap-1 text-[11px] text-slate-500 font-medium">
                                              <MapPin className="w-3 h-3 text-slate-400 shrink-0" />
                                              {b.routeLabel && <span className="shrink-0 rounded bg-slate-800 px-1.5 py-[1px] text-[10px] font-black text-white">{b.routeLabel}</span>}
                                              <span className="truncate">{b.route}</span>
                                            </div>
                                            <div className="mt-0.5 flex items-center gap-1 text-[11px] text-slate-700 font-semibold">
                                              <Users2 className="w-3 h-3 text-slate-400 shrink-0" />
                                              <span className="truncate">{b.travelerLabel}</span>
                                            </div>
                                            <div className="mt-0.5 flex items-center gap-3 text-[10.5px] text-slate-500 font-medium">
                                              <span className="flex min-w-0 items-center gap-1"><UserCircle2 className="w-3 h-3 text-slate-400 shrink-0" /><span className="truncate">{b.driver || "Nincs sofőr"}</span></span>
                                              <span className="flex min-w-0 items-center gap-1"><CarFront className="w-3 h-3 text-slate-400 shrink-0" /><span className="truncate">{b.assignedVehicle || "–"}</span></span>
                                            </div>
                                          </div>

                                          <div className="shrink-0 flex flex-col items-end gap-1">
                                            {b.price !== undefined && b.price > 0 && (
                                              <div className="font-black text-slate-900 text-[13px] tracking-tight tabular-nums whitespace-nowrap">
                                                {formatPrice(b.price, b.priceCurrency)}
                                              </div>
                                            )}
                                            <ChevronRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-blue-600 group-hover:translate-x-0.5 transition" />
                                          </div>
                                        </div>
                                      );
                                    })}
                                </div>

                                <div className="shrink-0 px-4 py-2.5 border-t border-slate-200/80 bg-slate-50/50 flex items-center justify-between">
                                  {bookings.length >= 2 ? (
                                    <Link
                                      href={`/ride-groups/new?date=${dateKeyOf(cell.year, cell.month, cell.day)}`}
                                      onClick={(e) => e.stopPropagation()}
                                      className="text-[10.5px] font-black tracking-widest uppercase text-indigo-700 hover:text-indigo-800 flex items-center gap-1 rounded-md px-1.5 py-0.5 focus:outline-none focus:ring-2 focus:ring-indigo-200"
                                    >
                                      <Link2 className="w-3 h-3" />
                                      Összeültetés
                                    </Link>
                                  ) : (
                                    <span className="text-[10px] font-bold tracking-[0.18em] uppercase text-slate-400">Kattints a részletekért</span>
                                  )}
                                  <span
                                    role="button"
                                    tabIndex={0}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      openSelectedDay(cell.key, cell);
                                    }}
                                    onKeyDown={(e) => {
                                      if (e.key === "Enter" || e.key === " ") {
                                        e.preventDefault();
                                        e.stopPropagation();
                                        openSelectedDay(cell.key, cell);
                                      }
                                    }}
                                    className="cursor-pointer text-[10.5px] font-black tracking-widest uppercase text-blue-700 hover:text-blue-800 flex items-center gap-1 transition focus:outline-none focus:ring-2 focus:ring-blue-200 rounded-md px-1.5 py-0.5"
                                  >
                                    Nap megnyitása
                                    <ChevronRight className="w-3 h-3" />
                                  </span>
                                </div>
                            </DayPopover>
                          )}
                          {/* END POPOVER */}
                        </div>
                      );
                    })}
                  </div>
                </section>

                {/* Selected day panel */}
                <section
                  data-selected-day-section="true"
                  className="grid grid-cols-1 xl:grid-cols-5 gap-6"
                >
                  {renderSelectedDayCard("xl:col-span-3")}
                </section>
              </div>
            </div>
            )}
          </div>
        </main>
      </div>

      {deleteAllModal !== "closed" && (
        <div className="fixed inset-0 z-[110]">
          <div
            className="absolute inset-0 bg-slate-950/60 backdrop-blur-sm"
            onClick={() => {
              if (deleteAllModal !== "deleting") {
                closeDeleteAllModal();
              }
            }}
          />
          <div className="absolute inset-0 flex items-center justify-center p-4">
            <div className="w-full max-w-2xl rounded-[2rem] border border-white/10 bg-white shadow-2xl shadow-slate-950/30 overflow-hidden">
              <div className="px-7 py-5 border-b border-slate-200 bg-gradient-to-r from-rose-50 via-white to-orange-50">
                <div className="flex items-start gap-4">
                  <div className="shrink-0 w-14 h-14 rounded-2xl bg-gradient-to-br from-rose-600 to-red-700 shadow-lg shadow-rose-600/30 flex items-center justify-center text-white">
                    {deleteAllModal === "done" ? (
                      <CheckCircle2 className="w-7 h-7" />
                    ) : deleteAllModal === "deleting" ? (
                      <Loader2 className="w-7 h-7 animate-spin" />
                    ) : (
                      <AlertTriangle className="w-7 h-7" />
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="text-[10px] font-black tracking-[0.24em] uppercase text-rose-600 mb-1">
                      {deleteAllModal === "done" ? "Törlés kész" : "Visszafordíthatatlan művelet"}
                    </div>
                    <h3 className="font-serif text-[28px] font-bold tracking-tight text-slate-900">
                      {deleteAllModal === "confirm1" && "Csak a foglalások törlése"}
                      {deleteAllModal === "confirm2" && "Utolsó megerősítés"}
                      {deleteAllModal === "deleting" && "Foglalások törlése folyamatban"}
                      {deleteAllModal === "done" && "Minden foglalás törölve"}
                    </h3>
                    <p className="text-sm text-slate-600 mt-1">
                      {deleteAllModal === "confirm1" &&
                        "Ez minden foglalást eltávolít a rendszerből: a partnercégek foglalási oldalain és a diszpécseri nézetben is azonnal üres lesz a lista. A diszpécserek, partnerek, sofőrök, járművek, árak és a napló érintetlenek maradnak."}
                      {deleteAllModal === "confirm2" &&
                        "Biztonsági okból még egy megerősítést kérünk. Csak a foglalások törlődnek, a felhasználók és a beállítások megmaradnak."}
                      {deleteAllModal === "deleting" &&
                        "Dolgozom rajta. Ez pár másodperc lehet, közben ne zárd be ezt az ablakot."}
                      {deleteAllModal === "done" &&
                        "A foglalási adatbázis kiürült. A diszpécserek, partnerek és minden beállítás változatlan maradt."}
                    </p>
                  </div>
                  {deleteAllModal !== "deleting" && (
                    <button
                      onClick={closeDeleteAllModal}
                      className="shrink-0 w-10 h-10 rounded-2xl border border-slate-200 bg-white text-slate-400 hover:text-slate-700 hover:border-slate-300 hover:bg-slate-50 transition flex items-center justify-center"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>

              <div className="px-7 py-6 space-y-5">
                {(deleteAllModal === "confirm1" || deleteAllModal === "confirm2") && (
                  <>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3">
                        <div className="text-[9px] font-black tracking-[0.18em] uppercase text-rose-500 mb-1">Érintett rekordok</div>
                        <div className="text-2xl font-black tracking-tight text-slate-900 tabular-nums">{bookingsMeta.totalCount || realBookings.length}</div>
                        <div className="text-[11px] font-medium text-slate-500">összes foglalás</div>
                      </div>
                      <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3">
                        <div className="text-[9px] font-black tracking-[0.18em] uppercase text-amber-600 mb-1">Hatás</div>
                        <div className="text-sm font-black text-slate-900">Partner + Diszpécser</div>
                        <div className="text-[11px] font-medium text-slate-500">minden nézetből eltűnik</div>
                      </div>
                      <div className="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3">
                        <div className="text-[9px] font-black tracking-[0.18em] uppercase text-slate-500 mb-1">Visszaállítás</div>
                        <div className="text-sm font-black text-slate-900">Nincs automatikus mentés</div>
                        <div className="text-[11px] font-medium text-slate-500">a törlés végleges</div>
                      </div>
                    </div>

                    {deleteAllModal === "confirm2" && (
                      <div className="rounded-2xl border border-slate-200 bg-slate-50/80 p-4">
                        <label htmlFor="delete-all-confirm" className="block text-[11px] font-black tracking-[0.18em] uppercase text-slate-500 mb-2">
                          Írd be pontosan: TOROL_MINDEN_FOGLALAST
                        </label>
                        <input
                          id="delete-all-confirm"
                          type="text"
                          value={deleteAllConfirmText}
                          onChange={(e) => setDeleteAllConfirmText(e.target.value)}
                          autoFocus
                          placeholder="TOROL_MINDEN_FOGLALAST"
                          className="w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-bold text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-4 focus:ring-rose-100 focus:border-rose-300 transition"
                        />
                        <div className="mt-2 text-[12px] text-slate-500">
                          Ezzel kizárjuk a véletlen kattintást egy ilyen kemény műveletnél.
                        </div>
                      </div>
                    )}

                    {deleteAllError && (
                      <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-bold text-rose-700">
                        {deleteAllError}
                      </div>
                    )}
                  </>
                )}

                {deleteAllModal === "deleting" && (
                  <div className="rounded-3xl border border-slate-200 bg-slate-50 px-5 py-6 flex items-center gap-4">
                    <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-blue-600 to-indigo-700 text-white flex items-center justify-center shadow-lg shadow-blue-600/20">
                      <Loader2 className="w-6 h-6 animate-spin" />
                    </div>
                    <div>
                      <div className="font-bold text-slate-900">Foglalások végleges törlése folyamatban</div>
                      <div className="text-sm text-slate-500 mt-1">Kiürítem az összes foglalást a központi adatforrásból.</div>
                    </div>
                  </div>
                )}

                {deleteAllModal === "done" && (
                  <div className="rounded-3xl border border-emerald-200 bg-emerald-50 px-5 py-6">
                    <div className="flex items-start gap-4">
                      <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white flex items-center justify-center shadow-lg shadow-emerald-500/20">
                        <CheckCircle2 className="w-6 h-6" />
                      </div>
                      <div>
                        <div className="font-bold text-slate-900 text-[16px]">A törlés sikeres volt.</div>
                        <div className="text-sm text-slate-600 mt-1">
                          Törölt foglalások száma:{" "}
                          <span className="font-black text-slate-900">{deleteAllResult?.deletedCount ?? 0} db</span>
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              <div className="px-7 py-5 border-t border-slate-200 bg-slate-50/70 flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-3">
                <div className="text-[12px] text-slate-500">
                  {deleteAllModal === "confirm1" && "Csak admin végezheti el ezt a műveletet."}
                  {deleteAllModal === "confirm2" && "A törlés azonnal lefut, amint jóváhagyod."}
                  {deleteAllModal === "deleting" && "Kérlek várj, amíg a folyamat befejeződik."}
                  {deleteAllModal === "done" && "A rendszer most tiszta állapotban van."}
                </div>
                <div className="flex items-center justify-end gap-2">
                  {deleteAllModal === "confirm1" && (
                    <>
                      <button
                        onClick={closeDeleteAllModal}
                        className="px-4 py-2.5 rounded-xl border border-slate-200 bg-white text-[12px] font-bold text-slate-600 hover:bg-slate-50 hover:border-slate-300 transition"
                      >
                        Mégse
                      </button>
                      <button
                        onClick={() => setDeleteAllModal("confirm2")}
                        className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-rose-600 to-red-700 text-white text-[12px] font-black tracking-widest uppercase shadow-lg shadow-rose-600/25 hover:-translate-y-0.5 transition"
                      >
                        Tovább
                      </button>
                    </>
                  )}

                  {deleteAllModal === "confirm2" && (
                    <>
                      <button
                        onClick={() => setDeleteAllModal("confirm1")}
                        className="px-4 py-2.5 rounded-xl border border-slate-200 bg-white text-[12px] font-bold text-slate-600 hover:bg-slate-50 hover:border-slate-300 transition"
                      >
                        Vissza
                      </button>
                      <button
                        onClick={handleDeleteAllBookings}
                        disabled={deleteAllConfirmText !== "TOROL_MINDEN_FOGLALAST"}
                        className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-rose-600 to-red-700 text-white text-[12px] font-black tracking-widest uppercase shadow-lg shadow-rose-600/25 hover:-translate-y-0.5 transition disabled:opacity-40 disabled:hover:translate-y-0 disabled:cursor-not-allowed"
                      >
                        Végleges törlés
                      </button>
                    </>
                  )}

                  {deleteAllModal === "done" && (
                    <button
                      onClick={closeDeleteAllModal}
                      className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-slate-900 to-slate-800 text-white text-[12px] font-black tracking-widest uppercase shadow-lg shadow-slate-900/20 hover:-translate-y-0.5 transition"
                    >
                      Rendben
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}


      {/* Toast notification container */}
      {notificationToasts.length > 0 && (
        <div className="fixed bottom-6 right-6 z-[100] flex flex-col gap-3 pointer-events-none" style={{ maxWidth: '420px' }}>
          <style>{`
            @keyframes toastSlideIn {
              from { transform: translateX(120%); opacity: 0; }
              to { transform: translateX(0); opacity: 1; }
            }
            @keyframes toastFadeOut {
              from { opacity: 1; transform: translateX(0); }
              to { opacity: 0; transform: translateX(120%); }
            }
          `}</style>
            {notificationToasts.map((toast) => {
              const age = renderNow - toast.timestamp;
            const isFading = age > 5000;
            return (
              <div
                key={toast.id}
                className="pointer-events-auto rounded-2xl shadow-2xl shadow-indigo-600/20 border border-indigo-200/80 overflow-hidden"
                style={{
                  animation: isFading
                    ? 'toastFadeOut 0.4s ease-in forwards'
                    : 'toastSlideIn 0.4s cubic-bezier(0.16, 1, 0.3, 1)',
                }}
              >
                <div className="bg-gradient-to-r from-blue-600 via-indigo-600 to-blue-700 px-1 py-0.5" />
                <div className="bg-white px-5 py-4">
                  <div className="flex items-start gap-3">
                    <div className="shrink-0 w-10 h-10 rounded-xl bg-gradient-to-br from-blue-500 to-indigo-600 shadow-lg shadow-blue-500/30 flex items-center justify-center text-white">
                      <Bell className="w-5 h-5" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="font-black text-[13px] text-slate-900 mb-0.5">{toast.title}</div>
                      <div className="text-[12px] font-medium text-slate-600 leading-relaxed">{toast.message}</div>
                    </div>
                    <button
                      onClick={() => dismissToast(toast.id)}
                      className="shrink-0 w-6 h-6 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-600 flex items-center justify-center transition"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  {toast.bookingId && (
                    <button
                      onClick={() => {
                        if (toast.bookingId) markBookingNotificationsRead(toast.bookingId);
                        if (toast.bookingId) markAsViewed(toast.bookingId);
                        router.push(`/bookings/${toast.bookingId}`);
                        dismissToast(toast.id);
                      }}
                      className="mt-3 w-full text-center py-2 rounded-xl bg-gradient-to-r from-blue-50 to-indigo-50 border border-blue-200/60 text-xs font-bold text-blue-700 hover:from-blue-100 hover:to-indigo-100 transition-all"
                    >
                      Foglalás megtekintése →
                    </button>
                  )}
                </div>
                {/* Progress bar showing time remaining */}
                <div className="h-1 bg-slate-100">
                  <div
                    className="h-full bg-gradient-to-r from-blue-500 to-indigo-500 transition-all duration-1000 ease-linear"
                      style={{ width: `${Math.max(0, 100 - ((renderNow - toast.timestamp) / 6000) * 100)}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function NotificationsView({
  events,
  loading,
  onRefresh,
  onOpenBooking,
  onRead,
}: {
  events: NotificationEvent[];
  loading: boolean;
  onRefresh: () => void;
  onOpenBooking: (bookingId: string) => void;
  onRead: (notificationId: string, type: NotificationEvent["type"]) => void;
}) {
  const eventStyle = (type: NotificationEvent["type"]) => {
    if (type === "new_booking") {
      return {
        icon: <PlusCircle className="w-5 h-5" />,
        iconClass: "bg-blue-600 text-white shadow-blue-500/25",
        badgeClass: "bg-blue-50 text-blue-700 border-blue-200",
        label: "Új foglalás",
      };
    }
    if (type === "booking_modified") {
      return {
        icon: <RefreshCw className="w-5 h-5" />,
        iconClass: "bg-amber-500 text-white shadow-amber-500/25",
        badgeClass: "bg-amber-50 text-amber-700 border-amber-200",
        label: "Foglalás módosítva",
      };
    }
    if (type === "booking_cancelled") {
      return {
        icon: <XCircle className="w-5 h-5" />,
        iconClass: "bg-rose-600 text-white shadow-rose-500/25",
        badgeClass: "bg-rose-50 text-rose-700 border-rose-200",
        label: "Lemondva",
      };
    }
    if (type === "driver_acknowledged") {
      return {
        icon: <CheckCircle2 className="w-5 h-5" />,
        iconClass: "bg-emerald-600 text-white shadow-emerald-500/25",
        badgeClass: "bg-emerald-50 text-emerald-700 border-emerald-200",
        label: "Sofőr visszaigazolta",
      };
    }
    return {
      icon: <Bell className="w-5 h-5" />,
      iconClass: "bg-slate-700 text-white shadow-slate-500/25",
      badgeClass: "bg-slate-50 text-slate-700 border-slate-200",
      label: "Foglalási esemény",
    };
  };

  return (
    <section className="max-w-6xl mx-auto space-y-6">
      <div className="rounded-[2rem] bg-gradient-to-br from-slate-950 via-slate-900 to-indigo-950 text-white px-7 py-7 shadow-2xl shadow-slate-900/20">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-5">
          <div>
            <div className="flex items-center gap-3 mb-2">
              <div className="w-11 h-11 rounded-2xl bg-white/10 ring-1 ring-white/15 flex items-center justify-center">
                <Bell className="w-5 h-5 text-amber-300" />
              </div>
              <span className="text-[11px] font-black tracking-[0.22em] uppercase text-blue-200">Diszpécser központ</span>
            </div>
            <h2 className="font-serif text-3xl font-bold tracking-tight">Értesítési központ</h2>
            <p className="mt-1.5 text-sm text-slate-300">
              Minden fontos foglalási és sofőri esemény egy helyen, időrendben.
            </p>
          </div>
          <button
            onClick={onRefresh}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 ring-1 ring-white/15 text-sm font-bold transition"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
            Frissítés
          </button>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 mt-7">
          <div className="rounded-2xl bg-white/10 ring-1 ring-white/10 px-4 py-3">
            <div className="text-[10px] uppercase tracking-widest text-slate-300 font-black">Összes esemény</div>
            <div className="text-2xl font-black mt-1">{events.length}</div>
          </div>
          <div className="rounded-2xl bg-white/10 ring-1 ring-white/10 px-4 py-3">
            <div className="text-[10px] uppercase tracking-widest text-slate-300 font-black">Módosítások</div>
            <div className="text-2xl font-black mt-1">{events.filter((event) => event.type === "booking_modified").length}</div>
          </div>
          <div className="rounded-2xl bg-white/10 ring-1 ring-white/10 px-4 py-3 col-span-2 sm:col-span-1">
            <div className="text-[10px] uppercase tracking-widest text-slate-300 font-black">Sofőri visszaigazolás</div>
            <div className="text-2xl font-black mt-1">{events.filter((event) => event.type === "driver_acknowledged").length}</div>
          </div>
        </div>
      </div>

      <div className="rounded-[2rem] bg-white border border-slate-200/80 shadow-xl shadow-slate-900/[0.04] overflow-hidden">
        <div className="px-6 py-5 border-b border-slate-200/80 flex items-center justify-between">
          <div>
            <h3 className="font-bold text-slate-900 text-lg">Értesítési előzmények</h3>
            <p className="text-xs text-slate-500 mt-1">A legfrissebb események vannak legfelül.</p>
          </div>
          {loading && <Loader2 className="w-5 h-5 text-blue-600 animate-spin" />}
        </div>
        {events.length === 0 && !loading ? (
          <div className="py-20 px-8 text-center">
            <div className="mx-auto w-16 h-16 rounded-2xl bg-slate-50 border border-slate-200 flex items-center justify-center">
              <Bell className="w-8 h-8 text-slate-300" />
            </div>
            <h4 className="mt-4 font-bold text-slate-700">Még nincs megjeleníthető értesítés</h4>
            <p className="mt-1 text-sm text-slate-500">Az új események automatikusan ide kerülnek.</p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {events.map((event) => {
              const style = eventStyle(event.type);
              return (
                <button
                  key={event.id}
                  onClick={() => {
                    onRead(event.id, event.type);
                    onOpenBooking(event.bookingId);
                  }}
                  className="w-full text-left px-6 py-5 hover:bg-slate-50/80 transition group"
                >
                  <div className="flex items-start gap-4">
                    <div className={`shrink-0 w-11 h-11 rounded-2xl flex items-center justify-center shadow-lg ${style.iconClass}`}>
                      {style.icon}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className={`inline-flex items-center px-2.5 py-1 rounded-full border text-[10px] font-black uppercase tracking-wider ${style.badgeClass}`}>
                          {style.label}
                        </span>
                        <span className="font-mono text-[11px] font-black text-slate-500">#{event.bookingCode}</span>
                        <span className="text-[11px] text-slate-400">
                          {new Intl.DateTimeFormat("hu-HU", {
                            year: "numeric", month: "2-digit", day: "2-digit",
                            hour: "2-digit", minute: "2-digit",
                          }).format(new Date(event.timestamp))}
                        </span>
                      </div>
                      <h4 className="mt-2 text-[15px] font-black text-slate-900 group-hover:text-blue-700 transition-colors">
                        {event.title}
                      </h4>
                      <p className="mt-1 text-sm text-slate-600 leading-relaxed">{event.message}</p>
                      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
                        <span className="font-bold text-slate-700">{event.travelerName}</span>
                        {event.companyName && <span>{event.companyName}</span>}
                        <span>{event.pickupDate} · {event.pickupTime}</span>
                        {event.rideGroupId && (
                          <Link
                            href={`/ride-groups/${event.rideGroupId}`}
                            onClick={(e) => e.stopPropagation()}
                            className="inline-flex items-center gap-1 rounded-md border border-indigo-200 bg-indigo-50 px-1.5 py-0.5 font-bold text-indigo-700 hover:bg-indigo-100"
                          >
                            <Link2 className="h-3 w-3" /> Közös fuvar: {event.rideGroupCode}
                          </Link>
                        )}
                        {event.actor && <span>Rögzítette: {event.actor}</span>}
                      </div>
                      {event.changes && event.changes.length > 0 && (
                        <div className="mt-3 rounded-xl bg-amber-50/70 border border-amber-100 px-3 py-2 text-xs text-amber-900 leading-relaxed">
                          {event.changes.map(formatModificationChange).join(" · ")}
                        </div>
                      )}
                    </div>
                    <ChevronRight className="w-5 h-5 text-slate-300 group-hover:text-blue-600 shrink-0 mt-2 transition-colors" />
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}

function StatDots({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <div className="flex-1 rounded-xl bg-white/10 ring-1 ring-white/15 px-2.5 py-2">
      <div className="text-[9px] font-black tracking-widest uppercase text-blue-100/80">{label}</div>
      <div className="flex items-end gap-1 mt-0.5">
        <span className={`text-lg font-black tracking-tight bg-gradient-to-r ${color} bg-clip-text text-transparent`}>
          {value}
        </span>
        <span className="text-[9px] font-bold text-blue-200/60 mb-0.5">db</span>
      </div>
    </div>
  );
}

function StatCardRaw({
  title,
  subtitle,
  value,
  suffix,
  iconBoxClass,
  barClass,
  icon,
  trend,
}: {
  title: string;
  subtitle: string;
  value: number;
  suffix?: string;
  iconBoxClass: string;
  barClass: string;
  icon: React.ReactNode;
  trend?: string;
}) {
  return (
    <div className="rounded-3xl bg-white shadow-lg shadow-slate-900/[0.03] border border-slate-200/80 p-5 hover:shadow-xl hover:-translate-y-0.5 transition-all">
      <div className="flex items-start justify-between mb-4">
        <div className={`w-12 h-12 rounded-2xl ${iconBoxClass} text-white shadow-lg flex items-center justify-center ring-2 ring-white`}>
          {icon}
        </div>
        {trend && (
          <span className="text-[10.5px] font-bold text-slate-500 bg-slate-50 border border-slate-200 px-2 py-1 rounded-full">{trend}</span>
        )}
      </div>
      <div className="text-[10px] font-black tracking-[0.2em] uppercase text-slate-400">{title}</div>
      <div className="flex items-baseline gap-1.5 mt-1">
        <span className="text-3xl font-black tracking-tight text-slate-900 tabular-nums">{value}</span>
        {suffix && <span className="text-sm font-bold text-slate-400">{suffix}</span>}
      </div>
      <div className="text-[12px] font-semibold text-slate-500 mt-0.5">{subtitle}</div>
      <div className="mt-4 h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
        <div className={`h-full rounded-full ${barClass}`} style={{ width: `${Math.min(100, Math.max(10, value * 12))}%` }} />
      </div>
    </div>
  );
}

function QuickAction({
  label,
  subtitle,
  color,
  icon,
}: {
  label: string;
  subtitle: string;
  color: string;
  icon: React.ReactNode;
}) {
  return (
    <button className="group text-left relative rounded-2xl border border-slate-200 bg-white hover:border-slate-300 hover:shadow-lg transition-all p-4 overflow-hidden">
      <div className={`absolute -top-6 -right-6 w-20 h-20 rounded-full bg-gradient-to-br ${color} opacity-10 blur-2xl group-hover:opacity-25 transition`} />
      <div className={`relative w-10 h-10 rounded-xl bg-gradient-to-br ${color} text-white shadow-md flex items-center justify-center mb-3 group-hover:-translate-y-0.5 group-hover:scale-105 transition`}>
        {icon}
      </div>
      <div className="relative font-bold text-sm text-slate-900">{label}</div>
      <div className="relative text-[11px] font-medium text-slate-500 mt-0.5">{subtitle}</div>
    </button>
  );
}

function SettingsView({
  user,
  totalBookings,
  onDeleteAll,
}: {
  user: { email: string; name: string; role: string };
  totalBookings: number;
  onDeleteAll: () => void;
}) {
  const isAdmin = user.role === "admin";

  return (
    <div className="max-w-3xl mx-auto space-y-8">
      {/* Header */}
      <div>
        <div className="text-[10px] font-black tracking-[0.22em] uppercase text-slate-400 mb-1">Rendszer</div>
        <h2 className="font-serif text-[30px] font-bold tracking-tight text-slate-900">Beállítások</h2>
        <p className="text-sm text-slate-500 mt-1">Profil és rendszer-szintű konfigurációk.</p>
      </div>

      {/* Profil kártya */}
      <div className="rounded-3xl bg-white border border-slate-200/80 shadow-lg shadow-slate-900/[0.03] p-6">
        <div className="text-[10px] font-black tracking-[0.2em] uppercase text-slate-400 mb-4">Fiók adatok</div>
        <div className="flex items-center gap-4">
          <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-blue-500 via-blue-600 to-indigo-700 shadow-lg shadow-blue-700/30 flex items-center justify-center text-white font-black text-xl ring-2 ring-white">
            {(user.name || user.email).slice(0, 2).toUpperCase()}
          </div>
          <div>
            <div className="font-bold text-slate-900 text-[16px]">{user.name || user.email}</div>
            <div className="text-sm text-slate-500">{user.email}</div>
            <div className="mt-1 inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-gradient-to-r from-slate-800 to-slate-950 text-white text-[9px] font-black tracking-widest uppercase border border-slate-700">
              <Star className="w-2.5 h-2.5" fill="currentColor" strokeWidth={0} />
              {isAdmin ? "ADMIN" : "DISZPÉCSER"}
            </div>
          </div>
        </div>
        <div className="mt-6 grid grid-cols-2 gap-4">
          <div className="rounded-2xl bg-slate-50 border border-slate-200 px-4 py-3">
            <div className="text-[9px] font-black tracking-widest uppercase text-slate-400 mb-0.5">Jogosultság szint</div>
            <div className="font-black text-slate-900 text-lg tabular-nums">{isAdmin ? "10" : "8"} <span className="text-xs font-bold text-slate-400">/ 10</span></div>
          </div>
          <div className="rounded-2xl bg-slate-50 border border-slate-200 px-4 py-3">
            <div className="text-[9px] font-black tracking-widest uppercase text-slate-400 mb-0.5">Aktív foglalások</div>
            <div className="font-black text-slate-900 text-lg tabular-nums">{totalBookings} <span className="text-xs font-bold text-slate-400">db</span></div>
          </div>
        </div>
      </div>

      {/* Veszélyes zóna - csak adminoknak */}
      {isAdmin ? (
        <div className="rounded-3xl border-2 border-rose-200 bg-rose-50/40 p-6">
          <div className="flex items-start gap-4 mb-6">
            <div className="shrink-0 w-12 h-12 rounded-2xl bg-gradient-to-br from-rose-500 to-red-600 shadow-lg shadow-rose-600/30 flex items-center justify-center text-white">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <div>
              <div className="text-[10px] font-black tracking-[0.2em] uppercase text-rose-600 mb-0.5">Veszélyes zóna</div>
              <h3 className="font-bold text-slate-900 text-[17px]">Rendszer visszaállítás</h3>
              <p className="text-sm text-slate-600 mt-1">
                Ezek a műveletek <span className="font-black text-rose-600">visszafordíthatatlanok</span>. Csak akkor használd, ha tiszta foglalási lappal szeretnél indulni.
              </p>
            </div>
          </div>

          <div className="rounded-2xl bg-white border border-rose-200 p-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <div className="shrink-0 w-10 h-10 rounded-xl bg-rose-100 border border-rose-200 flex items-center justify-center">
                  <Trash2 className="w-5 h-5 text-rose-600" />
                </div>
                <div>
                  <div className="font-bold text-slate-900 text-[14px]">Csak a foglalások törlése</div>
                  <div className="text-[12px] text-slate-500 mt-0.5 max-w-sm">
                    Véglegesen törli az összes foglalást — a diszpécserek és a partnercégek portáljain is eltűnnek. A diszpécserek, partnerek, sofőrök, járművek, árak és a napló <span className="font-black text-emerald-700">megmaradnak</span>. Jelenlegi foglalások: <span className="font-black text-slate-900">{totalBookings} db</span>
                  </div>
                </div>
              </div>
              <button
                onClick={onDeleteAll}
                className="shrink-0 flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-rose-600 to-red-700 text-white text-[12px] font-black tracking-widest uppercase shadow-lg shadow-rose-600/30 hover:-translate-y-0.5 hover:shadow-xl hover:shadow-rose-600/40 transition-all"
              >
                <Trash2 className="w-4 h-4" />
                Összes törlése
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="rounded-3xl border border-slate-200 bg-slate-50/60 p-6 flex items-center gap-4">
          <div className="shrink-0 w-12 h-12 rounded-2xl bg-slate-100 border border-slate-200 flex items-center justify-center">
            <svg className="w-5 h-5 text-slate-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M16.5 10.5V6.75a4.5 4.5 0 10-9 0v3.75m-.75 11.25h10.5a2.25 2.25 0 002.25-2.25v-6.75a2.25 2.25 0 00-2.25-2.25H6.75a2.25 2.25 0 00-2.25 2.25v6.75a2.25 2.25 0 002.25 2.25z" />
            </svg>
          </div>
          <div>
            <div className="font-bold text-slate-700">Veszélyes műveletek</div>
            <div className="text-[12px] text-slate-500 mt-0.5">Ehhez a szekciókhoz admin jogosultság szükséges.</div>
          </div>
        </div>
      )}
    </div>
  );
}
