/* eslint-disable @typescript-eslint/no-explicit-any -- a `bookings` dokumentum a partner- és sofőrappal közös, laza Mongo dokumentum */
/**
 * Foglalás árának beírása és az ár-jóváhagyás – közös szabályok.
 * A foglalás oldala (PATCH /api/bookings/[id], POST /price-approval) és a közös fuvar "Közös ár" funkciója
 * is ezt használja, így mindkét helyen ugyanaz az ártartomány-ellenőrzés, napló és admin-értesítés érvényes.
 */
import { ObjectId } from "mongodb";
import { getBookingById, getBookingsCollection, markBookingTouchedByDispatcher, type Booking } from "./bookings";
import { getPartnerPricingByKey } from "./partner-pricing";
import { createAuditLog } from "./audit-logs";
import { sendEmail } from "./nodemailer";
import { getStaffCollection } from "./staff-auth";
import { formatPrice, normalizeCurrency, type Currency } from "./currency";

/** Kell-e admin-jóváhagyás a partner-ártartományon kívüli diszpécseri árakhoz. Kikapcsolva. */
export const PRICE_APPROVAL_REQUIRED = false;

export interface PriceRange {
  minAcceptable: number;
  maxAcceptable: number;
}

/**
 * Ha diszpécser ír be árat egy partneres (HUF) foglalásra, az árnak a partner-árazásból számolt tartományba
 * kell esnie – különben admin-jóváhagyás kell. Adminnál és más pénznemnél nincs ellenőrzés.
 * Visszatérés: null = beírható; különben a tartomány, amin kívül esik.
 */
export async function checkDispatcherPriceRange(
  booking: Pick<Booking, "portal" | "priceCurrency">,
  price: number,
  currency: string | undefined,
  role: string | undefined
): Promise<PriceRange | null> {
  // 2026.11.30.: a diszpécserek által beírt árakhoz (egyedi foglalás és közös fuvar közös ára is)
  // NEM kell admin-jóváhagyás – a diszpécser bármilyen árat közvetlenül beírhat. Visszakapcsolás: true.
  if (!PRICE_APPROVAL_REQUIRED) return null;
  const effectiveCurrency = (currency ?? booking.priceCurrency ?? "HUF") as string;
  if (role !== "dispatcher" || !booking.portal || effectiveCurrency !== "HUF") return null;
  const partnerPricing = await getPartnerPricingByKey(booking.portal, { seedIfMissing: false });
  if (!partnerPricing || partnerPricing.vehicles.length === 0) return null;
  const prices = partnerPricing.vehicles.map((v) => v.newPrice2026);
  const minAcceptable = Math.min(...prices) * 0.7;
  // A partner-árazásból számolt felső határ reálisan alacsony tud lenni (pl. kisebb partnereknél
  // ~260 000 Ft), ami szükségtelen jóváhagyást kényszerít ki hosszabb/különleges utaknál - ezért
  // sosem alacsonyabb 1 500 000 Ft-nál.
  const maxAcceptable = Math.max(Math.max(...prices) * 1.5, 1_500_000);
  if (price < minAcceptable || price > maxAcceptable) {
    return { minAcceptable: Math.round(minAcceptable), maxAcceptable: Math.round(maxAcceptable) };
  }
  return null;
}

/**
 * Ár-jóváhagyás kérése egy foglaláshoz: a foglalás "jóváhagyásra vár" lesz, az adminok e-mailt kapnak.
 * Az ár maga csak az admin jóváhagyása után változik.
 */
