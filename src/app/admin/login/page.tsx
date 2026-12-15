import type { Metadata } from "next";
import { Logo } from "@/components/Logo";
import { AdminLogin } from "@/components/AdminLogin";

export const metadata: Metadata = { title: "Admin sign in", robots: { index: false } };

export default function LoginPage() {
  return (
    <>
      <header className="shell flex h-20 items-center"><Logo /></header>
      <main id="main" className="shell max-w-md pb-24 pt-10">
        <p className="eyebrow mb-3">Shop owner</p>
        <h1 className="display mb-8 text-4xl">Sign in</h1>
        <AdminLogin />
      </main>
    </>
  );
}
