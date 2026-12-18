import Link from "next/link";
import { sortVehiclesByName } from "@/lib/vehicle-sort";
import { redirect } from "next/navigation";
import { getCurrentSession } from "@/lib/auth";
import { getRideGroupView } from "@/lib/ride-groups";
import { getDrivers } from "@/lib/drivers";
import { listVehicles } from "@/lib/vehicles";
import RideGroupDetailClient, { type DriverOption, type VehicleOption } from "./RideGroupDetailClient";

export const dynamic = "force-dynamic";

export const metadata = { title: "Közös fuvar · Pannon Transfer" };

export default async function RideGroupDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const { id } = await params;
  const user = await getCurrentSession();
  if (!user || (user.role !== "dispatcher" && user.role !== "admin")) {
    redirect(`/login?next=/ride-groups/${encodeURIComponent(id)}`);
  }
  const [view, drivers, vehicles, sp] = await Promise.all([getRideGroupView(id), getDrivers(), listVehicles(), searchParams]);

  if (!view) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-gradient-to-br from-slate-50 via-indigo-50/30 to-violet-50/40 px-4">
        <div className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-8 text-center shadow-xl">
          <div className="text-[10px] font-black uppercase tracking-[0.22em] text-slate-400">404 · Nem található</div>
          <h1 className="mt-2 font-serif text-2xl font-bold text-slate-900">A közös fuvar nem létezik</h1>
          <Link href="/ride-groups" className="mt-6 inline-flex rounded-2xl bg-indigo-600 px-5 py-3 text-xs font-black uppercase tracking-wider text-white">
            Vissza az összeültetésekhez
          </Link>
        </div>
      </div>
    );
  }

  const driverOptions: DriverOption[] = drivers.map((d) => ({ id: String(d._id), name: d.name, status: d.status, phone: d.phone }));
  const vehicleOptions: VehicleOption[] = sortVehiclesByName(vehicles).map((v) => ({
    id: String(v._id),
    name: v.name,
    plates: v.plates,
    seats: v.seats,
    condition: v.condition,
    type: v.type,
  }));

  return (
    <RideGroupDetailClient
      initialView={JSON.parse(JSON.stringify(view))}
      drivers={driverOptions}
      vehicles={vehicleOptions}
      viewerName={user.name || user.email}
      justCreated={sp.created === "1" ? "created" : sp.joined === "1" ? "joined" : null}
    />
  );
}
