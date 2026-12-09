import { redirect } from "next/navigation";
import { getCurrentSession } from "@/lib/auth";
import NewRideGroupClient from "./NewRideGroupClient";

export const dynamic = "force-dynamic";

export const metadata = { title: "Új összeültetés · Pannon Transfer" };

export default async function NewRideGroupPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const user = await getCurrentSession();
  if (!user || (user.role !== "dispatcher" && user.role !== "admin")) {
    redirect("/login?next=/ride-groups/new");
  }
  const sp = await searchParams;
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) || "";
  const date = /^\d{4}-\d{2}-\d{2}$/.test(one(sp.date)) ? one(sp.date) : "";
  const withIds = (Array.isArray(sp.with) ? sp.with : one(sp.with).split(","))
    .map((s) => s.trim())
    .filter((s) => /^[a-f0-9]{24}$/i.test(s));
  const kind = one(sp.kind) === "chain" ? "chain" : "shared";
  return <NewRideGroupClient initialDate={date} initialSelected={withIds} initialKind={kind} />;
}
