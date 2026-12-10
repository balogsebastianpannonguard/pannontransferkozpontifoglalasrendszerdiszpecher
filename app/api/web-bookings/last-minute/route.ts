import { NextRequest, NextResponse } from "next/server";
import { getCurrentSession } from "@/lib/auth";
import { callWebsiteApi } from "@/lib/web-bookings";

export const dynamic = "force-dynamic";

/** A weboldal last minute sávjának beállításai – a weboldal saját végpontját hívjuk tovább. */
async function forward(request: NextRequest, method: "GET" | "POST" | "PUT") {
  const user = await getCurrentSession();
  if (!user) return NextResponse.json({ error: "Nincs jogosultságod" }, { status: 401 });
  const search = new URL(request.url).search;
  const body = method === "GET" ? undefined : await request.json().catch(() => ({}));
  const result = await callWebsiteApi(`/api/last-minute${search}`, { method, body });
  return NextResponse.json(result.data ?? {}, { status: result.status });
}

export async function GET(request: NextRequest) {
  return forward(request, "GET");
}

export async function POST(request: NextRequest) {
  return forward(request, "POST");
}

export async function PUT(request: NextRequest) {
  return forward(request, "PUT");
}
