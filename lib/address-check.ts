/**
 * Hiányos cím felismerése: utcanév van, de házszám nincs (pl. "Debrecen, Tisza István utca").
 *
 * Kliensen és szerveren is használható (nincs függősége). UGYANEZ a fájl van a partnerportál alkalmazásban
 * (pannontransferpartnercegek/lib/address-check.ts) – a kettőt együtt kell módosítani.
 *
 * Szándékosan óvatos: csak akkor jelez, ha egyértelműen utca / út / tér jellegű a cím, és az utcanév UTÁN
 * nincs szám. Repülőtér, szálloda, cég, állomás stb. (megnevezett hely) nem számít hiányosnak, mert azt a
 * sofőr házszám nélkül is megtalálja. Az irányítószám és az utcanévben lévő szám ("48-as utca",
 * "Október 23. utca") nem házszám.
 */

export type AddressField = "from" | "to";

export const ADDRESS_FIELDS: AddressField[] = ["from", "to"];

/** Ékezetek nélkül, kisbetűvel – a szabályok ezen a formán dolgoznak. */
export function normalizeAddress(value: unknown): string {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/ß/g, "ss")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

const AIRPORT_RE = /repul|airport|repter|flughafen|aeroport|liszt ferenc|ferihegy|terminal|\b(bud|vie|deb|ksc|otp|clj|bts)\b|机场|機場|공항/;

// Megnevezett hely: a sofőr házszám nélkül is odatalál.
const NAMED_PLACE_RE = new RegExp(
  "\\b(" +
    [
      "hotel", "szalloda", "szallo", "panzio", "vendeghaz", "apartman", "apartmanhaz", "apartment", "hostel", "motel",
      "kollegium", "diakszallo", "munkasszallo", "allomas", "nagyallomas", "vasutallomas", "buszallomas", "palyaudvar",
      "station", "bahnhof", "gyar", "uzem", "plant", "factory", "telephely", "campus", "egyetem", "university",
      "iskola", "school", "gimnazium", "ovoda", "korhaz", "klinika", "hospital", "rendelo", "irodahaz", "iroda",
      "office", "kozpont", "center", "centre", "centrum", "plaza", "forum", "mall", "aruhaz", "bevasarlokozpont",
      "tesco", "auchan", "lidl", "aldi", "spar", "interspar", "penny", "ikea", "obi", "praktiker", "decathlon",
      "mcdonalds", "mcdonald", "kfc", "shell", "mol", "omv", "benzinkut", "parkolo", "parkolohaz", "parking",
      "kapu", "fokapu", "gate", "porta", "bejarat", "fobejarat", "entrance", "foepulet", "stadion", "arena",
      "sportcsarnok", "uszoda", "furdo", "strand", "aquaticum", "templom", "church", "muzeum", "szinhaz", "mozi",
      "etterem", "restaurant", "kavezo", "cafe", "pub", "bank", "posta", "varoshaza", "polgarmesteri", "kormanyhivatal",
      "kft", "zrt", "bt", "nyrt", "gmbh", "ltd", "inc", "corp", "catl", "ecopro", "schaeffler", "tama", "krones", "keter", "diehl", "detka", "ibusz",
      "emerson", "bmw", "bosch", "continental", "richter", "teva", "krones", "sensirion", "vitesco", "semcorp",
      "halms", "eve", "deufol", "logisztikai", "raktar", "warehouse",
    ].join("|") +
    ")\\b|ipari park|industrial park|national instruments|burger king"
);

// Sarok / kereszteződés: két utca találkozása pontos felvételi hely.
const CORNER_RE = /\b(sarok|sarka|sarkan|sarkanal|corner|keresztezodes|keresztezodese|keresztezodesenel|talalkozasa)\b/;

// Helyrajzi szám: van pontos azonosító.
const HRSZ_RE = /\b(hrsz|helyrajzi)\b/;

// Utca jellegű szavak (ékezet nélkül). A magyar címben a házszám mindig ezek UTÁN áll.
const STREET_AFTER =
  "utca|utcaja|u|ut|utja|ter|tere|korut|krt|korter|korond|sor|koz|setany|fasor|rakpart|rkp|dulo|lejto|lepcso|" +
  "sugarut|lakotelep|ltp|str|strasse|gasse|platz|allee";
// Angol típusú címnél a házszám az utcanév előtt is állhat ("12 Baker Street").
const STREET_ANY = "street|road|avenue|ave|lane|boulevard|blvd|drive|square";

const STREET_RE = new RegExp(
  `(?<![a-z0-9])(?:(${STREET_AFTER})|(${STREET_ANY})|[a-z]+(?:strasse|gasse))(?![a-z0-9])\\.?`,
  "g"
);

