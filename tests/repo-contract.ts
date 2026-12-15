import { beforeEach, describe, expect, it } from "vitest";
import type { Repo } from "../src/lib/db/types";
import { blocksFor } from "../src/lib/slots";
import { iso, makeBooking, minutesAfter, NOW, SAT, WED } from "./helpers";
import type { Booking } from "../src/lib/db/types";

const blocksOf = (b: Booking) => blocksFor(b.start, b.durationMin).map((start) => ({ staffId: b.staffId, date: b.date, start }));
const later = (m: number) => iso(minutesAfter(NOW, m));

/** The behaviour every storage backend must have. Run against both the in-memory and Firestore versions. */
export function repoContract(name: string, make: () => Promise<Repo>) {
  describe(`Repo contract: ${name}`, () => {
    let repo: Repo;
    beforeEach(async () => { repo = await make(); });

    it("creates a booking and claims its blocks", async () => {
      const b = makeBooking({ start: "10:00", durationMin: 60, end: "11:00" });
      expect(await repo.createBooking(b, blocksOf(b), iso(NOW))).toEqual({ ok: true });
      expect((await repo.getBooking(b.id))?.customer.name).toBe("Ada");
      const locks = await repo.activeLocks(WED, iso(NOW));
      expect(locks.map((l) => l.start).sort()).toEqual(["10:00", "10:30"]);
    });

    it("refuses an overlapping booking for the same barber, but not another barber", async () => {
      const a = makeBooking({ start: "10:00", durationMin: 60, end: "11:00" });
      await repo.createBooking(a, blocksOf(a), iso(NOW));
      const clash = makeBooking({ start: "10:30" });
      expect(await repo.createBooking(clash, blocksOf(clash), iso(NOW))).toEqual({ ok: false, reason: "slot_taken" });
      expect(await repo.getBooking(clash.id)).toBeNull();
      const other = makeBooking({ start: "10:30", staffId: "ife", staffName: "Ife" });
      expect(await repo.createBooking(other, blocksOf(other), iso(NOW))).toEqual({ ok: true });
    });

    it("lets exactly one of many simultaneous requests win a slot", async () => {
      const attempts = Array.from({ length: 12 }, () => makeBooking({ start: "14:00" }));
      const results = await Promise.all(attempts.map((b) => repo.createBooking(b, blocksOf(b), iso(NOW))));
      expect(results.filter((r) => r.ok)).toHaveLength(1);
      expect(await repo.activeLocks(WED, iso(NOW))).toHaveLength(1);
    });

    it("frees a slot when an unpaid hold expires", async () => {
      const a = makeBooking({ start: "10:00" });
      await repo.createBooking(a, blocksOf(a), iso(NOW));
      expect(await repo.activeLocks(WED, later(14))).toHaveLength(1);
      expect(await repo.activeLocks(WED, later(16))).toHaveLength(0);
      const b = makeBooking({ start: "10:00" });
      expect(await repo.createBooking(b, blocksOf(b), later(16))).toEqual({ ok: true });
    });

    it("confirms a payment once, and again harmlessly", async () => {
      const b = makeBooking();
      await repo.createBooking(b, blocksOf(b), iso(NOW));
      const first = await repo.confirmPayment(b.id, later(5), later(5));
      expect(first.result).toBe("confirmed");
      const confirmed = await repo.getBooking(b.id);
      expect(confirmed?.status).toBe("confirmed");
      expect(confirmed?.holdExpiresAt).toBeUndefined();
      expect((await repo.confirmPayment(b.id, later(6), later(6))).result).toBe("already_confirmed");
      // Confirmed slots never expire.
      expect(await repo.activeLocks(WED, later(60 * 24 * 5))).toHaveLength(1);
    });

    it("confirms a late payment if the slot is still free", async () => {
      const b = makeBooking();
      await repo.createBooking(b, blocksOf(b), iso(NOW));
      expect((await repo.confirmPayment(b.id, later(40), later(40))).result).toBe("confirmed");
      expect(await repo.activeLocks(WED, later(41))).toHaveLength(1);
    });

    it("flags a late payment for refund if someone else took the slot meanwhile", async () => {
      const a = makeBooking({ start: "10:00" });
      await repo.createBooking(a, blocksOf(a), iso(NOW));
      const b = makeBooking({ start: "10:00", holdExpiresAt: later(35) }); // B's own 15-minute hold, taken at +20
      expect(await repo.createBooking(b, blocksOf(b), later(20))).toEqual({ ok: true });
      const late = await repo.confirmPayment(a.id, later(25), later(25));
      expect(late.result).toBe("conflict");
      const stored = await repo.getBooking(a.id);
      expect(stored).toMatchObject({ status: "payment_conflict", refund: "due" });
      expect((await repo.getBooking(b.id))?.status).toBe("pending_payment");
      expect(await repo.activeLocks(WED, later(26))).toHaveLength(1); // still B's
    });

    it("won't confirm a cancelled booking, or an unknown one", async () => {
      const b = makeBooking();
      await repo.createBooking(b, blocksOf(b), iso(NOW));
      await repo.cancelBooking(b.id, iso(NOW));
      expect((await repo.confirmPayment(b.id, later(1), later(1))).result).toBe("invalid_state");
      expect((await repo.confirmPayment("nope", later(1), later(1))).result).toBe("not_found");
    });

    it("cancels, frees the slot and records a refund when asked", async () => {
      const b = makeBooking({ start: "12:00" });
      await repo.createBooking(b, blocksOf(b), iso(NOW));
      await repo.confirmPayment(b.id, iso(NOW), iso(NOW));
      const cancelled = await repo.cancelBooking(b.id, later(1), "due");
      expect(cancelled).toMatchObject({ status: "cancelled", refund: "due" });
      expect(await repo.activeLocks(WED, later(2))).toHaveLength(0);
      const again = makeBooking({ start: "12:00" });
      expect(await repo.createBooking(again, blocksOf(again), later(2))).toEqual({ ok: true });
      expect((await repo.markRefunded(b.id, later(3)))?.refund).toBe("done");
      expect(await repo.cancelBooking("nope", iso(NOW))).toBeNull();
    });

    it("only marks a refund done when one was due", async () => {
      const b = makeBooking();
      await repo.createBooking(b, blocksOf(b), iso(NOW));
      expect((await repo.markRefunded(b.id, later(1)))?.refund).toBeUndefined();
    });

    it("finds by payment reference, lists a date range in time order, and sets status", async () => {
      const late = makeBooking({ date: SAT, start: "15:00", staffId: "ife" });
      const early = makeBooking({ date: WED, start: "09:00" });
      const out = makeBooking({ date: "2026-12-30", start: "09:00" });
      for (const b of [late, early, out]) await repo.createBooking(b, blocksOf(b), iso(NOW));
      expect((await repo.findBookingByPaymentRef(early.paymentRef))?.id).toBe(early.id);
      expect(await repo.findBookingByPaymentRef("missing")).toBeNull();
      expect((await repo.listBookings(WED, SAT)).map((b) => b.id)).toEqual([early.id, late.id]);
      expect((await repo.setStatus(early.id, "completed", later(1)))?.status).toBe("completed");
    });

    it("manages services and closed days", async () => {
      const menu = await repo.listServices();
      expect(menu.length).toBeGreaterThanOrEqual(6);
      expect(menu.map((s) => s.priceKobo)).toEqual([...menu.map((s) => s.priceKobo)].sort((a, b) => a - b)); // cheapest first, even on the very first (seeding) read
      expect((await repo.listServices()).map((s) => s.id)).toEqual(menu.map((s) => s.id)); // and stable afterwards
      await repo.upsertService({ id: "test-cut", name: "Test", description: "", priceKobo: 200_000, durationMin: 30, active: true });
      expect((await repo.listServices()).some((s) => s.id === "test-cut")).toBe(true);
      await repo.deleteService("test-cut");
      expect((await repo.listServices()).some((s) => s.id === "test-cut")).toBe(false);
      await repo.addClosure("2026-12-25");
      await repo.addClosure("2026-12-25");
      expect(await repo.listClosures()).toEqual(["2026-12-25"]);
      await repo.removeClosure("2026-12-25");
      expect(await repo.listClosures()).toEqual([]);
    });
  });
}
