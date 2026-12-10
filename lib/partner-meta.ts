export type PartnerId =
  | "catl"
  | "ecoproinnovation"
  | "ecoprobm"
  | "schaefflermotion"
  | "schaefflerdebrecen"
  | "tama"
  | "krones"
  | "keter"
  | "diehl"
  | "detka"
  | "ibusz"
  | "ni"
  | "weboldal";

type PartnerAccent =
  | "blue"
  | "cyan"
  | "sky"
  | "rose"
  | "red"
  | "orange"
  | "slate"
  | "green"
  | "teal"
  | "indigo"
  | "lime"
  | "emerald"
  | "amber";

export interface PartnerMeta {
  id: PartnerId;
  name: string;
  short: string;
  accent: PartnerAccent;
  gradient: string;
  portalPath: string;
}

const PARTNER_META: Record<PartnerId, PartnerMeta> = {
  catl: {
    id: "catl",
    name: "CATL",
    short: "CATL",
    accent: "blue",
    gradient: "from-blue-500 to-indigo-600 shadow-blue-500/25",
    portalPath: "/catl",
  },
  ecoproinnovation: {
    id: "ecoproinnovation",
    name: "Ecopro Innovation",
    short: "Ecopro Innovation",
    accent: "cyan",
    gradient: "from-cyan-500 to-sky-600 shadow-cyan-500/25",
    portalPath: "/ecoproinnovation",
  },
  ecoprobm: {
    id: "ecoprobm",
    name: "Ecopro BM",
    short: "Ecopro BM",
    accent: "sky",
    gradient: "from-sky-500 to-blue-600 shadow-sky-500/25",
    portalPath: "/ecoprobm",
  },
  schaefflermotion: {
    id: "schaefflermotion",
    name: "Schaeffler Motion",
    short: "Schaeffler Motion",
    accent: "green",
    gradient: "from-green-500 to-emerald-600 shadow-green-500/25",
    portalPath: "/schaefflermotion",
  },
  schaefflerdebrecen: {
    id: "schaefflerdebrecen",
    name: "Schaeffler Debrecen",
    short: "Schaeffler Debrecen",
    accent: "teal",
    gradient: "from-teal-500 to-cyan-600 shadow-teal-500/25",
    portalPath: "/schaefflerdebrecen",
  },
  tama: {
    id: "tama",
    name: "TAMA Hungary Kft.",
    short: "TAMA",
    accent: "lime",
    gradient: "from-lime-500 to-green-600 shadow-lime-500/25",
    portalPath: "/tama",
  },
  krones: {
    id: "krones",
    name: "Krones",
    short: "Krones",
    accent: "indigo",
    gradient: "from-indigo-500 to-blue-700 shadow-indigo-500/25",
    portalPath: "/krones",
  },
  keter: {
    id: "keter",
    name: "Keter",
    short: "Keter",
    accent: "red",
    gradient: "from-red-500 to-red-700 shadow-red-500/25",
    portalPath: "/keter",
  },
  diehl: {
    id: "diehl",
    name: "Diehl Aviation",
    short: "Diehl",
    accent: "slate",
    gradient: "from-slate-500 to-slate-800 shadow-slate-500/25",
    portalPath: "/diehl",
  },
  detka: {
    id: "detka",
    name: "DETKA",
    short: "DETKA",
    accent: "orange",
    gradient: "from-orange-500 to-red-600 shadow-orange-500/25",
    portalPath: "/detka",
  },
  ibusz: {
    id: "ibusz",
    name: "IBUSZ Hungary Kft.",
    short: "IBUSZ",
    accent: "rose",
    gradient: "from-rose-500 to-red-600 shadow-rose-500/25",
    portalPath: "/ibusz",
  },
  ni: {
    id: "ni",
    name: "National Instruments",
    short: "NI",
    accent: "emerald",
    gradient: "from-emerald-400 to-green-600 shadow-emerald-500/25",
    portalPath: "/ni",
  },
  // Nem partnercég: a pannontransfer.eu weboldalon leadott foglalások (magán, céges, autóbérlés, last minute).
  weboldal: {
    id: "weboldal",
    name: "Pannon Transfer weboldal",
    short: "Weboldal",
    accent: "amber",
    gradient: "from-[#0B3FA8] to-[#0B1A2A] shadow-amber-400/40",
    portalPath: "",
  },
};

