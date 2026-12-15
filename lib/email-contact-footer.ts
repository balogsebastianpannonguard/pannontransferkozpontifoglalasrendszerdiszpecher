/**
 * Egységes kapcsolati blokk minden kimenő e-mail aljára (utas, sofőr, partner, belső).
 *
 *  - Utazással, diszpécseri ügyekkel kapcsolatban: a diszpécserközpont.
 *  - Technikai probléma esetén: a fejlesztő.
 *
 * A központi sendEmail() hívja, ezért egyetlen sablonban sem kell külön szerepeltetni.
 * Ha az adatok változnak, csak itt kell átírni.
 */

export const DISPATCH_CONTACT = {
  phone: "+36 30 153 4190",
  phoneHref: "+36301534190",
  email: "pannontransfer@pannonguard.hu",
};

export const TECH_CONTACT = {
  phone: "+36 30 665 4135",
  phoneHref: "+36306654135",
  email: "balogh.sebastian@pannonguard.hu",
};

const MARKER = "data-pt-contact-footer";

const link = (href: string, label: string) =>
  `<a href="${href}" style="color:#0B3D91;text-decoration:none;font-weight:bold;">${label}</a>`;

export function contactFooterHtml(): string {
  const cell =
    "font-family:Arial,Helvetica,sans-serif;font-size:13px;line-height:1.6;color:#333333;padding:12px 16px;";
  const label =
    "font-family:Arial,Helvetica,sans-serif;font-size:11px;letter-spacing:0.6px;text-transform:uppercase;color:#6B7280;font-weight:bold;";
  return `
<table ${MARKER}="1" role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0;padding:0;background:#F3F4F6;">
<tr><td align="center" style="padding:20px 12px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;background:#FFFFFF;border:1px solid #E5E7EB;border-radius:10px;">
<tr><td style="${cell}border-bottom:1px solid #E5E7EB;">
<div style="${label}">Utazással, diszpécseri ügyekkel kapcsolatban &nbsp;/&nbsp; Travel &amp; dispatch</div>
<div style="padding-top:4px;">☏ ${link(`tel:${DISPATCH_CONTACT.phoneHref}`, DISPATCH_CONTACT.phone)}</div>
<div>✉ ${link(`mailto:${DISPATCH_CONTACT.email}`, DISPATCH_CONTACT.email)}</div>
</td></tr>
<tr><td style="${cell}">
<div style="${label}">Technikai probléma esetén &nbsp;/&nbsp; Technical issues</div>
<div style="padding-top:4px;">✉ ${link(`mailto:${TECH_CONTACT.email}`, TECH_CONTACT.email)}</div>
<div>☏ ${link(`tel:${TECH_CONTACT.phoneHref}`, TECH_CONTACT.phone)}</div>
</td></tr>
</table>
</td></tr>
</table>`;
}

export function contactFooterText(): string {
  return [
    "",
    "----------------------------------------",
    "Utazással, diszpécseri ügyekkel kapcsolatban / Travel & dispatch:",
    `${DISPATCH_CONTACT.phone} · ${DISPATCH_CONTACT.email}`,
    "Technikai probléma esetén / Technical issues:",
    `${TECH_CONTACT.email} · ${TECH_CONTACT.phone}`,
  ].join("\n");
}

/** A HTML végére (a </body> elé) teszi a blokkot; kétszer nem kerül bele. */
export function appendContactFooterHtml(html: string): string {
  if (!html || html.includes(MARKER)) return html;
  const block = contactFooterHtml();
  const idx = html.toLowerCase().lastIndexOf("</body>");
  return idx === -1 ? html + block : html.slice(0, idx) + block + html.slice(idx);
}

export function appendContactFooterText(text: string): string {
  if (!text || text.includes(DISPATCH_CONTACT.email + " ·") || text.includes("Travel & dispatch")) return text;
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
