import { createHmac } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import { BookingError, cancelByCustomer, confirmByReference, createBooking, withEffectiveStatus } from "../src/lib/booking-service";
import { manageToken, tokenMatches } from "../src/lib/token";
import { MemoryRepo } from "../src/lib/db/memory";
import { DemoProvider, getPaymentProvider, validWebhookSignature } from "../src/lib/payments";
import { createBookingSchema, flattenErrors, serviceSchema } from "../src/lib/validation";
import { FakeProvider, minutesAfter, NOW, SUN, WED } from "./helpers";

const input = (over: Record<string, unknown> = {}) =>
  createBookingSchema.parse({
    serviceId: "classic-cut", staffId: "tunde", date: WED, start: "10:00",
    customer: { name: "Ada Obi", phone: "0803 123 4567", email: "ADA@Example.com" }, ...over,
  });

let repo: MemoryRepo;
let provider: FakeProvider;
const ctx = (now = NOW) => ({ repo, provider, now, origin: "https://shop.test" });
const book = (over: Record<string, unknown> = {}, now = NOW) => createBooking(ctx(now), input(over));
const failure = async (p: Promise<unknown>) => (await p.then(() => null, (e) => e)) as BookingError | null;

beforeEach(() => { repo = new MemoryRepo(); provider = new FakeProvider(); });

describe("creating a booking", () => {
  it("holds the slot and returns a checkout link plus a secret manage token", async () => {
    const { booking, token, checkoutUrl } = await book();
    expect(booking).toMatchObject({ status: "pending_payment", staffName: "Tunde", end: "10:30", priceKobo: 500_000, depositKobo: 150_000 });
    expect(booking.customer).toEqual({ name: "Ada Obi", phone: "+2348031234567", email: "ada@example.com" });
    expect(checkoutUrl).toBe(`https://checkout.test/${booking.paymentRef}`);
    expect(provider.initCalls[0]).toMatchObject({ amountKobo: 150_000, email: "ada@example.com", callbackUrl: `https://shop.test/booking/${booking.id}?t=${token}` });
    expect(token).toBe(manageToken(booking.id)); // rebuildable for emails, never stored
    expect(JSON.stringify(await repo.getBooking(booking.id))).not.toContain(token);
    expect(tokenMatches(booking.id, token)).toBe(true);
    expect(tokenMatches(booking.id, token + "x")).toBe(false);
    expect(tokenMatches("another-booking", token)).toBe(false);
    expect(tokenMatches(booking.id, null)).toBe(false);
  });

  it("never sells the same slot twice", async () => {
    await book();
    expect((await failure(book()))?.code).toBe("slot_unavailable");
    const overlapping = await failure(book({ serviceId: "skin-fade", start: "09:30" })); // 60 min into Tunde's 10:00
    expect(overlapping?.code).toBe("slot_unavailable");
  });

  it("assigns the first free barber for 'any' and runs out after three", async () => {
    const names: string[] = [];
    for (let i = 0; i < 3; i++) names.push((await book({ staffId: "any" })).booking.staffName);
    expect(names).toEqual(["Tunde", "Ife", "Kemi"]);
    expect((await failure(book({ staffId: "any" })))?.code).toBe("slot_unavailable");
  });

  it("rejects racing requests so only one gets the chair", async () => {
    const results = await Promise.allSettled(Array.from({ length: 8 }, () => book()));
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
  });

  it("rejects closed days, past times, short notice, unknown or inactive services", async () => {
    expect((await failure(book({ date: SUN })))?.code).toBe("slot_unavailable");
    expect((await failure(book({ date: "2026-12-10" })))?.code).toBe("slot_unavailable");
    expect((await failure(book({ date: "2026-12-14", start: "09:30" })))?.code).toBe("slot_unavailable");
    expect((await failure(book({ start: "09:15" })))?.code).toBe("slot_unavailable"); // not on the 30-minute grid
    expect((await failure(book({ serviceId: "nope" })))?.code).toBe("invalid_service");
    await repo.upsertService({ ...(await repo.listServices()).find((s) => s.id === "kids-cut")!, active: false });
    expect((await failure(book({ serviceId: "kids-cut" })))?.code).toBe("invalid_service");
    await repo.addClosure(WED);
    expect((await failure(book()))?.code).toBe("slot_unavailable");
  });

  it("is unavailable, not broken, with no payment provider", async () => {
    expect((await failure(createBooking({ ...ctx(), provider: null }, input())))?.code).toBe("payment_unavailable");
  });

  it("releases the slot if the payment can't be started", async () => {
    provider.failInit = true;
    expect((await failure(book()))?.code).toBe("payment_unavailable");
    provider.failInit = false;
    expect((await book()).booking.status).toBe("pending_payment");
  });

  it("frees an unpaid slot after the hold runs out", async () => {
    const first = await book();
    expect(withEffectiveStatus((await repo.getBooking(first.booking.id))!, minutesAfter(NOW, 16)).status).toBe("expired");
    expect((await book({}, minutesAfter(NOW, 16))).booking.id).not.toBe(first.booking.id);
  });
});

