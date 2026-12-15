import type { Metadata } from "next";
import { Suspense } from "react";
import { BookingFlow } from "@/components/BookingFlow";
import { Logo } from "@/components/Logo";

export const metadata: Metadata = { title: "Book your chair" };

export default function BookPage() {
  return (
    <>
      <header className="sticky top-0 z-30 border-b border-cream/10 bg-ink/85 backdrop-blur-md"><div className="shell flex h-20 items-center"><Logo /></div></header>
      <main id="main" className="shell pb-24 pt-6">
        <p className="eyebrow mb-3">Online booking</p>
        <h1 className="display mb-10 text-[clamp(2.2rem,5vw,3.6rem)]">Book your chair</h1>
        <Suspense fallback={<div className="panel h-96 animate-pulse" />}><BookingFlow /></Suspense>
      </main>
    </>
  );
}
