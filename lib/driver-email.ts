/**
 * Sofőri értesítő e-mailek (egy út + közös fuvar).
 * Cél: telefonon, egy pillantásra olvasható legyen – nagy időpont, útvonal, egy érintéssel hívás és navigáció.
 * Csak táblázat + inline stílus, hogy Outlookban és Gmailben is ugyanúgy nézzen ki.
 */
import { readAdditionalPassengers, readExtraPickups, type AdditionalPassenger, type ExtraPickup } from "./passengers";
import { resolvePartnerMeta } from "./partner-meta";
import { formatPrice } from "./currency";

const FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
const INK = "#0b1220";
const MUTED = "#64748b";
const LINE = "#e5e9f0";
const BLUE = "#1d4ed8";
const GREEN = "#059669";
const RED = "#e11d48";

/** A megrendelő cég a sofőri levél tetején: rövid név + a cég színe. */
export interface DriverEmailPartner {
  label: string;
  color: string;
}

const PARTNER_COLORS: Record<string, string> = {
  blue: "#1d4ed8",
  cyan: "#0e7490",
  sky: "#0369a1",
  rose: "#be123c",
  green: "#15803d",
  teal: "#0f766e",
  indigo: "#4338ca",
  lime: "#4d7c0f",
  emerald: "#047857",
};

export function driverEmailPartner(booking: {
  portal?: string | null;
  companyName?: string | null;
  travelerEmail?: string | null;
  userEmail?: string | null;
}): DriverEmailPartner | undefined {
  const meta = resolvePartnerMeta(booking);
  if (meta) return { label: meta.short, color: PARTNER_COLORS[meta.accent] || "#334155" };
  const name = String(booking.companyName || "").trim();
  return name ? { label: name, color: "#334155" } : undefined;
}

/** Nagy, színes cégsáv – a sofőr azonnal lássa, melyik cég utasa. */
function partnerBand(partner: DriverEmailPartner | undefined, fullName?: string): string {
  if (!partner) return "";
  const full = String(fullName || "").trim();
  const showFull = full && full.toLowerCase() !== partner.label.toLowerCase();
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="background:${partner.color};border-radius:12px;"><tr><td style="padding:11px 16px 12px;">
    <div style="font-size:10px;line-height:14px;font-weight:700;letter-spacing:1.4px;text-transform:uppercase;color:#ffffff;opacity:0.8;">Megrendelő cég</div>
    <div style="font-size:26px;line-height:31px;font-weight:800;letter-spacing:-0.3px;color:#ffffff;">${esc(partner.label)}</div>
    ${showFull ? `<div style="font-size:12px;line-height:17px;color:#ffffff;opacity:0.85;">${esc(full)}</div>` : ""}
  </td></tr></table>`;
}

function esc(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function escMultiline(value: unknown): string {
  return esc(String(value ?? "").trim()).replace(/\r?\n/g, "<br>");
}

const MONTHS = ["jan.", "febr.", "márc.", "ápr.", "máj.", "jún.", "júl.", "aug.", "szept.", "okt.", "nov.", "dec."];
const DAYS = ["vasárnap", "hétfő", "kedd", "szerda", "csütörtök", "péntek", "szombat"];

/** "2026-12-11" → { short: "dec. 11.", day: "péntek", full: "2026. dec. 11., péntek" }. Ismeretlen formátumnál a nyers érték marad. */
export function formatDriverDate(raw: string): { short: string; day: string; full: string } {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(raw || "").trim());
  if (!m) return { short: String(raw || ""), day: "", full: String(raw || "") };
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const date = new Date(Date.UTC(y, mo - 1, d));
  if (mo < 1 || mo > 12 || date.getUTCDate() !== d) return { short: raw, day: "", full: raw };
  const short = `${MONTHS[mo - 1]} ${d}.`;
  const day = DAYS[date.getUTCDay()];
  return { short, day, full: `${y}. ${short}, ${day}` };
}

function telHref(phone: string): string {
  const cleaned = phone.replace(/[^\d+]/g, "");
  return cleaned.replace(/\D/g, "").length >= 6 ? `tel:${cleaned}` : "";
}

function mapsHref(address: string): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address.trim())}`;
}

function label(text: string, color = MUTED): string {
  return `<div style="font-size:10px;line-height:14px;font-weight:700;letter-spacing:1.4px;text-transform:uppercase;color:${color};">${text}</div>`;
}