/** Régi (egy portálos) azonosítók - a korábbi foglalások továbbra is egy céghez tartozzanak. */
const LEGACY_PORTAL_IDS: Record<string, PartnerId> = {
  ecopro: "ecoprobm",
  schaeffler: "schaefflerdebrecen",
};

/** A partnercégek (a weboldal nélkül) – cégválasztókhoz, partnerlistákhoz. */
export function getAllPartnerMeta(): PartnerMeta[] {
  return Object.values(PARTNER_META).filter((meta) => meta.id !== "weboldal");
}

/** Minden foglalási forrás: a partnercégek és a weboldal – szűrőkhöz, összesítőkhöz. */
export function getAllSourceMeta(): PartnerMeta[] {
  return Object.values(PARTNER_META);
}

/** Címke a foglaláson: partnercégnél „CATL Partner", a weboldalnál „Weboldal". */
export function partnerBadgeLabel(meta: PartnerMeta): string {
  return meta.id === "weboldal" ? "Weboldal" : `${meta.short} Partner`;
}

/** A weboldalas foglalás fajtájának rövid címkéje (naptár, listák). */
export function webKindLabel(input: { webKind?: string | null; customerType?: string | null }): string {
  if (input.webKind === "car-rental") return "Autóbérlés";
  if (input.webKind === "last-minute") return "Last minute";
  return input.customerType === "company" ? "Web · céges" : "Web · magán";
}

export function getPartnerMetaById(id?: string | null): PartnerMeta | null {
  if (!id) return null;
  const key = String(id).toLowerCase();
  return PARTNER_META[key as PartnerId] || PARTNER_META[LEGACY_PORTAL_IDS[key]] || null;
}

export function resolvePartnerMeta(input: {
  portal?: string | null;
  companyName?: string | null;
  travelerEmail?: string | null;
  userEmail?: string | null;
}): PartnerMeta | null {
  const companyName = String(input.companyName || "").toUpperCase();
  const travelerEmail = String(input.travelerEmail || "").toUpperCase();
  const userEmail = String(input.userEmail || "").toUpperCase();
  const portal = String(input.portal || "").toLowerCase();

  const inAny = (keyword: string) =>
    companyName.includes(keyword) ||
    travelerEmail.includes(keyword) ||
    userEmail.includes(keyword);

  const refine = (id: PartnerId | null): PartnerMeta | null => {
    if (id === "ecoprobm" || id === "ecoproinnovation") {
      return PARTNER_META[inAny("INNOVATION") ? "ecoproinnovation" : "ecoprobm"];
    }
    if (id === "schaefflerdebrecen" || id === "schaefflermotion") {
      return PARTNER_META[inAny("MOTION") ? "schaefflermotion" : "schaefflerdebrecen"];
    }
    return id ? PARTNER_META[id] : null;
  };

  const direct = getPartnerMetaById(portal);
  if (direct) return refine(direct.id);

  if (inAny("CATL") || companyName.includes("宁德时代")) return PARTNER_META.catl;
  if (inAny("ECOPRO") || inAny("ECO PRO")) return refine("ecoprobm");
  if (inAny("SCHAEFFLER")) return refine("schaefflerdebrecen");
  if (inAny("IBUSZ")) return PARTNER_META.ibusz;
  if (inAny("TAMA")) return PARTNER_META.tama;
  if (inAny("KRONES")) return PARTNER_META.krones;
  if (inAny("KETER")) return PARTNER_META.keter;
  if (inAny("DIEHL")) return PARTNER_META.diehl;
  if (inAny("DETKA")) return PARTNER_META.detka;
  if (
    companyName.includes("NATIONAL INSTRUMENTS") ||
    /\bNI\b/.test(companyName) ||
    /\bNI\b/.test(travelerEmail) ||
    /\bNI\b/.test(userEmail)
  ) {
    return PARTNER_META.ni;
  }

  return null;
}

