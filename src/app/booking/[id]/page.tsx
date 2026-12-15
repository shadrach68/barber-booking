import { CalendarCheck, CircleAlert, CircleCheck, CircleX, Clock, MapPin } from "lucide-react";
import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { CancelBooking } from "@/components/CancelBooking";
import { Logo } from "@/components/Logo";
import { originFromHeaders } from "@/lib/api";
import { confirmByReference, withEffectiveStatus } from "@/lib/booking-service";
import { BOOKING_RULES, SHOP } from "@/lib/config";
import { getRepo } from "@/lib/db";
import type { Booking } from "@/lib/db/types";
import { sendBookingEmail } from "@/lib/email";
import { formatNaira } from "@/lib/money";
import { getPaymentProvider } from "@/lib/payments";
import { formatDateLong, formatTime12 } from "@/lib/time";
import { manageToken, tokenMatches } from "@/lib/token";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Your booking", robots: { index: false } };

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ t?: string; reference?: string; trxref?: string }> };

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <>
      <header className="shell flex h-20 items-center"><Logo /></header>
      <main id="main" className="shell max-w-2xl pb-24 pt-6">{children}</main>
    </>
  );
}

const Missing = () => (
  <Shell>
    <h1 className="display text-4xl">We couldn&apos;t find that booking</h1>
    <p className="mt-4 text-muted">The link may be incomplete. Open it again from your confirmation message, or contact the shop on {SHOP.phone}.</p>
    <Link href="/book" className="btn btn-primary mt-8">Make a new booking</Link>
  </Shell>
);

export default async function BookingPage({ params, searchParams }: Props) {
  const { id } = await params;
  const sp = await searchParams;
  if (!tokenMatches(id, sp.t)) return <Missing />;

  const repo = getRepo();
  let booking = await repo.getBooking(id);
  if (!booking) return <Missing />;

  // Back from the payment page: check with Paystack before saying anything.
  const reference = sp.reference ?? sp.trxref;
  if (booking.status === "pending_payment" && reference === booking.paymentRef) {
    const outcome = await confirmByReference({ repo, provider: getPaymentProvider() }, reference);
    if (outcome.booking) booking = outcome.booking;
    if (outcome.state === "confirmed") {
      const origin = originFromHeaders(await headers());
      await sendBookingEmail(outcome.booking, `${origin}/booking/${id}?t=${manageToken(id)}`, "confirmed");
    }
  }

  const b: Booking = withEffectiveStatus(booking, new Date());
  const when = `${formatDateLong(b.date)} at ${formatTime12(b.start)}`;
  const balance = formatNaira(b.priceKobo - b.depositKobo);

  const heading = {
    confirmed: { icon: CircleCheck, tone: "text-ok", title: "You're booked", text: `See you ${formatDateLong(b.date)}.` },
    completed: { icon: CircleCheck, tone: "text-ok", title: "All done", text: "Thanks for visiting. We hope to see you again." },
    pending_payment: { icon: Clock, tone: "text-brass", title: "Waiting for your payment", text: reference ? "We haven't received your payment yet. If you've just paid, refresh in a moment." : "Complete the payment to confirm this booking." },
    expired: { icon: CircleAlert, tone: "text-brass", title: "This hold has expired", text: "The slot was released because the deposit wasn't paid in time. You're welcome to book again." },
    cancelled: { icon: CircleX, tone: "text-muted", title: "Booking cancelled", text: b.refund ? "Your deposit is being refunded to your original payment method." : "Nothing was charged." },
    no_show: { icon: CircleX, tone: "text-muted", title: "Marked as a no-show", text: "We missed you. Call the shop if this is a mistake." },
    payment_conflict: { icon: CircleAlert, tone: "text-danger", title: "Sorry, this time was taken", text: "Your payment arrived after the hold expired and someone else had booked the slot. Your deposit will be refunded in full." },
  }[b.status];
  const Icon = heading.icon;

  return (
    <Shell>
      <Icon className={`size-10 ${heading.tone}`} aria-hidden />
      <h1 className="display mt-4 text-[clamp(2.2rem,6vw,3.4rem)]">{heading.title}</h1>
      <p className="mt-3 text-lg text-muted" role="status">{heading.text}</p>

      <dl className="panel mt-10 divide-y divide-cream/10 text-sm">
        {[
          ["Service", `${b.serviceName} · ${b.durationMin} min`],
          ["Barber", b.staffName],
          ["When", when],
          ["Name", b.customer.name],
          ["Deposit", `${formatNaira(b.depositKobo)}${b.paidAt ? " · paid" : ""}`],
          ["Balance at the shop", balance],
          ["Reference", b.id.slice(0, 8).toUpperCase()],
        ].map(([k, v]) => (
          <div key={k} className="flex justify-between gap-6 px-5 py-3.5"><dt className="text-muted">{k}</dt><dd className="text-right font-medium">{v}</dd></div>
        ))}
        {b.refund && <div className="flex justify-between gap-6 px-5 py-3.5"><dt className="text-muted">Refund</dt><dd className="font-medium">{b.refund === "done" ? "Sent" : "On its way"}</dd></div>}
      </dl>

      {(b.status === "confirmed" || b.status === "pending_payment") && (
        <p className="mt-6 flex gap-2 text-sm text-muted"><MapPin className="mt-0.5 size-4 shrink-0 text-brass" />{SHOP.name}, {SHOP.address}</p>
      )}
      {b.status === "pending_payment" && b.paymentRef.startsWith("demo_") && (
        <Link href={`/pay/demo?ref=${b.paymentRef}`} className="btn btn-primary mt-6">Continue to demo payment</Link>
      )}
      {b.status === "confirmed" && (
        <>
          <p className="mt-2 flex gap-2 text-sm text-muted"><CalendarCheck className="mt-0.5 size-4 shrink-0 text-brass" />Bookmark this page: it&apos;s your link to manage the appointment.</p>
          <CancelBooking id={b.id} token={sp.t!} freeCancelHours={BOOKING_RULES.freeCancelHours} refundable />
        </>
      )}
      {(b.status === "expired" || b.status === "cancelled" || b.status === "payment_conflict") && <Link href="/book" className="btn btn-primary mt-8">Book another time</Link>}
      <Link href="/" className="mt-8 block text-sm text-muted hover:text-cream">← Back to the shop</Link>
    </Shell>
  );
}
