import { redirect } from "next/navigation";
import { getCurrentSession, isVerifiedAdmin } from "@/lib/auth";
import DriverAppClient from "./DriverAppClient";

export const dynamic = "force-dynamic";

export const metadata = { title: "Sofőr applikáció · Pannon Transfer" };

export default async function DriverAppPage() {
  const user = await getCurrentSession();
  if (!user) redirect("/login?next=/driver-app");
  // Csak admin – a diszpécserek (pl. Rebeka, András) a főoldalra kerülnek.
  if (!(await isVerifiedAdmin(user))) redirect("/");
  return <DriverAppClient />;
}
