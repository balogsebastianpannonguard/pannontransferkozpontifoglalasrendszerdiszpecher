"use client";

import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, Banknote, Car, Check, Clock, Loader2, Pencil, RotateCcw, User } from "lucide-react";
import type { Booking } from "@/lib/bookings";
import { CURRENCIES, formatPrice, normalizeCurrency, type Currency } from "@/lib/currency";
import {
  perPersonMembers,
  SHARED_PRICE_MODE_LABEL,
  sharedPriceParticipants,
  splitSharedPrice,
  type RideGroup,
  type SharedPriceMode,
  type SharedPriceState,
  type SharedPriceSuggestion,
} from "@/lib/ride-groups-shared";
import { cardClass, inputClass, labelClass, Modal, primaryBtn, secondaryBtn } from "../ui";

interface PreviewRow {
  bookingId: string;
  amount: number;
  needsApproval: { minAcceptable: number; maxAcceptable: number } | null;
  unchanged: boolean;
}

const MODES: SharedPriceMode[] = ["equal", "travelers", "manual"];

/**
 * "Közös ár" kártya: kapcsolható; a teljes fuvar árát szétosztja a foglalásokra.
 * Díjazás: csak az NI fizet fejenként (ők a saját árukat fizetik, kimaradnak a szétosztásból);
 * minden más cég autónként fizet – közös autóban egy autó ára oszlik szét közöttük.
 */
