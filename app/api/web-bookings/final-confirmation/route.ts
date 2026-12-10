import { NextRequest, NextResponse } from "next/server";
import { getCurrentSession } from "@/lib/auth";
import { createAuditLog } from "@/lib/audit-logs";
import { callWebsiteApi } from "@/lib/web-bookings";

export const dynamic = "force-dynamic";

const REQUIRED = ["bookingId", "driverPhone", "licensePlate", "pickupDate", "pickupTime", "pickupAddress"] as const;

export async function POST(request: NextRequest) {
  const user = await getCurrentSession();
  if (!user) return NextResponse.json({ error: "Nincs jogosultságod" }, { status: 401 });

  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const payload: Record<string, unknown> = {};
  for (const field of REQUIRED) {
    const value = typeof body[field] === "string" ? (body[field] as string).trim() : "";
    if (!value) return NextResponse.json({ error: "Minden mező kitöltése kötelező!" }, { status: 400 });
    payload[field] = value;
  }

  const result = await callWebsiteApi("/api/admin/send-final-confirmation", {
    method: "POST",
    body: { ...payload, actor: user.name || user.email },
  });
  if (!result.ok) {
    return NextResponse.json(
      { error: result.data?.error || "A művelet nem sikerült." },
      { status: result.status >= 400 && result.status < 600 ? result.status : 502 }
    );
  }

  try {
    await createAuditLog({
      timestamp: Date.now(),
      action: "web-booking.final-confirmation",
      actor: user.email,
      targetType: "booking",
      targetId: String(payload.bookingId),
      details: JSON.stringify({ ...payload, bookingId: undefined }),
    });
  } catch {}

  return NextResponse.json({ success: true });
}
