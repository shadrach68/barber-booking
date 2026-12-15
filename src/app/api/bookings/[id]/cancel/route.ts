import { fail, json, originOf, readJson, sameOrigin } from "@/lib/api";
import { BookingError, cancelByCustomer } from "@/lib/booking-service";
import { getRepo } from "@/lib/db";
import { sendBookingEmail } from "@/lib/email";
import { manageToken } from "@/lib/token";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!sameOrigin(request)) return fail(403, "forbidden", "Cross-site request refused.");
  const { id } = await params;
  let token: string | null = null;
  try { token = (await readJson(request) as { token?: string } | null)?.token ?? null; } catch { return fail(400, "bad_request", "Invalid request."); }

  try {
    const booking = await cancelByCustomer({ repo: getRepo() }, id, token);
    await sendBookingEmail(booking, `${originOf(request)}/booking/${id}?t=${manageToken(id)}`, "cancelled");
    return json({ booking });
  } catch (error) {
    if (error instanceof BookingError) return fail(error.code === "not_found" ? 404 : 409, error.code, error.message);
    console.error("cancel failed", error);
    return fail(500, "server_error", "Something went wrong. Please try again.");
  }
}
