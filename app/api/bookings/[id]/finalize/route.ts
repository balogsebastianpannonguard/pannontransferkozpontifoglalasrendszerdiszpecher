import { NextRequest, NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { getCurrentSession } from "@/lib/auth";
import { getBookingById, getBookingsCollection, updateBooking } from "@/lib/bookings";
import { createAuditLog } from "@/lib/audit-logs";
import { sendEmail } from "@/lib/nodemailer";
import { driverEmailPartner } from "@/lib/driver-email";
import {
  buildDriverAssignmentEmail,
  buildTravelerFinalizedEmail,
} from "@/lib/email-templates";
import { buildTrackUrl } from "@/lib/partner-portal-url";
import { getMongoDb } from "@/lib/mongodb";
import { isNiBooking, niCopyRecipients } from "@/lib/ni-recipients";
import { logMemberSent, notifyDriverForGroupedBooking, RideGroupError } from "@/lib/ride-groups";

export const dynamic = "force-dynamic";

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentSession();
  if (!user) {
    return NextResponse.json({ error: "Nincs jogosultságod" }, { status: 401 });
  }

  try {
    // separate: a közös fuvar oldaláról, EGY útra indított külön kiküldés – nem megy összesítő, csak erről az útról szól.
    const { withDriver, separate } = await request.json();
    const { id } = await params;

    const booking = await getBookingById(id);

    if (!booking) {
      return NextResponse.json({ error: "A foglalás nem található" }, { status: 404 });
    }

    const pickupTime = booking.pickupTime?.trim() || "";
    if (!/^([01]\d|2[0-3]):([0-5]\d)$/.test(pickupTime)) {
      return NextResponse.json(
        { error: "A diszpécsernek érvényes HH:MM formátumú felvételi időpontot kell megadnia a véglegesítés előtt." },
        { status: 400 }
      );
    }

    if (withDriver && !booking.assignedDriverId) {
      return NextResponse.json({ error: "Nincs sofőr hozzárendelve" }, { status: 400 });
    }

    // Kiküldés sofőrnek → "Módosított" (sárga), de ha az utas már értesítve van ("Értesítve", kék)
    // vagy az út lezárult, a státusz nem lép vissza. Véglegesítés (utasnak) → "Értesítve" (kék).
    const newStatus =
      withDriver && ["confirmed", "in-progress", "completed", "cancelled"].includes(booking.status)
        ? booking.status
        : withDriver
          ? "modified"
          : "confirmed";
    const updateData: any = { status: newStatus };

    if (withDriver) {
      updateData.driverNotified = true;
      updateData.driverAcknowledged = false;
    }

    const actor = user.name || user.email;
    await updateBooking(id, updateData, actor, withDriver ? "Kiküldve a sofőrnek" : "Véglegesítve (utas értesítve)");

    const db = await getMongoDb();
    const assignedDriver =
      booking.assignedDriverId && ObjectId.isValid(booking.assignedDriverId)
        ? await db.collection("staff_users").findOne(
            { _id: new ObjectId(booking.assignedDriverId) },
            { projection: { name: 1, phone: 1, email: 1 } }
          )
        : null;

    const emailWarnings: string[] = [];
    // Közös fuvarban lévő útnál a sofőr nem kap utanként külön e-mailt: egy összesítő megy a fuvarról.
    let groupNotice: string | null = null;
    if (withDriver && booking.rideGroupId && separate !== true) {
      try {
        const res = await notifyDriverForGroupedBooking(id, { email: user.email, name: user.name, role: user.role });
        if (res) {
          groupNotice = res.message;
          if (res.warning) emailWarnings.push(res.warning);
        }
      } catch (err) {
        if (err instanceof RideGroupError) {
          return NextResponse.json({ error: err.message }, { status: err.status });
        }
        throw err;
      }
    }
    // Sofőr appos fuvar (jelenleg: teszt foglalás – a Sofőr appban csak ezek látszanak):
    // a sofőr az appban kap azonnali, hangos értesítést, e-mailt nem küldünk róla.
    // Az éles fuvaroknál az e-mail változatlanul megy, amíg azok nem látszanak az appban.
    const notifyInAppOnly = booking.isTest === true;
    if (withDriver && !groupNotice && !notifyInAppOnly) {
      if (!assignedDriver?.email) {
        emailWarnings.push("A sofőrhöz nincs e-mail cím beállítva, ezért a sofőri e-mail nem küldhető ki.");
      } else {
        const driverEmailHtml = buildDriverAssignmentEmail({
          bookingCode: booking.bookingCode,
          driverName: assignedDriver.name || booking.assignedDriverName || "Sofőr",
          travelerName: booking.travelerName,
          travelerPhone: booking.travelerPhone,
          companyName: booking.companyName,
          partner: driverEmailPartner(booking),
          payment: { paymentMethod: booking.paymentMethod, price: booking.price, priceCurrency: booking.priceCurrency, transferType: booking.transferType },
          pickupDate: booking.pickupDate,
          pickupTime,
          fromAddress: booking.fromAddress,
          toAddress: booking.toAddress,
          toType: booking.toType,
          flightNumber: booking.flightNumber,
          travelers: booking.travelers,
          luggage: booking.luggage,
          assignedVehicleName: booking.assignedVehicleName,
          comment: booking.comment,
          additionalPassengers: booking.additionalPassengers,
          extraPickups: booking.extraPickups,
          rideGroup: booking.rideGroupId && booking.rideGroupCode
            ? {
                code: booking.rideGroupCode,
                kind: booking.rideGroupKind,
                order: booking.rideGroupOrder,
                size: booking.rideGroupSize,
              }
            : undefined,
        });
        const driverEmailResult = await sendEmail({
          to: assignedDriver.email,
          subject: `Új fuvar érkezett · #${booking.bookingCode} · Pannon Transfer`,
          html: driverEmailHtml,
        });
        if (!driverEmailResult.success) {
          emailWarnings.push("A sofőri e-mail kiküldése nem sikerült.");
        }
      }
    }

    // A "Kiküldés Sofőrnek" csak a sofőrt értesíti, a "Véglegesítés" csak az utast (foglalót).
    if (!withDriver && booking.travelerEmail) {
      const travelerEmailHtml = buildTravelerFinalizedEmail({
        bookingCode: booking.bookingCode,
        travelerName: booking.travelerName,
        pickupDate: booking.pickupDate,
        pickupTime,
        fromAddress: booking.fromAddress,
        toAddress: booking.toAddress,
        toType: booking.toType,
        flightNumber: booking.flightNumber,
        travelers: booking.travelers,
        luggage: booking.luggage,
        transferType: booking.transferType,
        paymentMethod: booking.paymentMethod,
        companyName: booking.companyName,
        assignedDriverName:
          booking.assignedDriverName || assignedDriver?.name || undefined,
        assignedDriverPhone: assignedDriver?.phone || undefined,
        assignedVehicleName: booking.assignedVehicleName,
        price: booking.price,
        priceCurrency: booking.priceCurrency,
        comment: booking.comment,
        additionalPassengers: booking.additionalPassengers,
        trackUrl: buildTrackUrl(booking.bookingTrackToken),
        language: booking.language,
      });

      const finalizedSubject =
        booking.language === "en"
          ? `Your trip is confirmed · #${booking.bookingCode} · Pannon Transfer`
          : `Utazása véglegesítve · #${booking.bookingCode} · Pannon Transfer`;
      const travelerEmailResult = await sendEmail({
        to: booking.travelerEmail,
        subject: finalizedSubject,
        html: travelerEmailHtml,
      });

      if (!travelerEmailResult.success) {
        emailWarnings.push("A foglalás véglegesítve lett, de az utas e-mail kiküldése nem sikerült.");
      }

      // Az "Utas értesítve" sáv a diszpécser felületen ebből dolgozik. Ha egy korábbi sikeres értesítés
      // után az újabb kiküldés bukik el, az utas a régi adatokat ismeri — ezt is jelezni kell.
      try {
        const col = await getBookingsCollection();
        await col.updateOne({ _id: new ObjectId(id) } as any, {
          $set: {
            passengerNotified: travelerEmailResult.success ? true : !!booking.passengerNotified,
            passengerNotifyFailed: !travelerEmailResult.success,
            passengerNotifiedAt: Date.now(),
            passengerNotifiedBy: actor,
            passengerNotifiedTo: booking.travelerEmail,
          },
        });
      } catch (markError) {
        console.error("[finalize] passenger notified flag failed", markError);
      }

      // NI: az admin, a Location Support és az NI felügyelő is megkapja a véglegesítést.
      if (isNiBooking(booking)) {
        for (const copyTo of niCopyRecipients(booking)) {
          try {
            const copyResult = await sendEmail({ to: copyTo, subject: finalizedSubject, html: travelerEmailHtml });
            if (!copyResult.success) emailWarnings.push(`A másolat nem ment ki ide: ${copyTo}.`);
          } catch (copyError) {
            console.error("[finalize] NI copy failed", copyTo, copyError);
            emailWarnings.push(`A másolat nem ment ki ide: ${copyTo}.`);
          }
        }
      }
    }

    await createAuditLog({
      action: "booking.status_changed",
      actor: actor,
      targetType: "booking",
      targetId: id,
      timestamp: Date.now(),
      details: {
        from: booking.status,
        to: newStatus,
        message: withDriver ? "Kiküldve a sofőrnek (az utas nem kapott értesítést)." : "Véglegesítve (utas értesítve).",
      },
    });

    if (separate === true && booking.rideGroupId) {
      await logMemberSent(
        booking.rideGroupId,
        id,
        withDriver ? "driver" : "passenger",
        { email: user.email, name: user.name, role: user.role },
        withDriver
          ? `külön kiküldve: ${booking.assignedDriverName || "sofőr"}${booking.assignedVehicleName ? ` · ${booking.assignedVehicleName}` : ""}`
          : `utas értesítve (${booking.travelerEmail || "nincs e-mail cím"})`
      ).catch((err) => console.error("[finalize] ride group history failed", err));
    }

    const updatedBooking = await getBookingById(id);
    return NextResponse.json({
      success: true,
      booking: updatedBooking,
      warning: emailWarnings.length > 0 ? emailWarnings.join(" ") : null,
      groupNotice,
    });
  } catch (error: any) {
    console.error("[Booking Finalize API error]", error);
    return NextResponse.json({ error: "Szerver hiba" }, { status: 500 });
  }
}
