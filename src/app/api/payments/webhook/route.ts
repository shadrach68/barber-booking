import { NextResponse } from "next/server";
import { originOf } from "@/lib/api";
import { confirmByReference } from "@/lib/booking-service";
import { getRepo } from "@/lib/db";
import { sendBookingEmail } from "@/lib/email";
import { getPaymentProvider, validWebhookSignature } from "@/lib/payments";
import { manageToken } from "@/lib/token";

/** Paystack calls this when a charge succeeds. Set it in the Paystack dashboard: {site}/api/payments/webhook */
export async function POST(request: Request) {
  const secret = process.env.PAYSTACK_SECRET_KEY;
  if (!secret) return new NextResponse(null, { status: 404 });

  const raw = await request.text();
  if (!validWebhookSignature(raw, request.headers.get("x-paystack-signature"), secret)) return new NextResponse(null, { status: 401 });

  try {
    const event = JSON.parse(raw) as { event?: string; data?: { reference?: string } };
    const reference = event.data?.reference;
    if (event.event === "charge.success" && reference) {
      // We still ask Paystack, rather than trusting the body, before confirming anything.
      const outcome = await confirmByReference({ repo: getRepo(), provider: getPaymentProvider() }, reference);
      if (outcome.state === "confirmed") await sendBookingEmail(outcome.booking, `${originOf(request)}/booking/${outcome.booking.id}?t=${manageToken(outcome.booking.id)}`, "confirmed");
    }
  } catch (error) {
    console.error("webhook handling failed", error);
    return new NextResponse(null, { status: 500 }); // Paystack will retry
  }
  return new NextResponse(null, { status: 200 });
}
