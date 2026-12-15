import { clientIp, fail, json, originOf, rateLimited, readJson, sameOrigin } from "@/lib/api";
import { BookingError, createBooking } from "@/lib/booking-service";
import { getRepo } from "@/lib/db";
import { getPaymentProvider } from "@/lib/payments";
import { createBookingSchema, flattenErrors } from "@/lib/validation";

const STATUS = { invalid_service: 404, slot_unavailable: 409, payment_unavailable: 503, not_found: 404, forbidden: 403, late_cancel: 409, bad_state: 409 } as const;

export async function POST(request: Request) {
  if (!sameOrigin(request)) return fail(403, "forbidden", "Cross-site request refused.");
  if (rateLimited(`book:${clientIp(request)}`, 10, 10 * 60_000)) return fail(429, "rate_limited", "Too many attempts. Please wait a few minutes.");

  let body: unknown;
  try { body = await readJson(request); } catch { return fail(400, "bad_request", "Invalid request."); }
  const parsed = createBookingSchema.safeParse(body);
  if (!parsed.success) return fail(400, "invalid", "Please check the highlighted fields.", { errors: flattenErrors(parsed.error) });

  try {
    const result = await createBooking({ repo: getRepo(), provider: getPaymentProvider(), origin: originOf(request) }, parsed.data);
    return json(result, 201);
  } catch (error) {
    if (error instanceof BookingError) return fail(STATUS[error.code], error.code, error.message);
    console.error("create booking failed", error);
    return fail(500, "server_error", "Something went wrong. Please try again.");
  }
}
