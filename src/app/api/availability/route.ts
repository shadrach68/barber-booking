import { fail, json } from "@/lib/api";
import { getRepo } from "@/lib/db";
import { availableSlots, dayStatus } from "@/lib/slots";
import { isDateString } from "@/lib/time";

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const serviceId = params.get("serviceId") ?? "";
  const date = params.get("date") ?? "";
  const staffId = params.get("staffId") ?? "any";
  if (!isDateString(date)) return fail(400, "invalid", "Pick a valid date.");

  try {
    const repo = getRepo();
    const service = (await repo.listServices()).find((s) => s.id === serviceId && s.active);
    if (!service) return fail(404, "invalid_service", "That service isn't available.");
    const now = new Date();
    const [locks, closures] = await Promise.all([repo.activeLocks(date, now.toISOString()), repo.listClosures()]);
    const status = dayStatus(date, closures, now);
    const slots = availableSlots({ date, durationMin: service.durationMin, locks, closures, now, staffId: staffId === "any" ? undefined : staffId });
    return json({ date, open: status.open, reason: status.reason ?? null, slots });
  } catch (error) {
    console.error("availability failed", error);
    return fail(503, "unavailable", "We couldn't load times. Please try again.");
  }
}
