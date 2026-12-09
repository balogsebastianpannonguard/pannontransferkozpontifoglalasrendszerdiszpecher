/**
 * Rövid útvonal-jelölés a naptár csempéin (pl. "Db-Bp", "Bp-Db").
 * A diszpécser minden útnál kézzel megadhatja (Booking.routeLabel); ha nincs megadva,
 * a címekből próbáljuk kitalálni az ismert városok alapján. Kliensen és szerveren is használható.
 */

export const ROUTE_LABEL_MAX = 24;

/** Gyakori rövidítések a gyorsgombokhoz a foglalás oldalán. */
export const ROUTE_LABEL_PRESETS = ["Db-Bp", "Bp-Db", "Db-Db", "Bp-Bp", "Db-Bécs", "Bécs-Db"];

const CITY_ABBREVIATIONS: { pattern: RegExp; abbr: string }[] = [
  { pattern: /debrecen|\bDEB\b/i, abbr: "Db" },
  { pattern: /budapest|liszt\s*ferenc|ferihegy|\bBUD\b/i, abbr: "Bp" },
  { pattern: /\bwien\b|\bvienna\b|bécs|schwechat|\bVIE\b/i, abbr: "Bécs" },
  { pattern: /nyíregyháza|nyiregyhaza/i, abbr: "Nyh" },
  { pattern: /miskolc/i, abbr: "Msk" },
  { pattern: /szeged/i, abbr: "Szeged" },
  { pattern: /hajdúszoboszló|hajduszoboszlo/i, abbr: "Hszob" },
  { pattern: /berettyóújfalu|berettyoujfalu/i, abbr: "Bújf" },
  { pattern: /nagyvárad|oradea/i, abbr: "Nvárad" },
  { pattern: /kolozsvár|cluj/i, abbr: "Kvár" },
  { pattern: /kassa|košice|kosice|\bKSC\b/i, abbr: "Kassa" },
];

function cityAbbr(address?: string): string | null {
  if (!address) return null;
  for (const { pattern, abbr } of CITY_ABBREVIATIONS) {
    if (pattern.test(address)) return abbr;
  }
  return null;
}

/** A címekből kitalált rövid útvonal, ha mindkét végpont ismert városban van. */
export function autoRouteLabel(fromAddress?: string, toAddress?: string): string {
  const from = cityAbbr(fromAddress);
  const to = cityAbbr(toAddress);
  return from && to ? `${from}-${to}` : "";
}

/** A naptárban megjelenő útvonal: a diszpécser által megadott, különben az automatikus. */
export function displayRouteLabel(b: { routeLabel?: string; fromAddress?: string; toAddress?: string }): string {
  const manual = (b.routeLabel || "").trim();
  return manual || autoRouteLabel(b.fromAddress, b.toAddress);
}

export function normalizeRouteLabel(value: unknown): string {
  if (typeof value !== "string") return "";
  return value.replace(/\s+/g, " ").trim().slice(0, ROUTE_LABEL_MAX);
}
