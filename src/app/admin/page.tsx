import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { AdminApp } from "@/components/admin/AdminApp";
import { adminFromCookie, SESSION_COOKIE } from "@/lib/auth";
import { firebaseConfigured } from "@/lib/db";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Admin", robots: { index: false } };

export default async function AdminPage() {
  if (!firebaseConfigured()) {
    return (
      <main id="main" className="shell max-w-xl py-24">
        <h1 className="display text-4xl">Admin needs Firebase</h1>
        <p className="mt-4 text-muted">Firebase isn&apos;t configured on this server yet. Add the Firebase settings from the README and reload.</p>
      </main>
    );
  }
  const admin = await adminFromCookie((await cookies()).get(SESSION_COOKIE)?.value);
  if (!admin) redirect("/admin/login");
  return <AdminApp email={admin.email} />;
}
