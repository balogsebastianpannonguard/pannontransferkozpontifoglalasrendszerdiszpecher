import { redirect } from "next/navigation";
import { getCurrentSession } from "@/lib/auth";
import DriverScheduleClient from "./DriverScheduleClient";

export const dynamic = "force-dynamic";

export const metadata = { title: "Beosztás naptár · Pannon Transfer" };

export default async function DriverSchedulePage() {
  const user = await getCurrentSession();
  if (!user || (user.role !== "dispatcher" && user.role !== "admin")) {
    redirect("/login?next=/driver-schedule");
  }
  return <DriverScheduleClient />;
}
