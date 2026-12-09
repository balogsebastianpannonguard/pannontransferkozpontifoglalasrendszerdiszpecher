"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ChevronRight, Link2 } from "lucide-react";
import type { RideGroup } from "@/lib/ride-groups-shared";
import { todayKey } from "./ui";

export interface UpcomingGroupCounts {
  byDriver: Record<string, number>;
  byVehicle: Record<string, number>;
}

/** A mai naptól kezdődő aktív közös fuvarok száma sofőrönként és autónként (a Sofőrök/Járművek oldalakhoz). */
export function useUpcomingGroupCounts(): UpcomingGroupCounts {
  const [counts, setCounts] = useState<UpcomingGroupCounts>({ byDriver: {}, byVehicle: {} });
  useEffect(() => {
    let ignore = false;
    (async () => {
      try {
        const res = await fetch(`/api/ride-groups?fromDate=${todayKey()}`, { credentials: "include", cache: "no-store" });
        if (!res.ok) return;
        const data = await res.json().catch(() => ({}));
        const byDriver: Record<string, number> = {};
        const byVehicle: Record<string, number> = {};
        for (const g of (data.groups || []) as RideGroup[]) {
          if (g.driverId) byDriver[g.driverId] = (byDriver[g.driverId] || 0) + 1;
          if (g.vehicleId) byVehicle[g.vehicleId] = (byVehicle[g.vehicleId] || 0) + 1;
        }
        if (!ignore) setCounts({ byDriver, byVehicle });
      } catch {}
    })();
    return () => {
      ignore = true;
    };
  }, []);
  return counts;
}

export function UpcomingGroupsLink({ count, filter, id }: { count: number; filter: "driverId" | "vehicleId"; id?: string }) {
  if (!id || count <= 0) return null;
  return (
    <Link
      href={`/ride-groups?${filter}=${encodeURIComponent(id)}`}
      className="flex items-center gap-2 rounded-2xl border border-indigo-200 bg-indigo-50 px-3 py-2 text-[12.5px] font-bold text-indigo-700 transition hover:bg-indigo-100"
    >
      <Link2 className="h-4 w-4 shrink-0" />
      <span className="flex-1">
        {count} közelgő közös fuvar
      </span>
      <ChevronRight className="h-4 w-4 shrink-0" />
    </Link>
  );
}