export default function SharedPriceCard({
  groupId,
  group,
  bookings,
  state,
  suggestion,
  readOnly,
  busy,
  onAct,
}: {
  groupId: string;
  group: RideGroup;
  bookings: (Booking | null)[];
  state: SharedPriceState | null;
  /** A szerver javaslata (közös autónál egy autó ára a partner-árlistából). */
  suggestion: SharedPriceSuggestion | null;
  readOnly: boolean;
  busy: string | null;
  /** A szülő `run` + `act` párosa: hibánál toastot mutat és undefined-ot ad. */
  onAct: (key: string, payload: Record<string, unknown>, success?: string, successText?: string) => Promise<Record<string, unknown> | undefined>;
}) {
  const sp = group.sharedPrice;
  const enabled = !!sp?.enabled;
  const participants = useMemo(() => sharedPriceParticipants(bookings), [bookings]);
  const perPerson = useMemo(() => perPersonMembers(bookings), [bookings]);
  const onlyPerPerson = participants.length === 0 && perPerson.length > 0;

  const [editing, setEditing] = useState(false);
  const [total, setTotal] = useState("");
  const [currency, setCurrency] = useState<Currency>("HUF");
  const [mode, setMode] = useState<SharedPriceMode>("equal");
  const [manual, setManual] = useState<Record<string, string>>({});
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [disableOpen, setDisableOpen] = useState(false);
  const [restoreOnDisable, setRestoreOnDisable] = useState(true);

  function startEditing() {
    // Előtöltés: a meglévő közös ár; különben a szerver javaslata (közös autónál EGY autó ára),
    // ennek hiányában a foglalások mostani árainak összege.
    if (sp?.enabled) {
      setTotal(String(sp.total));
      setCurrency(normalizeCurrency(sp.currency));
      setMode(sp.mode);
      setManual(Object.fromEntries(sp.shares.map((s) => [s.bookingId, String(s.amount)])));
    } else if (suggestion) {
      setTotal(String(suggestion.total));
      setCurrency(normalizeCurrency(suggestion.currency));
      setMode(sp?.mode && sp.mode !== "manual" ? sp.mode : "equal");
      setManual(Object.fromEntries(participants.map((b) => [String(b._id), b.price ? String(b.price) : ""])));
    } else if (sp) {
      // Korábban kikapcsolt közös ár újrabekapcsolása, javaslat nélkül.
      setTotal(String(sp.total));
      setCurrency(normalizeCurrency(sp.currency));
      setMode(sp.mode);
      setManual(Object.fromEntries(sp.shares.map((s) => [s.bookingId, String(s.amount)])));
    } else {
      const cur = normalizeCurrency(participants.find((b) => b.priceCurrency)?.priceCurrency);
      const sum = participants.filter((b) => (b.priceCurrency || "HUF") === cur).reduce((a, b) => a + (b.price || 0), 0);
      setTotal(sum > 0 ? String(sum) : "");
      setCurrency(cur);
      setMode("equal");
      setManual(Object.fromEntries(participants.map((b) => [String(b._id), b.price ? String(b.price) : ""])));
    }
    setEditing(true);
  }

  // Helyi (azonnali) szétosztás – ugyanaz a függvény, amit a szerver is használ.
  const members = participants.map((b) => ({ bookingId: String(b._id), travelers: b.travelers }));
  const manualNums = Object.fromEntries(Object.entries(manual).map(([k, v]) => [k, Number(v)]));
  const split = splitSharedPrice(Number(total) || 0, members, mode, manualNums);
  const effectiveTotal = mode === "manual" ? Object.values(split).reduce((a, b) => a + b, 0) : Math.max(0, Math.round(Number(total) || 0));
  const manualIncomplete = mode === "manual" && members.some((m) => manual[m.bookingId] === undefined || manual[m.bookingId].trim() === "");
  const canApply = editing && participants.length > 0 && effectiveTotal > 0 && !manualIncomplete;

  // Szerveroldali előnézet (melyik rész megy admin-jóváhagyásra) – késleltetve, kulccsal.
  const previewKey = canApply ? JSON.stringify({ t: effectiveTotal, currency, mode, split, u: group.updatedAt }) : "";
  const [preview, setPreview] = useState<{ key: string; rows: PreviewRow[] } | null>(null);
  useEffect(() => {
    if (!previewKey) return;
    let ignore = false;
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/ride-groups/${groupId}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({ action: "price_preview", total: effectiveTotal, currency, mode, amounts: split }),
        });
        const data = await res.json().catch(() => ({}));
        if (!ignore && res.ok && data?.preview) setPreview({ key: previewKey, rows: data.preview.rows || [] });
      } catch {}
    }, 350);
    return () => {
      ignore = true;
      clearTimeout(timer);
    };
    // A previewKey minden bemenetet tartalmaz.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [previewKey, groupId]);
  const previewRows = preview && preview.key === previewKey ? preview.rows : null;
  const approvalById = new Map((previewRows || []).map((r) => [r.bookingId, r]));
  const approvalCount = (previewRows || []).filter((r) => r.needsApproval).length;

  async function apply() {
    const data = await onAct(
      "price_apply",
      { action: "price_apply", total: effectiveTotal, currency, mode, amounts: split },
      "Közös ár beírva",
      undefined
    );
    if (data) {
      setConfirmOpen(false);
      setEditing(false);
    }
  }

  async function disable() {
    const data = await onAct(
      "price_disable",
      { action: "price_disable", restorePrices: restoreOnDisable },
      "Közös ár kikapcsolva",
      restoreOnDisable ? "Az eredeti árak visszaállítva." : "A foglalások árai megmaradtak."
    );
    if (data) setDisableOpen(false);
  }

  const switchOn = enabled || editing;
  const stateById = new Map((state?.members || []).map((m) => [m.bookingId, m]));

  return (
    <section className={`${cardClass} p-5`}>
      <div className="mb-3 flex items-center justify-between gap-3">
        <div className={`${labelClass} flex items-center gap-1.5`}>
          <Banknote className="h-3.5 w-3.5" /> Közös ár
        </div>
        {!readOnly && !(onlyPerPerson && !enabled) && (
          <button
            type="button"
            role="switch"
            aria-checked={switchOn}
            aria-label="Közös ár használata"
            disabled={busy !== null}
            onClick={() => {
              if (enabled) {
                setRestoreOnDisable(true);
                setDisableOpen(true);
              } else if (editing) {
                setEditing(false);
              } else {
                startEditing();
              }
            }}
            className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition ${switchOn ? "bg-indigo-600" : "bg-slate-300"} disabled:opacity-50`}
          >
            <span className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition ${switchOn ? "translate-x-[22px]" : "translate-x-0.5"}`} />
          </button>
        )}
      </div>

      {/* Kikapcsolva */}
      {!enabled && !editing && (
        <p className="text-[12.5px] font-medium leading-snug text-slate-500">
          {readOnly
            ? "Ennél a közös fuvarnál nincs közös ár."
            : onlyPerPerson
              ? "Ebben a fuvarban csak NI utasok vannak. Az NI fejenként fizet, így mindenki a saját foglalásának árát fizeti, közös ár nem kell."
              : group.kind === "shared"
                ? "Az autónként fizető cégek egy autó árát fizetik. Kapcsold be: a program előtölti egy autó árát, és szétosztja a foglalások között."
                : "Kapcsold be, ha a fuvarnak egy közös ára van: megadod a teljes összeget, és a program szétosztja a foglalások között (egyenlően, utasszám szerint vagy kézzel)."}
        </p>
      )}

      <BillingNote perPerson={perPerson} participantsCount={participants.length} kind={group.kind} />

      {/* Bekapcsolva – összefoglaló */}
      {enabled && !editing && sp && (
        <div>
          <div className="flex items-baseline justify-between gap-3">
            <div className="text-[22px] font-black tracking-tight text-slate-900">{formatPrice(sp.total, sp.currency)}</div>
            <div className="text-[11px] font-black uppercase tracking-wider text-indigo-600">{SHARED_PRICE_MODE_LABEL[sp.mode]}</div>
          </div>
          {(state?.membersChanged || state?.pricesChanged) && (
            <div className="mt-3 flex gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[12px] font-semibold leading-snug text-amber-800">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                {state?.membersChanged
                  ? "A szétosztás óta változtak az utak (új, kivett vagy lemondott foglalás). Oszd szét újra."
                  : "Valamelyik foglalás árát azóta máshol átírták, így eltér a közös ár szerinti résztől."}
              </span>
            </div>
          )}
          <ul className="mt-3 space-y-1.5">
            {participants.map((b) => {
              const id = String(b._id);
              const st = stateById.get(id);
              return (
                <li key={id} className="flex items-center gap-2 text-[12.5px]">
                  <span className="min-w-0 flex-1 truncate font-bold text-slate-700">{b.travelerName || `#${b.bookingCode}`}</span>
                  {st?.share == null ? (
                    <span className="shrink-0 rounded-md bg-amber-50 px-1.5 py-0.5 text-[10px] font-black uppercase text-amber-700">nincs része</span>
                  ) : st.pendingApproval ? (
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-md bg-sky-50 px-1.5 py-0.5 text-[10px] font-black uppercase text-sky-700">
                      <Clock className="h-3 w-3" /> jóváhagyásra vár
                    </span>
                  ) : !st.inSync ? (
                    <span className="shrink-0 rounded-md bg-amber-50 px-1.5 py-0.5 text-[10px] font-black uppercase text-amber-700" title={`Most: ${formatPrice(st.currentPrice, st.currentCurrency) || "nincs ár"}`}>
                      eltér: {formatPrice(st.currentPrice, st.currentCurrency) || "nincs ár"}
                    </span>
                  ) : null}
                  <span className="shrink-0 font-black tabular-nums text-slate-900">{st?.share != null ? formatPrice(st.share, sp.currency) : "–"}</span>
                </li>
              );
            })}
          </ul>
          <p className="mt-3 text-[11.5px] font-medium leading-snug text-slate-400">
            Beírta: {sp.appliedBy}. A számla továbbra is foglalásonként készül, a fenti részekkel.
          </p>
          {!readOnly && (
            <button onClick={startEditing} disabled={busy !== null} className={`${secondaryBtn} mt-3 w-full`}>
              <Pencil className="h-4 w-4" /> Módosítás / újraosztás
            </button>
          )}
        </div>
      )}

      {/* Szerkesztés */}
      {editing && !readOnly && (
        <div>
          {participants.length === 0 ? (
            <p className="text-[12.5px] font-semibold text-slate-500">
              Nincs olyan autónként fizető (nem lemondott) foglalás, amire az árat szét lehetne osztani. Az NI utasok fejenként, a saját árukat fizetik.
            </p>
          ) : (
            <>
              <div className="flex gap-2">
                <div className="min-w-0 flex-1">
                  <label htmlFor="rg-shared-total" className="mb-1 block text-[11px] font-bold text-slate-500">
                    Teljes ár
                  </label>
                  <input
                    id="rg-shared-total"
                    type="number"
                    inputMode="numeric"
                    min={0}
                    step={1}
                    value={mode === "manual" ? String(effectiveTotal) : total}
                    onChange={(e) => setTotal(e.target.value)}
                    disabled={mode === "manual"}
                    placeholder="pl. 120000"
                    className={`${inputClass} font-black tabular-nums disabled:bg-slate-50`}
                  />
                </div>
                <div className="w-24 shrink-0">
                  <label htmlFor="rg-shared-currency" className="mb-1 block text-[11px] font-bold text-slate-500">
                    Pénznem
                  </label>
                  <select
                    id="rg-shared-currency"
                    value={currency}
                    onChange={(e) => setCurrency(normalizeCurrency(e.target.value))}
                    className={inputClass}
                  >
                    {CURRENCIES.map((c) => (
                      <option key={c.value} value={c.value}>
                        {c.value}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {suggestion && (
                <div className="mt-2 flex items-start gap-2 rounded-xl border border-indigo-100 bg-indigo-50/60 px-3 py-2 text-[11.5px] font-semibold leading-snug text-indigo-800">
                  <Car className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span className="min-w-0 flex-1">
                    Javasolt: <strong>{formatPrice(suggestion.total, suggestion.currency)}</strong> · {suggestion.reason}
                  </span>
                  {mode !== "manual" && (Number(total) !== suggestion.total || currency !== normalizeCurrency(suggestion.currency)) && (
                    <button
                      type="button"
                      onClick={() => {
                        setTotal(String(suggestion.total));
                        setCurrency(normalizeCurrency(suggestion.currency));
                      }}
                      className="shrink-0 rounded-lg bg-white px-2 py-0.5 text-[10.5px] font-black uppercase tracking-wide text-indigo-700 shadow-sm"
                    >
                      Ezt
                    </button>
                  )}
                </div>
              )}

              <div className="mt-3 grid grid-cols-3 gap-1 rounded-2xl border border-slate-200 bg-slate-50 p-1" role="radiogroup" aria-label="Szétosztás módja">
                {MODES.map((m) => (
                  <button
                    key={m}
                    type="button"
                    role="radio"
                    aria-checked={mode === m}
                    onClick={() => {
                      if (m === "manual" && mode !== "manual") {
                        // Kézire váltáskor az eddigi (kiszámolt) részekből indulunk.
                        setManual(Object.fromEntries(Object.entries(split).map(([k, v]) => [k, String(v)])));
                      }
                      if (m !== "manual" && mode === "manual") setTotal(String(effectiveTotal));
                      setMode(m);
                    }}
                    className={`rounded-xl px-1.5 py-2 text-[10.5px] font-black uppercase tracking-wide transition ${
                      mode === m ? "bg-white text-indigo-700 shadow-sm" : "text-slate-500 hover:text-slate-700"
                    }`}
                  >
                    {SHARED_PRICE_MODE_LABEL[m]}
                  </button>
                ))}
              </div>

              <ul className="mt-3 space-y-2">
                {participants.map((b) => {
                  const id = String(b._id);
                  const row = approvalById.get(id);
                  return (
                    <li key={id} className="rounded-xl border border-slate-200 p-2.5">
                      <div className="flex items-center gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-[12.5px] font-bold text-slate-800">{b.travelerName || `#${b.bookingCode}`}</div>
                          <div className="text-[11px] font-semibold text-slate-400">
                            {b.travelers || 1} fő · most: {formatPrice(b.price, b.priceCurrency) || "nincs ár"}
                          </div>
                        </div>
                        {mode === "manual" ? (
                          <input
                            type="number"
                            inputMode="numeric"
                            min={0}
                            step={1}
                            aria-label={`${b.travelerName || b.bookingCode} része`}
                            value={manual[id] ?? ""}
                            onChange={(e) => setManual((prev) => ({ ...prev, [id]: e.target.value }))}
                            className="w-28 shrink-0 rounded-xl border border-slate-200 px-2.5 py-1.5 text-right text-[13px] font-black tabular-nums outline-none focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100"
                          />
                        ) : (
                          <div className="shrink-0 text-[13.5px] font-black tabular-nums text-slate-900">{formatPrice(split[id] ?? 0, currency)}</div>
                        )}
                      </div>
                      {row?.needsApproval && (
                        <div className="mt-1.5 flex items-start gap-1.5 text-[11px] font-semibold leading-snug text-sky-700">
                          <Clock className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                          Ártartományon kívül ({formatPrice(row.needsApproval.minAcceptable, "HUF")} – {formatPrice(row.needsApproval.maxAcceptable, "HUF")}),
                          admin-jóváhagyásra megy.
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>

              {mode === "manual" && (
                <div className="mt-2 flex justify-between text-[12px] font-bold text-slate-500">
                  <span>Összesen</span>
                  <span className="font-black text-slate-900">{formatPrice(effectiveTotal, currency)}</span>
                </div>
              )}

              <div className="mt-4 flex flex-col-reverse gap-2 sm:flex-row">
                <button onClick={() => setEditing(false)} className={`${secondaryBtn} sm:flex-1`}>
                  Mégse
                </button>
                <button onClick={() => setConfirmOpen(true)} disabled={!canApply || busy !== null} className={`${primaryBtn} sm:flex-1`}>
                  <Check className="h-4 w-4" /> Szétosztás
                </button>
              </div>
            </>
          )}
        </div>
      )}

      {/* Megerősítés: milyen árak változnak */}
      <Modal open={confirmOpen} onClose={() => setConfirmOpen(false)} title="Közös ár beírása a foglalásokra">
        <p className="text-sm font-medium text-slate-600">
          Teljes ár: <strong>{formatPrice(effectiveTotal, currency)}</strong> ({SHARED_PRICE_MODE_LABEL[mode].toLowerCase()}). Ezek az árak kerülnek a
          foglalásokra:
        </p>
        <ul className="mt-3 space-y-1.5">
          {participants.map((b) => {
            const id = String(b._id);
            const row = approvalById.get(id);
            const same = b.price === split[id] && (b.priceCurrency || "HUF") === currency;
            return (
              <li key={id} className="flex flex-wrap items-center gap-2 rounded-xl bg-slate-50 px-3 py-2 text-[12.5px]">
                <span className="min-w-0 flex-1 truncate font-bold text-slate-800">
                  #{b.bookingCode} · {b.travelerName}
                </span>
                <span className="font-semibold text-slate-400 line-through">{same ? "" : formatPrice(b.price, b.priceCurrency) || "nincs ár"}</span>
                <span className="font-black tabular-nums text-slate-900">{formatPrice(split[id] ?? 0, currency)}</span>
                {row?.needsApproval && <span className="w-full text-[11px] font-bold text-sky-700">→ admin-jóváhagyásra megy</span>}
                {same && <span className="w-full text-[11px] font-bold text-slate-400">nem változik</span>}
              </li>
            );
          })}
        </ul>
        {approvalCount > 0 && (
          <p className="mt-3 rounded-xl border border-sky-200 bg-sky-50 px-3 py-2 text-[12px] font-semibold leading-snug text-sky-800">
            {approvalCount} foglalás ára az ártartományon kívül esik: ezeknél az admin kap értesítést, és az ár csak jóváhagyás után változik.
          </p>
        )}
        <p className="mt-3 text-[11.5px] font-medium leading-snug text-slate-400">
          A korábbi árakat a rendszer megjegyzi, a közös ár kikapcsolásakor visszaállíthatók. Az utasok nem kapnak értesítést az árváltozásról.
        </p>
        <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button onClick={() => setConfirmOpen(false)} className={secondaryBtn}>
            Mégse
          </button>
          <button onClick={() => void apply()} disabled={busy !== null} className={primaryBtn}>
            {busy === "price_apply" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />} Beírás
          </button>
        </div>
      </Modal>

      {/* Kikapcsolás */}
      <Modal open={disableOpen} onClose={() => setDisableOpen(false)} title="Közös ár kikapcsolása">
        <p className="text-sm font-medium text-slate-600">A közös fuvar ezután nem kezel közös árat; minden foglalásnak a saját ára számít.</p>
        <label className="mt-4 flex items-start gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-3 text-sm font-semibold text-slate-700">
          <input
            type="checkbox"
            checked={restoreOnDisable}
            onChange={(e) => setRestoreOnDisable(e.target.checked)}
            className="mt-0.5 h-4 w-4 accent-indigo-600"
          />
          <span>
            Az eredeti (közös ár előtti) árak visszaállítása
            {sp && (
              <span className="mt-1 block text-[12px] font-medium text-slate-500">
                {sp.shares
                  .map((s) => `#${s.bookingCode}: ${typeof s.previousPrice === "number" ? formatPrice(s.previousPrice, s.previousCurrency) : "nem volt ára (marad)"}`)
                  .join(" · ")}
              </span>
            )}
          </span>
        </label>
        <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button onClick={() => setDisableOpen(false)} className={secondaryBtn}>
            Mégse
          </button>
          <button onClick={() => void disable()} disabled={busy !== null} className={primaryBtn}>
            {busy === "price_disable" ? <Loader2 className="h-4 w-4 animate-spin" /> : <RotateCcw className="h-4 w-4" />} Kikapcsolás
          </button>
        </div>
      </Modal>
    </section>
  );
}


/** Ki hogyan fizet ebben a fuvarban: az NI fejenként (kimarad a közös árból), mindenki más autónként. */
function BillingNote({
  perPerson,
  participantsCount,
  kind,
}: {
  perPerson: Booking[];
  participantsCount: number;
  kind: RideGroup["kind"];
}) {
  if (perPerson.length === 0 || participantsCount === 0) return null;
  return (
    <p className="mt-3 flex items-start gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-[11.5px] font-semibold leading-snug text-emerald-900">
      <User className="mt-0.5 h-3.5 w-3.5 shrink-0" />
      <span>
        {perPerson.length} NI-foglalás fejenként fizet (lásd: NI · fejenkénti árak), ezért kimarad a közös árból.
        {kind === "shared" ? " A közös ár csak az autónként fizető foglalások között oszlik szét." : ""}
      </span>
    </p>
  );
}
