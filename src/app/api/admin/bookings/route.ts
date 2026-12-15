import { fail, json, requireAdmin } from "@/lib/api";
import { withEffectiveStatus } from "@/lib/booking-service";
import { getRepo } from "@/lib/db";
import { addDays, isDateString, shopNow } from "@/lib/time";

export async function GET(request: Request) {
  const guard = await requireAdmin(request);
  if (guard.error) return guard.error;
  const params = new URL(request.url).searchParams;
  const today = shopNow().date;
  const from = params.get("from") ?? today;
  const to = params.get("to") ?? addDays(today, 30);
  if (!isDateString(from) || !isDateString(to) || to < from) return fail(400, "invalid", "Invalid date range.");
  const now = new Date();
  const bookings = (await getRepo().listBookings(from, to)).map((b) => withEffectiveStatus(b, now));
  return json({ from, to, bookings });
}
