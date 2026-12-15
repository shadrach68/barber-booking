import { fail, json, originOf, readJson, sameOrigin } from "@/lib/api";
import { confirmByReference } from "@/lib/booking-service";
import { getRepo } from "@/lib/db";
import { sendBookingEmail } from "@/lib/email";
import { getPaymentProvider } from "@/lib/payments";
import { manageToken } from "@/lib/token";

/** The "Pay" button of the fake checkout. Only exists when DEMO_PAYMENTS=1 and no real Paystack key is set. */
export async function POST(request: Request) {
  const provider = getPaymentProvider();
  if (provider?.name !== "demo") return fail(404, "not_found", "Not found.");
  if (!sameOrigin(request)) return fail(403, "forbidden", "Cross-site request refused.");

  let reference = "";
  try { reference = String((await readJson(request) as { reference?: string } | null)?.reference ?? ""); } catch { return fail(400, "bad_request", "Invalid request."); }
  if (!reference.startsWith("demo_")) return fail(400, "bad_request", "Invalid reference.");

  const repo = getRepo();
  const booking = await repo.findBookingByPaymentRef(reference);
  if (!booking) return fail(404, "not_found", "We couldn't find that booking.");

  const outcome = await confirmByReference({ repo, provider }, reference, { status: "success", amountKobo: booking.depositKobo, currency: "NGN" });
  if (outcome.state === "confirmed") await sendBookingEmail(outcome.booking, `${originOf(request)}/booking/${booking.id}?t=${manageToken(booking.id)}`, "confirmed");
  return json({ state: outcome.state, bookingId: booking.id, token: manageToken(booking.id) });
}
