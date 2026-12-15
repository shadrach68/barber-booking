import { randomUUID } from "node:crypto";
import { BOOKING_RULES, SHOP, STAFF } from "./config";
import type { Booking, Repo } from "./db/types";
import { depositFor } from "./money";
import type { PaymentProvider, Verification } from "./payments";
import { PaymentError } from "./payments";
import { manageToken, tokenMatches } from "./token";
import { availableSlots, blocksFor } from "./slots";
import { fromMinutes, minutesUntil, toMinutes } from "./time";
import type { CreateBookingInput } from "./validation";

export class BookingError extends Error {
  constructor(public code: "invalid_service" | "slot_unavailable" | "payment_unavailable" | "not_found" | "forbidden" | "late_cancel" | "bad_state", message: string) {
    super(message);
  }
}

/** What customers and the browser may see. */
export type PublicBooking = Booking;
export const toPublic = (b: Booking): PublicBooking => b;

/** An unpaid booking whose hold ran out is shown as expired. */
export function withEffectiveStatus(b: Booking, now: Date): Booking {
  return b.status === "pending_payment" && b.holdExpiresAt && b.holdExpiresAt <= now.toISOString() ? { ...b, status: "expired" } : b;
}

type Ctx = { repo: Repo; provider: PaymentProvider | null; now?: Date; origin: string };

export async function createBooking(ctx: Ctx, input: CreateBookingInput) {
  const { repo, provider, origin } = ctx;
  const now = ctx.now ?? new Date();
  if (!provider) throw new BookingError("payment_unavailable", "Online booking is temporarily unavailable. Please call the shop.");

  const service = (await repo.listServices()).find((s) => s.id === input.serviceId && s.active);
  if (!service) throw new BookingError("invalid_service", "That service isn't available.");

  const [locks, closures] = await Promise.all([repo.activeLocks(input.date, now.toISOString()), repo.listClosures()]);
  const slot = availableSlots({ date: input.date, durationMin: service.durationMin, locks, closures, now, staffId: input.staffId === "any" ? undefined : input.staffId })
    .find((s) => s.start === input.start);
  if (!slot) throw new BookingError("slot_unavailable", "That time was just taken. Please pick another.");
  const staff = STAFF.find((s) => s.id === (input.staffId === "any" ? slot.staffIds[0] : input.staffId))!;

  const id = randomUUID();
  const token = manageToken(id);
  const iso = now.toISOString();
  const booking: Booking = {
    id,
    serviceId: service.id, serviceName: service.name,
    staffId: staff.id, staffName: staff.name,
    date: input.date, start: input.start, end: fromMinutes(toMinutes(input.start) + service.durationMin), durationMin: service.durationMin,
    customer: input.customer,
    priceKobo: service.priceKobo,
    depositKobo: depositFor(service.priceKobo, BOOKING_RULES.depositPercent, BOOKING_RULES.depositMinKobo),
    status: "pending_payment",
    paymentRef: `${provider.name === "demo" ? "demo" : "bk"}_${id.replace(/-/g, "")}`,
    holdExpiresAt: new Date(now.getTime() + BOOKING_RULES.holdMin * 60_000).toISOString(),
    createdAt: iso, updatedAt: iso,
  };

  const blocks = blocksFor(booking.start, booking.durationMin).map((start) => ({ staffId: staff.id, date: booking.date, start }));
  const claimed = await repo.createBooking(booking, blocks, iso);
  if (!claimed.ok) throw new BookingError("slot_unavailable", "That time was just taken. Please pick another.");

  try {
    const { checkoutUrl } = await provider.initialize({
      reference: booking.paymentRef,
      email: booking.customer.email,
      amountKobo: booking.depositKobo,
      callbackUrl: `${origin}/booking/${id}?t=${token}`,
      metadata: { bookingId: id, service: service.name, shop: SHOP.name },
    });
    return { booking: toPublic(booking), token, checkoutUrl };
  } catch (error) {
    await repo.cancelBooking(id, iso); // don't hold the slot for a payment that can't start
    if (error instanceof PaymentError) throw new BookingError("payment_unavailable", "We couldn't start the payment. Please try again.");
    throw error;
  }
}

export type ConfirmOutcome =
  | { state: "confirmed" | "already_confirmed"; booking: Booking }
  | { state: "conflict"; booking: Booking }
  | { state: "unpaid" | "mismatch" | "not_found" | "invalid_state"; booking?: Booking };

/**
 * Turns a verified payment into a confirmed booking. Called from the return page and the webhook,
 * in any order and any number of times, with the same result.
 */
export async function confirmByReference(ctx: Pick<Ctx, "repo" | "provider" | "now">, reference: string, preVerified?: Verification): Promise<ConfirmOutcome> {
  const now = (ctx.now ?? new Date()).toISOString();
  const booking = await ctx.repo.findBookingByPaymentRef(reference);
  if (!booking) return { state: "not_found" };
  if (booking.status === "confirmed") return { state: "already_confirmed", booking };

  let verification = preVerified;
  if (!verification) {
    if (!ctx.provider) return { state: "unpaid", booking };
    try { verification = await ctx.provider.verify(reference); } catch { return { state: "unpaid", booking }; }
  }
  if (verification.status !== "success") return { state: "unpaid", booking };
  if (verification.amountKobo !== booking.depositKobo || verification.currency !== SHOP.currency) {
    console.error(`[booking] payment mismatch for ${booking.id}: got ${verification.amountKobo} ${verification.currency}, expected ${booking.depositKobo}`);
    return { state: "mismatch", booking };
  }

  const result = await ctx.repo.confirmPayment(booking.id, now, now);
  if (result.result === "not_found") return { state: "not_found" };
  return result.result === "confirmed" || result.result === "already_confirmed"
    ? { state: result.result, booking: result.booking }
    : { state: result.result, booking: result.booking };
}

export async function cancelByCustomer(ctx: Pick<Ctx, "repo" | "now">, id: string, token: string | null) {
  const now = ctx.now ?? new Date();
  const booking = await ctx.repo.getBooking(id);
  if (!booking || !tokenMatches(id, token)) throw new BookingError("not_found", "We couldn't find that booking.");
  const current = withEffectiveStatus(booking, now);
  if (current.status === "cancelled") return toPublic(booking);

  if (current.status === "pending_payment" || current.status === "expired") {
    return toPublic((await ctx.repo.cancelBooking(id, now.toISOString()))!);
  }
  if (current.status !== "confirmed") throw new BookingError("bad_state", "This booking can't be cancelled.");

  if (minutesUntil(booking.date, booking.start, now) < BOOKING_RULES.freeCancelHours * 60) {
    throw new BookingError("late_cancel", `Bookings can be cancelled online up to ${BOOKING_RULES.freeCancelHours} hours before. Please call ${SHOP.phone}.`);
  }
  return toPublic((await ctx.repo.cancelBooking(id, now.toISOString(), "due"))!);
}
