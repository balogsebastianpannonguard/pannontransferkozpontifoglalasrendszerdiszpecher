import { redirect } from "next/navigation";
import { getCurrentSession } from "@/lib/auth";
import RideGroupsListClient from "./RideGroupsListClient";

export const dynamic = "force-dynamic";

export const metadata = { title: "Összeültetés · Pannon Transfer" };

export default async function RideGroupsPage() {
  const user = await getCurrentSession();
  if (!user || (user.role !== "dispatcher" && user.role !== "admin")) {
    redirect("/login?next=/ride-groups");
  }
  return <RideGroupsListClient />;
}
