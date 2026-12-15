/**
 * Egységes kapcsolati blokk MINDEN kimenő e-mailben (utas, sofőr, partner, belső).
 *
 *   1. Diszpécserközpont – utazás, foglalás, időpont, sofőr, bármi az úttal kapcsolatban.
 *   2. Technikai segítség – csak ha a rendszerrel van gond (belépés, link, e-mail).
 *
 * Kétféleképp kerül a levélbe:
 *   - a cégek saját arculatú sablonjai a kártyán belül hívják: contactBlockHtml({ ...színek })
 *   - minden más levél aljára a központi sendEmail() teszi oda (withContactFooter).
 * A blokk jelölőt hordoz, így egy levélbe sosem kerül kétszer. Adatváltozáskor csak ezt a fájlt kell átírni.
 */

export const DISPATCH_CONTACT = {
  phone: "+36 30 153 4190",
  phoneHref: "+36301534190",
  email: "pannontransfer@pannonguard.hu",
};

export const TECH_CONTACT = {
  name: "Balog Sebastian Máté",
  phone: "+36 30 665 4135",
  phoneHref: "+36306654135",
  email: "balogh.sebastian@pannonguard.hu",
};

const MARKER = "data-pt-contact";

export type ContactLang = "hu" | "en" | "both";

export interface ContactBlockStyle {
  lang?: ContactLang;
  /** Linkek és kiemelések színe. */
  accent?: string;
  /** A kör alakú jel háttere / betűszíne. */
  badgeBg?: string;
  badgeFg?: string;
  /** Nevek, fő szöveg. */
  ink?: string;
  /** Magyarázó szöveg. */
  muted?: string;
  /** Kis címke színe. */
  label?: string;
  /** Elválasztó vonal. */
  line?: string;
  font?: string;
  /** Felső elválasztó vonal + térköz (kártyán belüli használathoz). */
  topBorder?: boolean;
}

const TEXT = {
  title: { hu: "Kapcsolat", en: "Contact", both: "Kapcsolat · Contact" },
  dispatchName: { hu: "Diszpécserközpont", en: "Dispatch centre", both: "Diszpécserközpont · Dispatch centre" },
  dispatchWhen: {
    hu: "Utazás, foglalás, időpont, sofőr – bármi az úttal kapcsolatban.",
    en: "Your trip, booking, pickup time or driver – anything about the journey.",
    both: "Utazás, foglalás, időpont, sofőr – bármi az úttal kapcsolatban.<br>Your trip, booking, pickup time or driver – anything about the journey.",
  },
  techRole: { hu: "Technikai segítség", en: "Technical support", both: "Technikai segítség · Technical support" },
  techWhen: {
    hu: "Csak technikai probléma esetén (belépés, link, e-mail, a rendszer hibája).",
    en: "Technical issues only (sign-in, links, e-mails, system errors).",
    both: "Csak technikai probléma esetén (belépés, link, e-mail, a rendszer hibája).<br>Technical issues only (sign-in, links, e-mails, system errors).",
  },
} as const;