/** Szám jellegű tokenek a szövegben: "12", "12/a", "3-5", "12b", "7.". */
const NUMBER_RE = /(?<![a-z0-9])(\d+)([a-z]?)(?:\s?[/-]\s?\d*[a-z]?)?(?![a-z0-9])\.?/g;

/** Van-e a szövegben házszámnak beillő szám (az irányítószám nem az). */
function hasHouseNumber(text: string): boolean {
  NUMBER_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = NUMBER_RE.exec(text)) !== null) {
    const digits = m[1];
    const whole = m[0];
    const rest = text.slice(m.index + whole.length);
    // Sorszámnévi utcanév része ("23. utca", "48-as"): nem házszám, ha utána utca jellegű szó jön.
    // (Ezt a hívó úgy kezeli, hogy csak az utcanév UTÁNI részt adja át.)
    // Magyar irányítószám: pontosan 4 számjegy, közvetlenül utána településnév ("4032 Debrecen").
    const plain = whole === digits;
    if (plain && /^[1-9]\d{3}$/.test(digits) && /^[\s,]*[a-z]{3,}/.test(rest)) continue;
    // Emelet / ajtó önmagában nem házszám ("2. emelet"), de ilyenkor a házszám úgyis előtte áll.
    return true;
  }
  return false;
}

/**
 * true, ha a cím utca jellegű, de nincs benne házszám.
 * `type` a foglalás fromType / toType mezője ("airport" → sosem hiányos).
 */
export function needsHouseNumber(address: unknown, type?: string | null): boolean {
  if (type === "airport") return false;
  const text = normalizeAddress(address);
  if (!text) return false;
  if (AIRPORT_RE.test(text)) return false;
  if (NAMED_PLACE_RE.test(text)) return false;
  if (CORNER_RE.test(text) || HRSZ_RE.test(text)) return false;

  STREET_RE.lastIndex = 0;
  let last: { end: number; anyPosition: boolean } | null = null;
  let m: RegExpExecArray | null;
  while ((m = STREET_RE.exec(text)) !== null) {
    last = { end: m.index + m[0].length, anyPosition: !!m[2] };
  }
  if (!last) return false; // nincs utca jellegű szó → megnevezett hely vagy település, nem jelezzük

  if (hasHouseNumber(text.slice(last.end))) return false;
  if (last.anyPosition && hasHouseNumber(text)) return false;
  return true;
}

type BookingAddressShape = {
  fromAddress?: unknown;
  toAddress?: unknown;
  fromType?: string | null;
  toType?: string | null;
  /** A diszpécser elfogadta így a címet ("ez a cím így jó") – a pontos szöveghez kötve. */
  addressOk?: { from?: string; to?: string } | null;
};

export function addressOf(booking: BookingAddressShape, field: AddressField): string {
  return String((field === "from" ? booking.fromAddress : booking.toAddress) ?? "");
}

export function addressTypeOf(booking: BookingAddressShape, field: AddressField): string | null | undefined {
  return field === "from" ? booking.fromType : booking.toType;
}

/** A diszpécser ezt a (pontosan ilyen szövegű) címet már elfogadta. */
export function isAddressAccepted(booking: BookingAddressShape, field: AddressField): boolean {
  const accepted = booking.addressOk?.[field];
  return typeof accepted === "string" && accepted !== "" && normalizeAddress(accepted) === normalizeAddress(addressOf(booking, field));
}

/** A foglalás hiányos (házszám nélküli) címei – az elfogadottak nélkül. */
export function incompleteAddressFields(booking: BookingAddressShape): AddressField[] {
  return ADDRESS_FIELDS.filter(
    (field) => needsHouseNumber(addressOf(booking, field), addressTypeOf(booking, field)) && !isAddressAccepted(booking, field)
  );
}

/**
 * Címbekérés után: a mező akkor "rendben", ha a cím megváltozott a bekéréskori állapothoz képest,
 * és már nem hiányos.
 */
export function isAddressFieldResolved(snapshot: unknown, current: unknown, type?: string | null): boolean {
  const now = normalizeAddress(current);
  if (!now) return false;
  return now !== normalizeAddress(snapshot) && !needsHouseNumber(current, type);
}

/* ------------------------------------------------------------------ */
/*  Címbekérés állapota a foglaláson (bookings.addressRequest)          */
/* ------------------------------------------------------------------ */

export type AddressRequestStatus = "active" | "resolved" | "stopped" | "expired";