export function getPartnerColorClasses(accent: PartnerAccent) {
  switch (accent) {
    case "amber":
      return {
        bg: "bg-amber-100",
        text: "text-amber-800",
        border: "border-amber-400",
        ring: "ring-amber-300",
        dot: "bg-amber-500",
        soft: "bg-amber-50",
      };
    case "slate":
      return {
        bg: "bg-slate-200",
        text: "text-slate-700",
        border: "border-slate-400",
        ring: "ring-slate-300",
        dot: "bg-slate-600",
        soft: "bg-slate-100",
      };
    case "orange":
      return {
        bg: "bg-orange-100",
        text: "text-orange-700",
        border: "border-orange-300",
        ring: "ring-orange-200",
        dot: "bg-orange-600",
        soft: "bg-orange-50",
      };
    case "red":
      return {
        bg: "bg-red-100",
        text: "text-red-700",
        border: "border-red-300",
        ring: "ring-red-200",
        dot: "bg-red-600",
        soft: "bg-red-50",
      };
    case "blue":
      return {
        bg: "bg-blue-100",
        text: "text-blue-700",
        border: "border-blue-300",
        ring: "ring-blue-200",
        dot: "bg-blue-600",
        soft: "bg-blue-50",
      };
    case "cyan":
      return {
        bg: "bg-cyan-100",
        text: "text-cyan-700",
        border: "border-cyan-300",
        ring: "ring-cyan-200",
        dot: "bg-cyan-600",
        soft: "bg-cyan-50",
      };
    case "sky":
      return {
        bg: "bg-sky-100",
        text: "text-sky-700",
        border: "border-sky-300",
        ring: "ring-sky-200",
        dot: "bg-sky-600",
        soft: "bg-sky-50",
      };
    case "rose":
      return {
        bg: "bg-rose-100",
        text: "text-rose-700",
        border: "border-rose-300",
        ring: "ring-rose-200",
        dot: "bg-rose-600",
        soft: "bg-rose-50",
      };
    case "green":
      return {
        bg: "bg-green-100",
        text: "text-green-700",
        border: "border-green-300",
        ring: "ring-green-200",
        dot: "bg-green-600",
        soft: "bg-green-50",
      };
    case "teal":
      return {
        bg: "bg-teal-100",
        text: "text-teal-700",
        border: "border-teal-300",
        ring: "ring-teal-200",
        dot: "bg-teal-600",
        soft: "bg-teal-50",
      };
    case "indigo":
      return {
        bg: "bg-indigo-100",
        text: "text-indigo-700",
        border: "border-indigo-300",
        ring: "ring-indigo-200",
        dot: "bg-indigo-600",
        soft: "bg-indigo-50",
      };
    case "lime":
      return {
        bg: "bg-lime-100",
        text: "text-lime-700",
        border: "border-lime-300",
        ring: "ring-lime-200",
        dot: "bg-lime-600",
        soft: "bg-lime-50",
      };
    case "emerald":
      return {
        bg: "bg-emerald-100",
        text: "text-emerald-700",
        border: "border-emerald-300",
        ring: "ring-emerald-200",
        dot: "bg-emerald-600",
        soft: "bg-emerald-50",
      };
  }
}

/** Hol tart a weboldalas foglalás árajánlat-folyamata (naptár-csempe, listák). */
export function webStageLabel(input: {
  webKind?: string | null;
  webQuote?: { status?: string | null } | null;
  webFinalConfirmationSentAt?: number | null;
}): string | undefined {
  if (input.webKind && input.webKind !== "transfer") return undefined;
  const status = input.webQuote?.status;
  if (status === "admin_rejected") return "Elutasítva";
  if (status === "rejected") return "Ügyfél elutasította";
  if (status === "accepted") return input.webFinalConfirmationSentAt ? "Véglegesítve" : "Ügyfél elfogadta";
  if (status === "sent") return "Ár kiküldve";
  return "Árajánlatra vár";
}
