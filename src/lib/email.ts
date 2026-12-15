import { SHOP } from "./config";
import type { Booking } from "./db/types";
import { formatDateLong, formatTime12 } from "./time";
import { formatNaira } from "./money";

/** Sends through Resend when configured. A failed email never fails a booking. */
export async function sendBookingEmail(booking: Booking, manageUrl: string, kind: "confirmed" | "cancelled") {
  const { RESEND_API_KEY, BOOKING_EMAIL_FROM } = process.env;
  if (!RESEND_API_KEY || !BOOKING_EMAIL_FROM) return { sent: false as const, reason: "not_configured" };

  const when = `${formatDateLong(booking.date)} at ${formatTime12(booking.start)}`;
  const text = kind === "confirmed"
    ? `Hi ${booking.customer.name},\n\nYou're booked at ${SHOP.name}.\n\n${booking.serviceName} with ${booking.staffName}\n${when}\n${SHOP.address}\n\nDeposit paid: ${formatNaira(booking.depositKobo)} (balance ${formatNaira(booking.priceKobo - booking.depositKobo)} at the shop)\n\nManage or cancel: ${manageUrl}\n\nReference: ${booking.id}`
    : `Hi ${booking.customer.name},\n\nYour ${booking.serviceName} booking on ${when} has been cancelled.${booking.refund ? " Your deposit will be refunded to your original payment method." : ""}\n\n${SHOP.name}`;

  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: BOOKING_EMAIL_FROM, to: [booking.customer.email], subject: kind === "confirmed" ? `Booking confirmed: ${when}` : "Booking cancelled", text }),
      signal: AbortSignal.timeout(8000),
    });
    return res.ok ? { sent: true as const } : { sent: false as const, reason: `status_${res.status}` };
  } catch {
    return { sent: false as const, reason: "network" };
  }
}