function esc(s: string) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/** A kétkapcsolatos blokk – elöl a diszpécser, utána a technikai segítség. */
export function contactBlockHtml(style: ContactBlockStyle = {}): string {
  const lang = style.lang ?? "both";
  const accent = style.accent ?? "#0B3D91";
  const badgeBg = style.badgeBg ?? "#0B1F3A";
  const badgeFg = style.badgeFg ?? "#FFFFFF";
  const ink = style.ink ?? "#0F172A";
  const muted = style.muted ?? "#475569";
  const label = style.label ?? "#94A3B8";
  const line = style.line ?? "#E2E8F0";
  const font = style.font ?? "Arial,Helvetica,sans-serif";
  const a = (href: string, text: string, big = false) =>
    `<a href="${href}" style="color:${accent}; text-decoration:none; font-weight:700;${big ? " font-size:17px; letter-spacing:0.2px;" : ""}">${text}</a>`;
  const badge = (text: string, bg: string, fg: string) =>
    `<td width="46" valign="top" style="width:46px;"><div style="width:46px; height:46px; line-height:46px; text-align:center; background:${bg}; border-radius:23px; color:${fg}; font-family:${font}; font-size:15px; font-weight:700; letter-spacing:0.5px;">${text}</div></td>`;
  const person = (opts: { badge: string; bg: string; fg: string; name: string; when: string; lines: string[] }) =>
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
${badge(opts.badge, opts.bg, opts.fg)}
<td valign="top" style="padding-left:14px; font-family:${font}; font-size:13px; line-height:1.6; color:${muted};">
<div style="font-size:15px; font-weight:700; color:${ink};">${opts.name}</div>
<div style="padding-bottom:6px;">${opts.when}</div>
${opts.lines.map((l) => `<div>${l}</div>`).join("\n")}
</td></tr></table>`;

  return `<table ${MARKER}="1" role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"${style.topBorder ? ` style="border-top:1px solid ${line};"` : ""}><tr><td style="${style.topBorder ? "padding-top:22px;" : ""}">
<div style="font-family:${font}; font-size:10px; font-weight:700; letter-spacing:1.4px; text-transform:uppercase; color:${label}; margin-bottom:14px;">${TEXT.title[lang]}</div>
${person({
  badge: "&#9742;",
  bg: accent,
  fg: "#FFFFFF",
  name: TEXT.dispatchName[lang],
  when: TEXT.dispatchWhen[lang],
  lines: [a(`tel:${DISPATCH_CONTACT.phoneHref}`, DISPATCH_CONTACT.phone, true), a(`mailto:${DISPATCH_CONTACT.email}`, DISPATCH_CONTACT.email)],
})}
<div style="height:1px; line-height:1px; font-size:1px; background:${line}; margin:16px 0;">&nbsp;</div>
${person({
  badge: "BS",
  bg: badgeBg,
  fg: badgeFg,
  name: `${esc(TECH_CONTACT.name)} <span style="font-weight:400; color:${muted};">· ${TEXT.techRole[lang]}</span>`,
  when: TEXT.techWhen[lang],
  lines: [a(`mailto:${TECH_CONTACT.email}`, TECH_CONTACT.email), a(`tel:${TECH_CONTACT.phoneHref}`, TECH_CONTACT.phone)],
})}
</td></tr></table>`;
}

/** Önálló kártya azokhoz a levelekhez, amelyeknek nincs saját kapcsolati helye. */
export function contactFooterHtml(lang: ContactLang = "both"): string {
  return `
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0; padding:0; background:#EEF2F7;">
<tr><td align="center" style="padding:24px 12px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px; background:#FFFFFF; border:1px solid #E2E8F0; border-radius:14px;">
<tr><td style="padding:24px 26px;">
${contactBlockHtml({ lang })}
</td></tr>
</table>
</td></tr>
</table>`;
}

export function contactFooterText(): string {
  return [
    "",
    "----------------------------------------",
    "KAPCSOLAT / CONTACT",
    "",
    "Diszpécserközpont / Dispatch centre – utazás, foglalás, időpont, sofőr / anything about your trip:",
    `  ${DISPATCH_CONTACT.phone}`,
    `  ${DISPATCH_CONTACT.email}`,
    "",
    `${TECH_CONTACT.name} – csak technikai probléma esetén / technical issues only:`,
    `  ${TECH_CONTACT.email}`,
    `  ${TECH_CONTACT.phone}`,
  ].join("\n");
}

/** A HTML végére (a </body> elé) teszi a kártyát; ha a levélben már van kapcsolati blokk, nem nyúl hozzá. */
export function appendContactFooterHtml(html: string): string {
  if (!html || html.includes(MARKER)) return html;
  const block = contactFooterHtml();
  const idx = html.toLowerCase().lastIndexOf("</body>");
  return idx === -1 ? html + block : html.slice(0, idx) + block + html.slice(idx);
}

export function appendContactFooterText(text: string): string {
  if (!text || text.includes("KAPCSOLAT / CONTACT")) return text;
  return text + "\n" + contactFooterText();
}

/** A sendEmail() elején hívandó: a html és a text mezőt is kiegészíti. */
export function withContactFooter<T extends { html?: string; text?: string }>(options: T): T {
  return {
    ...options,
    html: options.html ? appendContactFooterHtml(options.html) : options.html,
    text: options.text ? appendContactFooterText(options.text) : options.text,
  };
}
