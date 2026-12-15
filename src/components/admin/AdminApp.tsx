"use client";

import { LogOut } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { hardNavigate } from "@/lib/navigate";
import { Logo } from "../Logo";
import { BookingsTab } from "./BookingsTab";
import { ClosuresTab } from "./ClosuresTab";
import { ServicesTab } from "./ServicesTab";

const TABS = [{ id: "bookings", label: "Bookings" }, { id: "services", label: "Services" }, { id: "closed", label: "Closed days" }] as const;

export function AdminApp({ email }: { email: string }) {
  const [tab, setTab] = useState<(typeof TABS)[number]["id"]>("bookings");

  async function signOut() {
    await fetch("/api/admin/session", { method: "DELETE" });
    hardNavigate("/admin/login");
  }

  return (
    <>
      <header className="border-b border-cream/10">
        <div className="shell flex h-20 items-center justify-between gap-4">
          <div className="flex items-center gap-4"><Logo /><span className="badge hidden border-brass/40 text-brass-soft sm:inline-flex">Admin</span></div>
          <div className="flex items-center gap-3 text-sm">
            <Link href="/" className="hidden text-muted hover:text-cream sm:block">View site</Link>
            <span className="hidden text-muted md:block">{email}</span>
            <button type="button" className="btn btn-ghost btn-sm" onClick={signOut}><LogOut className="size-4" /> Sign out</button>
          </div>
        </div>
      </header>
      <main id="main" className="shell py-10">
        <div role="tablist" aria-label="Admin sections" className="mb-10 flex gap-2 overflow-x-auto">
          {TABS.map((t) => (
            <button key={t.id} id={`tab-${t.id}`} role="tab" aria-selected={tab === t.id} aria-controls={`panel-${t.id}`} className="chip shrink-0" data-active={tab === t.id} onClick={() => setTab(t.id)}>{t.label}</button>
          ))}
        </div>
        <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`}>
          {tab === "bookings" && <BookingsTab />}
          {tab === "services" && <ServicesTab />}
          {tab === "closed" && <ClosuresTab />}
        </div>
      </main>
    </>
  );
}
