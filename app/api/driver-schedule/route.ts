import { NextResponse } from "next/server";
import { getCurrentSession } from "@/lib/auth";
import {
  createScheduleEntry,
  deleteScheduleEntry,
  listScheduleEntries,
  ScheduleValidationError,
  setOccurrenceCancelled,
  updateScheduleEntry,
} from "@/lib/driver-schedule";
import { isDateKey } from "@/lib/driver-schedule-shared";

export const dynamic = "force-dynamic";

// Bármelyik diszpécser és admin láthatja és szerkesztheti.
async function requireStaff() {
  const user = await getCurrentSession();
  if (!user || (user.role !== "dispatcher" && user.role !== "admin")) return null;
  return user;
}

function fail(err: unknown) {
  if (err instanceof ScheduleValidationError) {
    return NextResponse.json({ error: err.message }, { status: 400 });
  }
  console.error("[driver-schedule]", err);
  return NextResponse.json({ error: "Szerver hiba" }, { status: 500 });
}

export async function GET(req: Request) {
  const user = await requireStaff();
  if (!user) return NextResponse.json({ error: "Nincs jogosultságod" }, { status: 401 });
  const { searchParams } = new URL(req.url);
  const from = searchParams.get("from");
  const to = searchParams.get("to");
  if (!isDateKey(from) || !isDateKey(to) || to < from) {
    return NextResponse.json({ error: "Hibás időszak" }, { status: 400 });
  }
  try {
    const entries = await listScheduleEntries(from, to);
    return NextResponse.json({ entries });
  } catch (err) {
    return fail(err);
  }
}

export async function POST(req: Request) {
  const user = await requireStaff();
  if (!user) return NextResponse.json({ error: "Nincs jogosultságod" }, { status: 401 });
  try {
    const body = await req.json();
    const entry = await createScheduleEntry(body, { email: user.email, name: user.name });
    return NextResponse.json({ entry });
  } catch (err) {
    return fail(err);
  }
}

export async function PATCH(req: Request) {
  const user = await requireStaff();
  if (!user) return NextResponse.json({ error: "Nincs jogosultságod" }, { status: 401 });
  try {
    const body = await req.json();
    const id = typeof body?.id === "string" ? body.id : "";
    if (!id) return NextResponse.json({ error: "Hiányzó azonosító" }, { status: 400 });
    const actor = { email: user.email, name: user.name };
    // Különjárat egy napjának kihagyása / visszaállítása
    if (typeof body.cancelDay === "string" || typeof body.restoreDay === "string") {
      const day = body.cancelDay ?? body.restoreDay;
      const entry = await setOccurrenceCancelled(id, day, typeof body.cancelDay === "string", actor);
      return NextResponse.json({ entry });
    }
    const entry = await updateScheduleEntry(id, body, actor);
    return NextResponse.json({ entry });
  } catch (err) {
    return fail(err);
  }
}

export async function DELETE(req: Request) {
  const user = await requireStaff();
  if (!user) return NextResponse.json({ error: "Nincs jogosultságod" }, { status: 401 });
  const id = new URL(req.url).searchParams.get("id") || "";
  try {
    const ok = await deleteScheduleEntry(id, { email: user.email, name: user.name });
    if (!ok) return NextResponse.json({ error: "A bejegyzés nem található" }, { status: 404 });
    return NextResponse.json({ ok: true });
  } catch (err) {
    return fail(err);
  }
}