function pill(text: string, bg: string, color: string): string {
  return `<span style="display:inline-block;padding:3px 9px;border-radius:999px;background:${bg};color:${color};font-size:11px;line-height:16px;font-weight:700;white-space:nowrap;">${text}</span>`;
}

function navLink(address: string): string {
  if (!address.trim()) return "";
  return `<a href="${esc(mapsHref(address))}" style="display:inline-block;margin-top:6px;font-size:12px;line-height:16px;font-weight:700;color:${BLUE};text-decoration:none;">Navigáció&nbsp;&rsaquo;</a>`;
}

function phoneLink(phone: string | undefined): string {
  const p = String(phone || "").trim();
  if (!p) return "";
  const href = telHref(p);
  const style = `font-size:13px;line-height:18px;font-weight:700;color:${BLUE};text-decoration:none;white-space:nowrap;`;
  return href ? `<a href="${esc(href)}" style="${style}">${esc(p)}</a>` : `<span style="${style}">${esc(p)}</span>`;
}

/** Teljes szélességű hívógomb – vezetés közben is könnyű eltalálni. */
function callButton(phone: string | undefined): string {
  const p = String(phone || "").trim();
  if (!p) return "";
  const href = telHref(p);
  const style = `display:block;margin-top:10px;padding:11px 14px;border-radius:10px;background:${INK};color:#ffffff;font-size:15px;line-height:20px;font-weight:700;text-align:center;text-decoration:none;`;
  const text = `&#9742;&nbsp; Hívás · ${esc(p)}`;
  return href ? `<a href="${esc(href)}" style="${style}">${text}</a>` : `<div style="${style}">${text}</div>`;
}