describe("confirming a payment", () => {
  it("confirms a verified payment of the right amount, repeatedly and in any order", async () => {
    const { booking } = await book();
    provider.verifyResult = { status: "success", amountKobo: 150_000, currency: "NGN" };
    const a = await confirmByReference(ctx(), booking.paymentRef);
    const b = await confirmByReference(ctx(), booking.paymentRef);
    expect([a.state, b.state]).toEqual(["confirmed", "already_confirmed"]);
    expect((await repo.getBooking(booking.id))?.status).toBe("confirmed");
  });

  it("does not confirm unpaid, failed, wrong-amount or wrong-currency payments", async () => {
    const { booking } = await book();
    for (const verify of [
      { status: "pending", amountKobo: 150_000, currency: "NGN" },
      { status: "failed", amountKobo: 150_000, currency: "NGN" },
      { status: "success", amountKobo: 100, currency: "NGN" },
      { status: "success", amountKobo: 150_000, currency: "USD" },
    ] as const) {
      provider.verifyResult = verify;
      expect((await confirmByReference(ctx(), booking.paymentRef)).state).toMatch(/unpaid|mismatch/);
    }
    expect((await repo.getBooking(booking.id))?.status).toBe("pending_payment");
  });

  it("ignores unknown references and a provider that is down", async () => {
    expect((await confirmByReference(ctx(), "bk_unknown")).state).toBe("not_found");
    const { booking } = await book();
    provider.verify = async () => { throw new Error("down"); };
    expect((await confirmByReference(ctx(), booking.paymentRef)).state).toBe("unpaid");
  });

  it("refunds a customer whose payment arrives after someone else took the slot", async () => {
    const mine = await book();
    const rival = await book({ customer: { name: "Bola", phone: "0803 999 8888", email: "b@example.com" } }, minutesAfter(NOW, 20));
    provider.verifyResult = { status: "success", amountKobo: 150_000, currency: "NGN" };
    const outcome = await confirmByReference({ ...ctx(minutesAfter(NOW, 25)) }, mine.booking.paymentRef);
    expect(outcome.state).toBe("conflict");
    expect(await repo.getBooking(mine.booking.id)).toMatchObject({ status: "payment_conflict", refund: "due" });
    expect((await repo.getBooking(rival.booking.id))?.status).toBe("pending_payment");
  });

  it("the demo provider never confirms on its own: only an explicit pre-verified payment does", async () => {
    const demo = new DemoProvider();
    const { booking, checkoutUrl } = await createBooking({ repo, provider: demo, now: NOW, origin: "https://shop.test" }, input());
    expect(booking.paymentRef.startsWith("demo_")).toBe(true);
    expect(checkoutUrl).toBe(`https://shop.test/pay/demo?ref=${booking.paymentRef}`);
    expect((await confirmByReference({ repo, provider: demo, now: NOW }, booking.paymentRef)).state).toBe("unpaid");
    const paid = await confirmByReference({ repo, provider: demo, now: NOW }, booking.paymentRef, { status: "success", amountKobo: booking.depositKobo, currency: "NGN" });
    expect(paid.state).toBe("confirmed");
  });
});