export async function requestPriceApproval(
  booking: Booking,
  input: { requestedPrice: number; currency?: string; reason?: string },
  user: { email: string; name?: string }
): Promise<Booking | null> {
  const id = String(booking._id);
  const requestedCurrency = normalizeCurrency(input.currency ?? booking.priceCurrency);
  const now = Date.now();
  const col = await getBookingsCollection();

  await col.updateOne(
    { _id: new ObjectId(id) } as any,
    {
      $set: {
        priceApprovalStatus: "pending_approval",
        priceApprovalRequest: {
          requestedPrice: input.requestedPrice,
          requestedBy: user.email,
          requestedAt: now,
          originalPrice: booking.price,
          currency: requestedCurrency,
          reason: input.reason || undefined,
        },
        priceApprovalResponse: null,
        updatedAt: now,
      },
      $push: {
        auditTrail: {
          timestamp: now,
          action: "price.approval_requested",
          actor: user.email,
          details: `Jóváhagyás kérve: ${formatPrice(input.requestedPrice, requestedCurrency)}${input.reason ? ` - Indok: ${input.reason}` : ""}`,
        },
      },
    } as any
  );

  // Az ár beírása (jóváhagyásra küldve is) diszpécseri módosítás → "Módosított" (sárga).
  await markBookingTouchedByDispatcher(id);

  await createAuditLog({
    timestamp: now,
    action: "booking.modified",
    actor: user.email,
    targetType: "booking",
    targetId: id,
    details: {
      action: "price_approval_requested",
      requestedPrice: input.requestedPrice,
      reason: input.reason,
    },
  });

  // Admin felhasználók értesítése emailben
  try {
    const staffCol = await getStaffCollection();
    const admins = await staffCol.find({ role: "admin", isActivated: true }).toArray();

    const baseUrl = process.env.NEXT_PUBLIC_BASE_URL || process.env.BASE_URL || "http://localhost:3000";
    const bookingUrl = `${baseUrl}/bookings/${id}`;

    for (const admin of admins) {
      await sendEmail({
        to: admin.email,
        subject: `[Pannon Transfer] Ár jóváhagyás szükséges - #${booking.bookingCode}`,
        html: `
            <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
              <h2 style="color: #1e293b;">Ár jóváhagyás szükséges</h2>
              <p>Kedves Admin,</p>
              <p>A <strong>${user.name || user.email}</strong> diszpécher ár-jóváhagyást kért az alábbi foglaláshoz:</p>
              <table style="width: 100%; border-collapse: collapse; margin: 16px 0;">
                <tr style="background: #f8fafc;">
                  <td style="padding: 8px 12px; border: 1px solid #e2e8f0; font-weight: bold;">Foglalás kód</td>
                  <td style="padding: 8px 12px; border: 1px solid #e2e8f0;">${booking.bookingCode}</td>
                </tr>
                <tr>
                  <td style="padding: 8px 12px; border: 1px solid #e2e8f0; font-weight: bold;">Utas neve</td>
                  <td style="padding: 8px 12px; border: 1px solid #e2e8f0;">${booking.travelerName}</td>
                </tr>
                <tr style="background: #f8fafc;">
                  <td style="padding: 8px 12px; border: 1px solid #e2e8f0; font-weight: bold;">Útvonal</td>
                  <td style="padding: 8px 12px; border: 1px solid #e2e8f0;">${booking.fromAddress} → ${booking.toAddress}</td>
                </tr>
                <tr>
                  <td style="padding: 8px 12px; border: 1px solid #e2e8f0; font-weight: bold;">Indulás</td>
                  <td style="padding: 8px 12px; border: 1px solid #e2e8f0;">${booking.pickupDate} ${booking.pickupTime}</td>
                </tr>
                <tr style="background: #f8fafc;">
                  <td style="padding: 8px 12px; border: 1px solid #e2e8f0; font-weight: bold;">Jelenlegi ár</td>
                  <td style="padding: 8px 12px; border: 1px solid #e2e8f0;">${booking.price ? formatPrice(booking.price, booking.priceCurrency) : "Nincs beállítva"}</td>
                </tr>
                <tr>
                  <td style="padding: 8px 12px; border: 1px solid #e2e8f0; font-weight: bold; color: #0ea5e9;">Kért ár</td>
                  <td style="padding: 8px 12px; border: 1px solid #e2e8f0; color: #0ea5e9; font-weight: bold;">${formatPrice(input.requestedPrice, requestedCurrency)}</td>
                </tr>
                ${input.reason ? `
                <tr style="background: #f8fafc;">
                  <td style="padding: 8px 12px; border: 1px solid #e2e8f0; font-weight: bold;">Indok</td>
                  <td style="padding: 8px 12px; border: 1px solid #e2e8f0;">${input.reason}</td>
                </tr>
                ` : ""}
                <tr>
                  <td style="padding: 8px 12px; border: 1px solid #e2e8f0; font-weight: bold;">Diszpécher</td>
                  <td style="padding: 8px 12px; border: 1px solid #e2e8f0;">${user.name || user.email} (${user.email})</td>
                </tr>
              </table>
              <p>
                <a href="${bookingUrl}" style="display: inline-block; padding: 10px 20px; background: #1e293b; color: white; text-decoration: none; border-radius: 8px; font-weight: bold;">
                  Foglalás megtekintése és döntés
                </a>
              </p>
              <p style="color: #64748b; font-size: 14px;">Ezt az emailt automatikusan küldte a Pannon Transfer Diszpécser Rendszer.</p>
            </div>
          `,
      });
    }
  } catch (emailErr) {
    console.error("[price-approval] Email küldés sikertelen:", emailErr);
  }

  return getBookingById(id);
}

/** Függő ár-jóváhagyás visszavonása (pl. ha a közös ár szétosztását visszavonják, mielőtt az admin döntött). */
export async function withdrawPriceApproval(bookingId: string, actorEmail: string, details: string): Promise<void> {
  const col = await getBookingsCollection();
  const now = Date.now();
  await col.updateOne(
    { _id: new ObjectId(bookingId), priceApprovalStatus: "pending_approval" } as any,
    {
      $set: { priceApprovalStatus: null, priceApprovalRequest: null, updatedAt: now },
      $push: { auditTrail: { timestamp: now, action: "price.approval_withdrawn", actor: actorEmail, details } },
    } as any
  );
}

export type PriceCurrency = Currency;