/** Felvétel → érkezés, bal oldalon színes pöttyökkel összekötve. */
function routeBlock(from: string, to: string, flightNumber?: string): string {
  const dot = (color: string) =>
    `<div style="width:10px;height:10px;border-radius:50%;background:${color};margin:3px auto 0;font-size:0;line-height:0;">&nbsp;</div>`;
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%">
    <tr>
      <td width="22" valign="top" style="width:22px;padding-top:1px;">${dot(GREEN)}</td>
      <td valign="top" style="padding:0 0 14px 6px;">
        ${label("Felvétel", GREEN)}
        <div style="font-size:16px;line-height:22px;font-weight:700;color:${INK};margin-top:2px;">${esc(from)}</div>
        ${navLink(from)}
      </td>
    </tr>
    <tr>
      <td width="22" valign="top" style="width:22px;padding-top:1px;">${dot(RED)}</td>
      <td valign="top" style="padding:0 0 0 6px;">
        ${label("Érkezés", RED)}
        <div style="font-size:16px;line-height:22px;font-weight:700;color:${INK};margin-top:2px;">${esc(to)}</div>
        ${flightNumber ? `<div style="margin-top:6px;">${pill(`&#9992;&nbsp; ${esc(flightNumber)}`, "#eff6ff", BLUE)}</div>` : ""}
        ${navLink(to)}
      </td>
    </tr>
  </table>`;
}

/** Egy sorban 2–4 adat (pl. utasok, csomag, jármű), egyenlő szélességű cellákban. */
function factStrip(items: Array<{ label: string; value: string }>, footer?: { label: string; value: string }): string {
  const width = Math.floor(100 / items.length);
  const cells = items
    .map(
      (it, i) =>
        `<td width="${width}%" valign="top" style="padding:11px 10px 12px 14px;${i > 0 ? `border-left:1px solid ${LINE};` : ""}">${label(it.label)}<div style="font-size:16px;line-height:21px;font-weight:700;color:${INK};margin-top:2px;">${it.value}</div></td>`
    )
    .join("");
  const foot = footer
    ? `<tr><td colspan="${items.length}" style="padding:10px 14px 11px;border-top:1px solid ${LINE};"><table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%"><tr><td valign="middle" width="62" style="width:62px;">${label(footer.label)}</td><td valign="middle" style="font-size:15px;line-height:20px;font-weight:700;color:${INK};">${footer.value}</td></tr></table></td></tr>`
    : "";
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="border:1px solid ${LINE};border-radius:12px;background:#f8fafc;"><tr>${cells}</tr>${foot}</table>`;
}

/** Fizetés a sofőr szemével: mivel fizet az utas, mennyit, és kell-e a helyszínen pénzt kérni. */
export interface DriverEmailPayment {
  paymentMethod?: "card" | "bank" | "cash" | string;
  price?: number | null;
  priceCurrency?: string | null;
  transferType?: "standard" | "executive" | string;
}

function paymentBox(pay: DriverEmailPayment | undefined, compact = false): string {
  if (!pay) return "";
  const method = pay.paymentMethod;
  const amount = typeof pay.price === "number" && pay.price > 0 ? formatPrice(pay.price, pay.priceCurrency) : "";
  const cash = method === "cash";
  const methodLabel = cash ? "Készpénz" : method === "card" ? "Bankkártya" : method === "bank" ? "Banki átutalás" : "";
  const typeLabel = pay.transferType === "executive" ? "Executive" : pay.transferType === "standard" ? "Standard" : "";
  if (!methodLabel && !amount && !typeLabel) return "";
  const hint = cash
    ? `Az utas a helyszínen, készpénzben fizet${amount ? ` – <strong>${esc(amount)}</strong> a beszedendő összeg` : ""}.`
    : method === "bank"
      ? "Átutalással fizet – a helyszínen nem kell pénzt kérni."
      : method === "card"
        ? "Bankkártyával fizet."
        : "";
  const bg = cash ? "#fef2f2" : "#f0fdf4";
  const border = cash ? "#fecaca" : "#bbf7d0";
  const strong = cash ? "#b91c1c" : "#166534";
  const cells = [
    methodLabel ? { l: "Fizetés", v: esc(methodLabel) } : null,
    amount ? { l: cash ? "Beszedendő" : "Összeg", v: esc(amount) } : null,
    typeLabel ? { l: "Típus", v: typeLabel } : null,
  ].filter((x): x is { l: string; v: string } => Boolean(x));
  const width = Math.floor(100 / cells.length);
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="margin-top:${compact ? 10 : 14}px;border:1px solid ${border};border-radius:12px;background:${bg};">
    <tr>${cells
      .map(
        (c, i) =>
          `<td width="${width}%" valign="top" style="padding:10px 6px 10px 12px;${i > 0 ? `border-left:1px solid ${border};` : ""}">${label(c.l, strong)}<div style="font-size:15px;line-height:20px;font-weight:800;color:${INK};margin-top:2px;">${c.v}</div></td>`
      )
      .join("")}</tr>
    ${hint ? `<tr><td colspan="${cells.length}" style="padding:8px 14px 10px;border-top:1px solid ${border};font-size:13px;line-height:18px;font-weight:${cash ? 700 : 400};color:${strong};">${hint}</td></tr>` : ""}
  </table>`;
}

function extraPassengers(passengers: unknown, compact = false): string {
  const list = readAdditionalPassengers(passengers);
  if (list.length === 0) return "";
  const rows = list
    .map(
      (p, i) => `<tr>
        <td valign="top" style="padding:8px 0;${i > 0 ? `border-top:1px solid ${LINE};` : ""}">
          <div style="font-size:14px;line-height:19px;font-weight:700;color:${INK};"><span style="color:${MUTED};font-weight:700;">${i + 2}.</span> ${esc(p.name)}</div>
          ${p.pickupAddress ? `<div style="font-size:12px;line-height:17px;color:#b45309;font-weight:700;margin-top:2px;">Külön felvétel${p.pickupTime ? ` <span style="color:${INK};font-weight:800;">${esc(p.pickupTime)}</span>` : ""}: ${esc(p.pickupAddress)} &nbsp;<a href="${esc(mapsHref(p.pickupAddress))}" style="color:${BLUE};text-decoration:none;">Navigáció&nbsp;&rsaquo;</a></div>` : ""}
        </td>
        <td valign="top" align="right" style="padding:8px 0 8px 10px;${i > 0 ? `border-top:1px solid ${LINE};` : ""}">${phoneLink(p.phone)}</td>
      </tr>`
    )
    .join("");
  return `<div style="margin-top:${compact ? 10 : 14}px;padding:10px 14px 4px;border:1px solid ${LINE};border-radius:12px;">${label(`További utasok · ${list.length} fő`)}<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%">${rows}</table></div>`;
}

/** A diszpécser által felvett további felvételi pontok (idővel) egy foglaláson. */
function extraPickupsBox(pickups: unknown, compact = false): string {
  const list = readExtraPickups(pickups);
  if (list.length === 0) return "";
  const rows = list
    .map(
      (p, i) => `<tr>
        <td valign="top" width="54" style="width:54px;padding:8px 0;${i > 0 ? `border-top:1px solid ${LINE};` : ""}font-size:15px;line-height:19px;font-weight:800;color:${INK};white-space:nowrap;">${p.time ? esc(p.time) : "–"}</td>
        <td valign="top" style="padding:8px 0;${i > 0 ? `border-top:1px solid ${LINE};` : ""}">
          <div style="font-size:14px;line-height:19px;font-weight:700;color:${INK};">${esc(p.address)}</div>
          ${p.note ? `<div style="font-size:12px;line-height:17px;color:${MUTED};margin-top:1px;">${esc(p.note)}</div>` : ""}
          <div style="font-size:12px;line-height:17px;margin-top:2px;"><a href="${esc(mapsHref(p.address))}" style="color:${BLUE};text-decoration:none;font-weight:700;">Navigáció&nbsp;&rsaquo;</a></div>
        </td>
      </tr>`
    )
    .join("");
  return `<div style="margin-top:${compact ? 10 : 14}px;padding:10px 14px 4px;border:1px solid #fde68a;border-radius:12px;background:#fffbeb;">${label(`További felvételi pontok · ${list.length} db`, "#b45309")}<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%">${rows}</table></div>`;
}

interface PickupPoint {
  date: string;
  time: string;
  address: string;
  who: string;
  code: string;
  /** Rendezéshez: a foglalás saját ideje és a ponton belüli sorszám (idő nélküli pontok a foglalásuk után jönnek). */
  baseKey: string;
  seq: number;
}

/** Egy foglalás összes felvételi pontja: fő cím, az utasok saját címei, a diszpécser további pontjai. */
function pickupPointsOf(s: {
  bookingCode: string;
  travelerName: string;
  pickupDate: string;
  pickupTime: string;
  fromAddress: string;
  additionalPassengers?: unknown;
  extraPickups?: unknown;
}): PickupPoint[] {
  const baseKey = `${s.pickupDate || "9999-99-99"} ${s.pickupTime || "99:99"}`;
  const out: PickupPoint[] = [
    { date: s.pickupDate, time: s.pickupTime || "", address: s.fromAddress, who: s.travelerName, code: s.bookingCode, baseKey, seq: 0 },
  ];
  for (const p of readAdditionalPassengers(s.additionalPassengers)) {
    if (!p.pickupAddress) continue;
    out.push({ date: s.pickupDate, time: p.pickupTime || "", address: p.pickupAddress, who: p.name, code: s.bookingCode, baseKey, seq: out.length });
  }
  for (const e of readExtraPickups(s.extraPickups)) {
    out.push({ date: s.pickupDate, time: e.time || "", address: e.address, who: e.note || "", code: s.bookingCode, baseKey, seq: out.length });
  }
  return out;
}

/** Időrendbe teszi a felvételi pontokat; az idő nélküli pont a saját foglalása idejéhez igazodik. */
function sortPickupPoints(points: PickupPoint[]): PickupPoint[] {
  const key = (p: PickupPoint) => (p.time ? `${p.date || "9999-99-99"} ${p.time}` : p.baseKey);
  return points
    .map((p, i) => ({ p, i }))
    .sort((a, b) => key(a.p).localeCompare(key(b.p)) || (a.p.code === b.p.code ? a.p.seq - b.p.seq : a.i - b.i))
    .map((x) => x.p);
}

/** A teljes felvételi sorrend egy listában (időrendben) – akkor kell, ha egy foglaláson belül több felvételi pont van. */
function pickupTimeline(points: PickupPoint[], multiDay: boolean): string {
  const rows = points
    .map((p, i) => {
      const d = formatDriverDate(p.date);
      const border = i > 0 ? `border-top:1px solid ${LINE};` : "";
      return `<tr>
        <td valign="top" width="24" style="width:24px;padding:9px 0;${border}font-size:12px;line-height:20px;font-weight:800;color:${MUTED};">${i + 1}.</td>
        <td valign="top" width="58" style="width:58px;padding:9px 0;${border}font-size:17px;line-height:20px;font-weight:800;letter-spacing:-0.3px;color:${p.time ? INK : "#b45309"};white-space:nowrap;">${p.time ? esc(p.time) : "–"}${multiDay ? `<div style="font-size:10px;line-height:13px;font-weight:700;letter-spacing:0;color:${MUTED};">${esc(d.short)}</div>` : ""}</td>
        <td valign="top" style="padding:9px 0;${border}">
          <div style="font-size:14px;line-height:19px;font-weight:700;color:${INK};">${esc(p.address)}</div>
          <div style="font-size:12px;line-height:17px;color:${MUTED};margin-top:1px;">${[p.who ? esc(p.who) : "", `#${esc(p.code)}`].filter(Boolean).join(" · ")} &nbsp;<a href="${esc(mapsHref(p.address))}" style="color:${BLUE};text-decoration:none;font-weight:700;">Navigáció&nbsp;&rsaquo;</a></div>
        </td>
      </tr>`;
    })
    .join("");
  const missing = points.some((p) => !p.time);
  return `<div style="margin-top:16px;padding:12px 14px 6px;border:2px solid ${INK};border-radius:14px;">
    ${label(`Felvételi sorrend · ${points.length} cím`, INK)}
    <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="margin-top:4px;">${rows}</table>
    ${missing ? `<div style="padding:6px 0 8px;font-size:12px;line-height:17px;color:#b45309;font-weight:700;">Ahol nincs idő megadva, kérdezz rá a diszpécsernél.</div>` : ""}
  </div>`;
}

function noteBox(title: string, text: string | undefined, compact = false): string {
  const t = String(text || "").trim();
  if (!t) return "";
  return `<div style="margin-top:${compact ? 10 : 14}px;padding:11px 14px;border-radius:12px;background:#fffbeb;border:1px solid #fde68a;">${label(title, "#b45309")}<div style="font-size:14px;line-height:20px;color:#451a03;margin-top:3px;">${escMultiline(t)}</div></div>`;
}

/** Technikai kapcsolattartó a sofőri levelek alján. Üres telefonszám / e-mail esetén az adott gomb kimarad. */
const SUPPORT = {
  name: "Balogh Sebastian",
  phone: "+36 30 665 4135",
  email: "balogh.sebastian@pannonguard.hu",
};

function supportBlock(): string {
  const tel = SUPPORT.phone ? telHref(SUPPORT.phone) : "";
  const btn = (href: string, text: string, dark: boolean) =>
    `<a href="${esc(href)}" style="display:block;padding:10px 12px;border-radius:10px;background:${dark ? INK : "#ffffff"};border:1px solid ${dark ? INK : "#cbd5e1"};color:${dark ? "#ffffff" : INK};font-size:14px;line-height:19px;font-weight:700;text-align:center;text-decoration:none;">${text}</a>`;
  const buttons = [
    tel ? btn(tel, `&#9742;&nbsp; ${esc(SUPPORT.phone)}`, true) : "",
    SUPPORT.email ? btn(`mailto:${SUPPORT.email}`, `<span style="font-size:13px;">${esc(SUPPORT.email)}</span>`, false) : "",
  ].filter(Boolean);
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="margin-top:12px;border:1px solid ${LINE};border-radius:12px;background:#ffffff;"><tr><td style="padding:12px 14px 14px;">
    ${label("Technikai segítség")}
    <div style="font-size:16px;line-height:22px;font-weight:700;color:${INK};margin-top:2px;">${esc(SUPPORT.name)}</div>
    <div style="font-size:12px;line-height:17px;color:${MUTED};">Ha a sofőri felület vagy az értesítés nem működik, őt keresd.</div>
    ${buttons.map((b) => `<div style="margin-top:8px;">${b}</div>`).join("")}
  </td></tr></table>`;
}

function shell(opts: { title: string; preheader: string; header: string; body: string }): string {
  return `<!DOCTYPE html>
<html lang="hu">
<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><meta name="color-scheme" content="light only"><title>${opts.title}</title></head>
<body style="margin:0;padding:0;background:#eef1f6;font-family:${FONT};color:${INK};-webkit-text-size-adjust:100%;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;font-size:1px;line-height:1px;color:#eef1f6;">${opts.preheader}</div>
  <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="background:#eef1f6;">
    <tr><td align="center" style="padding:20px 10px;">
      <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="max-width:560px;background:#ffffff;border-radius:18px;overflow:hidden;border:1px solid #dde3ec;">
        <tr><td style="padding:16px 22px 15px;background:#060a13;border-bottom:1px solid #1e293b;">
          <div style="font-size:21px;line-height:26px;font-weight:800;letter-spacing:0.2px;color:#ffffff;">Pannon Transfer <span style="color:#fbbf24;">Komplexx</span></div>
          <div style="font-size:12px;line-height:17px;font-weight:700;letter-spacing:3px;text-transform:uppercase;color:#93c5fd;margin-top:2px;">Sofőr modul</div>
        </td></tr>
        <tr><td style="padding:18px 22px 22px;background:${INK};">${opts.header}</td></tr>
        <tr><td style="padding:20px 22px 22px;">${opts.body}</td></tr>
        <tr><td style="padding:14px 22px;background:#f8fafc;border-top:1px solid ${LINE};font-size:12px;line-height:18px;color:${MUTED};">
          Nyisd meg a sofőri felületet, és nyomd meg a <strong style="color:${INK};">„Láttam az utat”</strong> gombot.
          ${supportBlock()}
          <div style="margin-top:6px;color:#94a3b8;">Pannon Transfer Komplexx · Sofőr modul · automatikus értesítés</div>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;
}

function headerBlock(opts: { kicker: string; code: string; big: string; bigSize?: number; sub: string; greeting: string }): string {
  const size = opts.bigSize || 46;
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%">
    <tr>
      <td valign="middle" style="font-size:12px;line-height:16px;font-weight:700;letter-spacing:1.6px;text-transform:uppercase;color:#93c5fd;">${opts.kicker}</td>
      <td valign="middle" align="right"><span style="display:inline-block;padding:4px 10px;border-radius:999px;background:#1e293b;color:#e2e8f0;font-size:12px;line-height:16px;font-weight:700;white-space:nowrap;">${opts.code}</span></td>
    </tr>
  </table>
  <div style="font-size:${size}px;line-height:${size + 4}px;font-weight:800;letter-spacing:-1px;color:#ffffff;margin-top:10px;white-space:nowrap;">${opts.big}</div>
  <div style="font-size:16px;line-height:22px;font-weight:700;color:#e2e8f0;margin-top:2px;">${opts.sub}</div>
  <div style="font-size:13px;line-height:18px;color:#94a3b8;margin-top:10px;">${opts.greeting}</div>`;
}

export interface DriverAssignmentEmailParams {
  bookingCode: string;
  driverName: string;
  travelerName: string;
  travelerPhone: string;
  companyName?: string;
  /** Megrendelő cég (rövid név + szín) – lásd driverEmailPartner(). */
  partner?: DriverEmailPartner;
  /** Fizetési mód, ár, transzfer típus. */
  payment?: DriverEmailPayment;
  pickupDate: string;
  pickupTime: string;
  fromAddress: string;
  toAddress: string;
  toType?: "airport" | "other";
  flightNumber?: string;
  travelers: number;
  luggage: number;
  assignedVehicleName?: string;
  comment?: string;
  additionalPassengers?: AdditionalPassenger[];
  /** További felvételi pontok saját idővel (a diszpécser veszi fel). */
  extraPickups?: ExtraPickup[];
  /** Ha az út egy közös fuvar (összeültetés) része. */
  rideGroup?: { code: string; kind?: "shared" | "chain"; order?: number; size?: number };
}

export function buildDriverAssignmentEmail(params: DriverAssignmentEmailParams): string {
  const date = formatDriverDate(params.pickupDate);
  const rg = params.rideGroup;
  const rgBanner = rg
    ? `<div style="margin-bottom:14px;padding:10px 14px;border-radius:12px;background:#eef2ff;border:1px solid #c7d2fe;font-size:13px;line-height:19px;color:#3730a3;"><strong>${rg.kind === "chain" ? "Összekötött utak" : "Közös autó"} · ${esc(rg.code)}</strong>${rg.order && rg.size ? ` · ${rg.order}. út a ${rg.size}-ból` : ""}<br>${rg.kind === "chain" ? "Ugyanezzel az autóval, egymás után viszed le az utakat." : "Más utasokkal együtt, egy autóban utazik."}</div>`
    : "";

  const passenger = `<div style="margin-top:14px;padding:12px 14px 14px;border:1px solid ${LINE};border-radius:12px;">
    ${label("Utas")}
    <div style="font-size:18px;line-height:24px;font-weight:700;color:${INK};margin-top:2px;">${esc(params.travelerName)}</div>
    ${callButton(params.travelerPhone)}
  </div>`;

  const partner = params.partner || driverEmailPartner({ companyName: params.companyName });
  const band = partnerBand(partner, params.companyName);
  const body = `${band}${band ? `<div style="height:16px;line-height:16px;font-size:0;">&nbsp;</div>` : ""}${rgBanner}
    ${routeBlock(params.fromAddress, params.toAddress, params.flightNumber)}
    <div style="height:16px;line-height:16px;font-size:0;">&nbsp;</div>
    ${factStrip([
      { label: "Utasok", value: `${Number(params.travelers) || 0} fő` },
      { label: "Csomag", value: `${Number(params.luggage) || 0} db` },
    ], { label: "Jármű", value: esc(params.assignedVehicleName || "Nincs megadva") })}
    ${paymentBox(params.payment)}
    ${passenger}
    ${extraPassengers(params.additionalPassengers)}
    ${extraPickupsBox(params.extraPickups)}
    ${noteBox("Diszpécseri megjegyzés", params.comment)}`;

  return shell({
    title: `Új fuvar · #${esc(params.bookingCode)}`,
    preheader: esc(`${date.short} ${params.pickupTime} · ${params.fromAddress} → ${params.toAddress} · ${params.travelerName}`),
    header: headerBlock({
      kicker: "Új fuvar",
      code: `#${esc(params.bookingCode)}`,
      big: esc(params.pickupTime),
      sub: esc(date.full),
      greeting: `Kedves ${esc(params.driverName)}, ezt az utat hozzád rendeltük.`,
    }),
    body,
  });
}

export interface DriverRideGroupEmailParams {
  groupCode: string;
  kind: "shared" | "chain";
  driverName: string;
  vehicleName?: string;
  note?: string;
  stops: Array<{
    bookingCode: string;
    travelerName: string;
    travelerPhone?: string;
    companyName?: string;
    partner?: DriverEmailPartner;
    payment?: DriverEmailPayment;
    pickupDate: string;
    pickupTime: string;
    fromAddress: string;
    toAddress: string;
    flightNumber?: string;
    travelers: number;
    luggage: number;
    comment?: string;
    additionalPassengers?: AdditionalPassenger[];
    extraPickups?: ExtraPickup[];
  }>;
}

/** Összeültetés (közös fuvar): EGY összesítő e-mail a sofőrnek a teljes fuvarról, a megállókkal sorrendben. */
export function buildDriverRideGroupEmail(params: DriverRideGroupEmailParams): string {
  const { groupCode, kind, driverName, vehicleName, stops } = params;
  const totalPax = stops.reduce((s, x) => s + (Number(x.travelers) || 0), 0);
  const totalLuggage = stops.reduce((s, x) => s + (Number(x.luggage) || 0), 0);
  const uniqueDates = Array.from(new Set(stops.map((s) => s.pickupDate)));
  const multiDay = uniqueDates.length > 1;
  const firstDate = formatDriverDate(stops[0]?.pickupDate || "");
  // Ha bármelyik foglaláson belül több felvételi pont van, a levél elejére időrendes felvételi lista kerül.
  const allPoints = sortPickupPoints(stops.flatMap((s) => pickupPointsOf(s)));
  const showTimeline = kind !== "chain" && allPoints.length > stops.length;
  const timedPoints = allPoints.filter((p) => p.time);
  const firstTime = (showTimeline ? timedPoints[0]?.time : "") || stops[0]?.pickupTime || "";
  const lastTime = (showTimeline ? timedPoints[timedPoints.length - 1]?.time : "") || stops[stops.length - 1]?.pickupTime || "";
  const bigTime = stops.length > 1 && lastTime && lastTime !== firstTime ? `${esc(firstTime)}<span style="color:#64748b;">&nbsp;–&nbsp;</span>${esc(lastTime)}` : esc(firstTime);

  const stopCards = stops
    .map((s, i) => {
      const d = formatDriverDate(s.pickupDate);
      const sp = s.partner || driverEmailPartner({ companyName: s.companyName });
      return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="margin-top:12px;border:1px solid ${LINE};border-radius:14px;">
        <tr><td style="padding:12px 14px;background:#f8fafc;border-bottom:1px solid ${LINE};border-radius:14px 14px 0 0;">
          <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%"><tr>
            <td valign="middle" width="34" style="width:34px;"><div style="width:26px;height:26px;line-height:26px;text-align:center;border-radius:8px;background:${INK};color:#ffffff;font-size:13px;font-weight:800;">${i + 1}</div></td>
            <td valign="middle"><span style="font-size:22px;line-height:26px;font-weight:800;letter-spacing:-0.5px;color:${INK};">${esc(s.pickupTime)}</span>${multiDay ? `<span style="font-size:12px;line-height:26px;font-weight:700;color:${MUTED};">&nbsp; ${esc(d.short)} ${esc(d.day)}</span>` : ""}</td>
            <td valign="middle" align="right" style="font-size:12px;line-height:16px;font-weight:700;color:${MUTED};white-space:nowrap;">#${esc(s.bookingCode)}</td>
          </tr></table>
        </td></tr>
        <tr><td style="padding:12px 14px 14px;">
          ${sp ? `<div style="margin-bottom:10px;"><span style="display:inline-block;padding:5px 14px 6px;border-radius:9px;background:${sp.color};color:#ffffff;font-size:20px;line-height:25px;font-weight:800;letter-spacing:-0.2px;">${esc(sp.label)}</span></div>` : ""}
          <div style="font-size:17px;line-height:22px;font-weight:700;color:${INK};">${esc(s.travelerName)}</div>
          <div style="font-size:12px;line-height:17px;color:${MUTED};">${[s.companyName && (!sp || s.companyName.trim().toLowerCase() !== sp.label.toLowerCase()) ? esc(s.companyName) : "", `${Number(s.travelers) || 0} fő`, `${Number(s.luggage) || 0} csomag`].filter(Boolean).join(" · ")}</div>
          ${callButton(s.travelerPhone)}
          <div style="height:14px;line-height:14px;font-size:0;">&nbsp;</div>
          ${routeBlock(s.fromAddress, s.toAddress, s.flightNumber)}
          ${paymentBox(s.payment, true)}
          ${extraPassengers(s.additionalPassengers, true)}
          ${extraPickupsBox(s.extraPickups, true)}
          ${noteBox("Megjegyzés", s.comment, true)}
        </td></tr>
      </table>`;
    })
    .join("");

  const partnerList = stops
    .map((s) => s.partner || driverEmailPartner({ companyName: s.companyName }))
    .filter((x): x is DriverEmailPartner => Boolean(x))
    .filter((x, i, arr) => arr.findIndex((y) => y.label === x.label) === i);
  const groupPartners = partnerList.length
    ? `<div style="margin-top:12px;">${label(partnerList.length > 1 ? "Megrendelő cégek" : "Megrendelő cég")}<div style="margin-top:4px;">${partnerList
        .map(
          (x) =>
            `<span style="display:inline-block;margin:0 6px 6px 0;padding:5px 14px 6px;border-radius:9px;background:${x.color};color:#ffffff;font-size:20px;line-height:25px;font-weight:800;">${esc(x.label)}</span>`
        )
        .join("")}</div></div>`
    : "";

  const body = `${factStrip([
      { label: "Utak", value: `${stops.length} db` },
      { label: "Utasok", value: `${totalPax} fő` },
      { label: "Csomag", value: `${totalLuggage} db` },
    ], { label: "Jármű", value: esc(vehicleName || "Nincs megadva") })}
    ${groupPartners}
    <div style="margin-top:16px;font-size:13px;line-height:19px;font-weight:700;color:#334155;">${
      kind === "chain"
        ? "Az utakat egymás után, ebben a sorrendben viszed le:"
        : showTimeline
          ? "Az utasok egy autóban utaznak. A címeket ebben a sorrendben veszed fel:"
          : "Az utasok egy autóban utaznak. A felvétel sorrendje:"
    }</div>
    ${showTimeline ? `${pickupTimeline(allPoints, multiDay)}<div style="margin-top:16px;font-size:13px;line-height:19px;font-weight:700;color:#334155;">A foglalások részletei:</div>` : ""}
    ${stopCards}`;

  return shell({
    title: `Közös fuvar · ${esc(groupCode)}`,
    preheader: esc(`${firstDate.short} ${firstTime} · ${stops.length} út · ${totalPax} fő · ${stops.map((s) => s.travelerName).join(", ")}`),
    header: headerBlock({
      kicker: kind === "chain" ? "Összekötött utak" : "Közös autó",
      code: esc(groupCode),
      big: bigTime,
      bigSize: bigTime.includes("&nbsp;") ? 34 : 46,
      sub: multiDay ? esc(uniqueDates.map((x) => formatDriverDate(x).short).join(" · ")) : esc(firstDate.full),
      greeting: `Kedves ${esc(driverName)}, ezt a közös fuvart hozzád rendeltük.`,
    }),
    body,
  });
}
