import { z } from "zod";
import { fail, json, originOf, readJson, requireAdmin } from "@/lib/api";
import { getRepo } from "@/lib/db";
import { sendBookingEmail } from "@/lib/email";
import { manageToken } from "@/lib/token";

const actionSchema = z.object({ action: z.enum(["complete", "no_show", "cancel", "refunded"]) });

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const guard = await requireAdmin(request);
  if (guard.error) return guard.error;
  const { id } = await params;
  let body: unknown;
  try { body = await readJson(request); } catch { return fail(400, "bad_request", "Invalid request."); }
  const parsed = actionSchema.safeParse(body);
  if (!parsed.success) return fail(400, "invalid", "Unknown action.");

  const repo = getRepo();
  const booking = await repo.getBooking(id);
  if (!booking) return fail(404, "not_found", "Booking not found.");
  const now = new Date().toISOString();
  const { action } = parsed.data;

  if (action === "complete" || action === "no_show") {
    if (booking.status !== "confirmed") return fail(409, "bad_state", "Only confirmed bookings can be marked.");
    return json({ booking: await repo.setStatus(id, action === "complete" ? "completed" : "no_show", now) });
  }
  if (action === "refunded") {
    if (booking.refund !== "due") return fail(409, "bad_state", "No refund is due on this booking.");
    return json({ booking: await repo.markRefunded(id, now) });
  }
  if (booking.status !== "confirmed" && booking.status !== "pending_payment") return fail(409, "bad_state", "This booking can't be cancelled.");
  const cancelled = await repo.cancelBooking(id, now, booking.status === "confirmed" ? "due" : undefined);
  if (cancelled) await sendBookingEmail(cancelled, `${originOf(request)}/booking/${id}?t=${manageToken(id)}`, "cancelled");
  return json({ booking: cancelled });
}
