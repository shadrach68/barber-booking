import { BOOKING_RULES, HOURS, STAFF } from "./config";
import { addDays, fromMinutes, minutesUntil, shopNow, toMinutes, weekdayOf } from "./time";

/** One occupied 30-minute block of one barber's day. */
export type Lock = { staffId: string; date: string; start: string };

export const blocksFor = (start: string, durationMin: number, step = BOOKING_RULES.slotStepMin) => {
  const first = toMinutes(start);
  const count = Math.ceil(durationMin / step);
  return Array.from({ length: count }, (_, i) => fromMinutes(first + i * step));
};

export const lockId = (staffId: string, date: string, start: string) => `${staffId}_${date}_${start.replace(":", "")}`;

export type DayStatus = { open: boolean; reason?: "closed" | "past" | "too_far" | "holiday" };

export function dayStatus(date: string, closures: string[], now: Date = new Date()): DayStatus {
  const today = shopNow(now).date;
  if (date < today) return { open: false, reason: "past" };
  if (date > addDays(today, BOOKING_RULES.maxDaysAhead)) return { open: false, reason: "too_far" };
  if (closures.includes(date)) return { open: false, reason: "holiday" };
  if (!HOURS[weekdayOf(date)]) return { open: false, reason: "closed" };
  return { open: true };
}

export type Slot = { start: string; staffIds: string[] };

/**
 * Start times a customer can pick for a service on a day. A slot is offered only when a barber is free
 * for the whole duration, the shop is open until it ends, and it is not too soon.
 */
export function availableSlots(opts: {
  date: string;
  durationMin: number;
  locks: Lock[];
  closures?: string[];
  staffId?: string;
  now?: Date;
}): Slot[] {
  const { date, durationMin, locks, closures = [], staffId, now = new Date() } = opts;
  if (!dayStatus(date, closures, now).open) return [];
  const hours = HOURS[weekdayOf(date)]!;
  const step = BOOKING_RULES.slotStepMin;
  const taken = new Set(locks.filter((l) => l.date === date).map((l) => `${l.staffId}_${l.start}`));
  const barbers = STAFF.filter((s) => !staffId || s.id === staffId);

  const slots: Slot[] = [];
  const closeAt = toMinutes(hours.close);
  for (let t = toMinutes(hours.open); t + durationMin <= closeAt; t += step) {
    const start = fromMinutes(t);
    if (minutesUntil(date, start, now) < BOOKING_RULES.minLeadMin) continue;
    const free = barbers.filter((b) => blocksFor(start, durationMin).every((blk) => !taken.has(`${b.id}_${blk}`)));
    if (free.length) slots.push({ start, staffIds: free.map((b) => b.id) });
  }
  return slots;
}
