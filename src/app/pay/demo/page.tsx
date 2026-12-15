import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { DemoPayButton } from "@/components/DemoPayButton";
import { Logo } from "@/components/Logo";
import { getRepo } from "@/lib/db";
import { formatNaira } from "@/lib/money";
import { getPaymentProvider } from "@/lib/payments";
import { manageToken } from "@/lib/token";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Demo checkout", robots: { index: false } };

/** A stand-in for Paystack's page so the whole flow can be tried without an account. Never charges anyone. */
export default async function DemoCheckout({ searchParams }: { searchParams: Promise<{ ref?: string }> }) {
  if (getPaymentProvider()?.name !== "demo") notFound();
  const { ref = "" } = await searchParams;
  const booking = ref.startsWith("demo_") ? await getRepo().findBookingByPaymentRef(ref) : null;
  if (!booking) notFound();
  if (booking.status === "confirmed") redirect(`/booking/${booking.id}?t=${manageToken(booking.id)}`);

  return (
    <>
      <header className="shell flex h-20 items-center"><Logo /></header>
      <main id="main" className="shell max-w-md pb-24 pt-6">
        <p className="mb-6 rounded-xl border border-brass/50 bg-brass/10 p-3 text-center text-sm font-semibold text-brass-soft">DEMO MODE · no real payment is taken</p>
        <div className="panel p-8">
          <p className="eyebrow">Demo checkout</p>
          <h1 className="display mt-3 text-4xl">{formatNaira(booking.depositKobo)}</h1>
          <p className="mt-2 text-muted">Deposit for {booking.serviceName} with {booking.staffName}.</p>
          <DemoPayButton reference={ref} label={`Pay ${formatNaira(booking.depositKobo)} (demo)`} />
          <p className="mt-4 text-xs text-muted">On a live shop this page is Paystack&apos;s secure card, bank and USSD checkout.</p>
        </div>
      </main>
    </>
  );
}