export interface AddressRequestState {
  /** active: fut (3 óránként emlékeztet) · resolved: megjött a pontos cím · stopped: leállítva · expired: az utas az indulásig nem válaszolt. */
  status: AddressRequestStatus;
  /** A címmegadó oldal egyedi azonosítója (/address/<token>). */
  token: string;
  /** Mely címeket kértük be. */
  fields: AddressField[];
  /** A címek a bekérés pillanatában – ehhez képest nézzük, hogy megváltozott-e. */
  snapshot: { from?: string; to?: string };
  requestedAt: number;
  requestedBy: string;
  /** Kiknek ment ki a legutóbbi levél. */
  recipients: string[];
  sentCount: number;
  lastSentAt?: number;
  /** Az utolsó küldés egyik címzettnek sem sikerült. */
  lastSendFailed?: boolean;
  /** A következő emlékeztető legkorábbi időpontja (ms). */
  nextSendAt?: number;
  resolvedAt?: number;
  /** link: az utas a címmegadó oldalon · portal: a céges portálon · track: a követési linken · dispatcher: a diszpécser írta át. */
  resolvedVia?: "link" | "portal" | "track" | "dispatcher" | "auto";
  resolvedBy?: string;
  stoppedAt?: number;
  stoppedBy?: string;
  stopReason?: string;
}

/** Emlékeztető gyakorisága és a küldési időablak (Europe/Budapest szerint). */
export const ADDRESS_REMINDER_INTERVAL_MS = 3 * 60 * 60 * 1000;
export const ADDRESS_SEND_FROM_HOUR = 7;
export const ADDRESS_SEND_UNTIL_HOUR = 21;
/** Az indulás előtt ennyivel leáll az emlékeztetés, és a diszpécser jelzést kap. */
export const ADDRESS_STOP_BEFORE_PICKUP_MS = 2 * 60 * 60 * 1000;

const BUDAPEST_FORMAT = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Europe/Budapest",
  hourCycle: "h23",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
});

function budapestParts(ms: number) {
  const parts: Record<string, number> = {};
  for (const p of BUDAPEST_FORMAT.formatToParts(new Date(ms))) {
    if (p.type !== "literal") parts[p.type] = Number(p.value);
  }
  return parts as { year: number; month: number; day: number; hour: number; minute: number; second: number };
}

/** Budapesti helyi idő (év, hónap, nap, óra, perc) → időbélyeg (ms), a nyári időszámítást is kezelve. */
export function budapestLocalToEpoch(year: number, month: number, day: number, hour: number, minute: number): number {
  const wanted = Date.UTC(year, month - 1, day, hour, minute);
  let guess = wanted;
  for (let i = 0; i < 3; i++) {
    const p = budapestParts(guess);
    const shown = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute);
    guess += wanted - shown;
  }
  return guess;
}

/** A foglalás indulási időpontja (pickupDate "ÉÉÉÉ-HH-NN" + pickupTime "ÓÓ:PP", budapesti idő) – vagy null. */
export function pickupEpoch(pickupDate: unknown, pickupTime: unknown): number | null {
  const d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(pickupDate ?? "").trim());
  if (!d) return null;
  const t = /^(\d{1,2}):(\d{2})/.exec(String(pickupTime ?? "").trim());
  return budapestLocalToEpoch(Number(d[1]), Number(d[2]), Number(d[3]), t ? Number(t[1]) : 0, t ? Number(t[2]) : 0);
}

/** Ha az időpont a küldési ablakon (7–21 óra) kívül esik, a következő reggel 7 órára tolja. */
export function alignToSendWindow(ms: number): number {
  const p = budapestParts(ms);
  if (p.hour >= ADDRESS_SEND_FROM_HOUR && p.hour < ADDRESS_SEND_UNTIL_HOUR) return ms;
  if (p.hour < ADDRESS_SEND_FROM_HOUR) return budapestLocalToEpoch(p.year, p.month, p.day, ADDRESS_SEND_FROM_HOUR, 0);
  const next = budapestParts(ms + 12 * 60 * 60 * 1000); // 21 óra után +12 óra biztosan a következő nap
  return budapestLocalToEpoch(next.year, next.month, next.day, ADDRESS_SEND_FROM_HOUR, 0);
}

export function isInSendWindow(ms: number): boolean {
  return alignToSendWindow(ms) === ms;
}

/** A következő emlékeztető időpontja egy küldés után. */
export function nextReminderAt(sentAt: number): number {
  return alignToSendWindow(sentAt + ADDRESS_REMINDER_INTERVAL_MS);
}

/** Eddig megy emlékeztető: az indulás előtt 2 órával áll le (ismeretlen időpontnál a bekérés után 7 nappal). */
export function addressRequestDeadline(booking: { pickupDate?: unknown; pickupTime?: unknown }, requestedAt: number): number {
  const pickup = pickupEpoch(booking.pickupDate, booking.pickupTime);
  return pickup === null ? requestedAt + 7 * 24 * 60 * 60 * 1000 : pickup - ADDRESS_STOP_BEFORE_PICKUP_MS;
}
