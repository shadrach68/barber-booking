import type { Booking } from "../src/lib/db/types";
import type { PaymentProvider, Verification } from "../src/lib/payments";

// Monday 14 Dec 2026, 09:00 in Lagos (UTC+1, no daylight saving).
export const NOW = new Date("2026-12-14T08:00:00Z");
export const iso = (d: Date) => d.toISOString();
export const minutesAfter = (d: Date, m: number) => new Date(d.getTime() + m * 60_000);

export const WED = "2026-12-16";
export const SAT = "2026-12-19";
export const SUN = "2026-12-20";

export function makeBooking(over: Partial<Booking> = {}): Booking {
  const id = over.id ?? Math.random().toString(36).slice(2);
  return {
    id, serviceId: "classic-cut", serviceName: "Classic haircut",
    staffId: "tunde", staffName: "Tunde", date: WED, start: "10:00", end: "10:30", durationMin: 30,
    customer: { name: "Ada", phone: "+2348031234567", email: "ada@example.com" },
    priceKobo: 500_000, depositKobo: 150_000, status: "pending_payment", paymentRef: `bk_${id}`,
    holdExpiresAt: iso(minutesAfter(NOW, 15)), createdAt: iso(NOW), updatedAt: iso(NOW), ...over,
  };
}

export class FakeProvider implements PaymentProvider {
  name = "paystack" as const;
  initCalls: Parameters<PaymentProvider["initialize"]>[0][] = [];
  verifyResult: Verification = { status: "success", amountKobo: 0, currency: "NGN" };
  failInit = false;
  async initialize(input: Parameters<PaymentProvider["initialize"]>[0]) {
    if (this.failInit) throw new (await import("../src/lib/payments")).PaymentError("down");
    this.initCalls.push(input);
    return { checkoutUrl: `https://checkout.test/${input.reference}` };
  }
  async verify() { return this.verifyResult; }
}
