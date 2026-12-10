import Link from "next/link";
import { redirect } from "next/navigation";
import { requireAuthSession } from "@/lib/auth";
import WebBookingsClient from "./WebBookingsClient";

export const dynamic = "force-dynamic";

export const metadata = { title: "Weboldal foglalások – Pannon Transfer diszpécser" };

export default async function WebBookingsPage() {
  const session = await requireAuthSession();
  if (!session) redirect("/login");

  return (
    <div className="min-h-screen flex flex-col bg-[#F7F5F1] text-[#0B1A2A] pt-6 pb-12">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 w-full">
        <div className="relative overflow-hidden mb-6 rounded-2xl bg-gradient-to-br from-[#0B1A2A] via-[#112A44] to-[#0A1520] border border-white/10 shadow-[0_16px_48px_-18px_rgba(11,26,42,0.5)]">
          <div className="absolute inset-0 opacity-[0.04]" style={{ backgroundImage: "radial-gradient(#F5C518 1px, transparent 1px)", backgroundSize: "22px 22px" }} />
          <div className="absolute -top-20 -right-16 w-[280px] h-[280px] rounded-full bg-gradient-to-br from-[#F5C518]/15 via-[#F5C518]/5 to-transparent blur-2xl" />
          <div className="absolute inset-x-0 bottom-0 h-[3px] bg-gradient-to-r from-[#F5C518] via-[#F5C518]/60 to-transparent" />
          <div className="relative px-5 sm:px-8 py-5 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-4 min-w-0">
              <Link
                href="/"
                className="shrink-0 inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white/[0.07] border border-white/10 text-white text-xs font-extrabold uppercase tracking-wider hover:bg-white/[0.12] transition-colors"
              >
                <span aria-hidden>←</span> Irányítópult
              </Link>
              <div className="min-w-0">
                <h1 className="text-[1.28rem] sm:text-[1.45rem] font-black text-white tracking-tight leading-tight">
                  Weboldal foglalások
                  <span className="ml-2 text-[#F5C518]">pannontransfer.eu</span>
                </h1>
                <p className="mt-1 text-[10.5px] font-semibold tracking-[0.18em] uppercase text-white/50">
                  Magán- és céges transzfer · Autóbérlés · Last minute · Árajánlat és visszaigazolás
                </p>
              </div>
            </div>
            <a
              href="https://www.pannontransfer.eu"
              target="_blank"
              rel="noopener noreferrer"
              className="shrink-0 inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#F5C518] text-[#0B1A2A] text-xs font-black uppercase tracking-wider hover:bg-[#ffd633] transition-colors"
            >
              Weboldal megnyitása ↗
            </a>
          </div>
        </div>
        <WebBookingsClient />
      </div>
    </div>
  );
}