describe("cancelling", () => {
  const paid = async (over: Record<string, unknown> = {}, now = NOW) => {
    const made = await book(over, now);
    provider.verifyResult = { status: "success", amountKobo: made.booking.depositKobo, currency: "NGN" };
    await confirmByReference(ctx(now), made.booking.paymentRef);
    return made;
  };

  it("needs the right secret", async () => {
    const { booking } = await paid();
    expect((await failure(cancelByCustomer(ctx(), booking.id, "wrong")))?.code).toBe("not_found");
    expect((await failure(cancelByCustomer(ctx(), booking.id, null)))?.code).toBe("not_found");
    expect((await failure(cancelByCustomer(ctx(), "nope", "x")))?.code).toBe("not_found");
    expect((await repo.getBooking(booking.id))?.status).toBe("confirmed");
  });

  it("cancels with a refund due when there are 24+ hours to go, and frees the slot", async () => {
    const { booking, token } = await paid();
    const out = await cancelByCustomer(ctx(), booking.id, token);
    expect(out).toMatchObject({ status: "cancelled", refund: "due" });
    expect((await book()).booking.status).toBe("pending_payment");
    expect((await cancelByCustomer(ctx(), booking.id, token)).status).toBe("cancelled"); // idempotent
  });

  it("refuses an online cancel inside 24 hours", async () => {
    const { booking, token } = await paid({ date: "2026-12-15", start: "09:00" }); // Tuesday 09:00
    // Exactly 24 hours ahead is still fine; half an hour later it is inside the window.
    expect((await failure(cancelByCustomer(ctx(minutesAfter(NOW, 30)), booking.id, token)))?.code).toBe("late_cancel");
    expect((await repo.getBooking(booking.id))?.status).toBe("confirmed");
  });

  it("lets an unpaid booking go at any time, with nothing to refund", async () => {
    const { booking, token } = await book({ date: "2026-12-15", start: "09:00" });
    const out = await cancelByCustomer(ctx(), booking.id, token);
    expect(out.status).toBe("cancelled");
    expect(out.refund).toBeUndefined();
  });
});

describe("webhook signature", () => {
  const body = JSON.stringify({ event: "charge.success", data: { reference: "bk_1" } });
  const sign = (b: string, secret: string) => createHmac("sha512", secret).update(b).digest("hex");
  it("accepts only a correct HMAC-SHA512 of the exact body", () => {
    expect(validWebhookSignature(body, sign(body, "sk_test"), "sk_test")).toBe(true);
    expect(validWebhookSignature(body, sign(body, "other"), "sk_test")).toBe(false);
    expect(validWebhookSignature(body + " ", sign(body, "sk_test"), "sk_test")).toBe(false);
    expect(validWebhookSignature(body, null, "sk_test")).toBe(false);
    expect(validWebhookSignature(body, "short", "sk_test")).toBe(false);
  });
});

describe("payment provider choice", () => {
  it("uses Paystack with a key, demo only when explicitly enabled, otherwise nothing", () => {
    expect(getPaymentProvider({ PAYSTACK_SECRET_KEY: "sk_test_x" } as never)?.name).toBe("paystack");
    expect(getPaymentProvider({ DEMO_PAYMENTS: "1" } as never)?.name).toBe("demo");
    expect(getPaymentProvider({ PAYSTACK_SECRET_KEY: "sk_test_x", DEMO_PAYMENTS: "1" } as never)?.name).toBe("paystack");
    expect(getPaymentProvider({} as never)).toBeNull();
  });
});

describe("input validation", () => {
  it("reports friendly, per-field errors", () => {
    const bad = createBookingSchema.safeParse({ serviceId: "x", staffId: "any", date: "2026-13-45", start: "25:00", customer: { name: "A", phone: "123", email: "nope" } });
    expect(bad.success).toBe(false);
    if (!bad.success) expect(Object.keys(flattenErrors(bad.error)).sort()).toEqual(["customer.email", "customer.name", "customer.phone", "date", "start"]);
  });
  it("rejects the honeypot and bad service edits", () => {
    expect(createBookingSchema.safeParse({ serviceId: "x", staffId: "any", date: WED, start: "10:00", company: "spam", customer: { name: "Ada", phone: "08031234567", email: "a@b.co" } }).success).toBe(false);
    const ok = { id: "x-cut", name: "Xx", description: "", priceKobo: 500_000, durationMin: 30, active: true };
    expect(serviceSchema.safeParse(ok).success).toBe(true);
    for (const bad of [{ durationMin: 45 }, { durationMin: 0 }, { priceKobo: 5 }, { priceKobo: 12.5 }, { id: "Bad Id" }]) expect(serviceSchema.safeParse({ ...ok, ...bad }).success).toBe(false);
  });
});
