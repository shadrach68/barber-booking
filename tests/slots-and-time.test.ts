import { describe, expect, it } from "vitest";
import { depositFor, formatNaira } from "../src/lib/money";
import { availableSlots, blocksFor, dayStatus, lockId } from "../src/lib/slots";
import { addDays, formatTime12, minutesUntil, shopNow, weekdayOf } from "../src/lib/time";
import { normalizePhone } from "../src/lib/validation";
import { NOW, SAT, SUN, WED } from "./helpers";

describe("time (Africa/Lagos)", () => {
  it("converts to shop time", () => {
    expect(shopNow(new Date("2026-12-14T22:30:00Z"))).toEqual({ date: "2026-12-14", minutes: 23 * 60 + 30 });
    expect(shopNow(new Date("2026-12-14T23:30:00Z"))).toEqual({ date: "2026-12-15", minutes: 30 }); // crosses midnight in Lagos
  });
  it("does date maths", () => {
    expect(weekdayOf("2026-12-14")).toBe(1);
    expect(addDays("2026-12-30", 3)).toBe("2027-01-02");
    expect(minutesUntil("2026-12-14", "10:00", NOW)).toBe(60);
    expect(minutesUntil("2026-12-15", "09:00", NOW)).toBe(1440);
  });
  it("formats", () => expect([formatTime12("00:30"), formatTime12("12:00"), formatTime12("17:05")]).toEqual(["12:30 am", "12:00 pm", "5:05 pm"]));
});

describe("money", () => {
  it("formats naira from kobo", () => expect([formatNaira(500_000), formatNaira(350_050)]).toEqual(["₦5,000", "₦3,500.50"]));
  it("rounds the deposit up to a whole naira, with a floor and a cap", () => {
    expect(depositFor(500_000, 30, 100_000)).toBe(150_000);
    expect(depositFor(333_300, 30, 100_000)).toBe(100_000);
    expect(depositFor(350_000, 30, 100_000)).toBe(105_000);
    expect(depositFor(80_000, 30, 100_000)).toBe(80_000); // never more than the price
  });
});

describe("phone numbers", () => {
  it.each([["0803 123 4567", "+2348031234567"], ["+234 803 123 4567", "+2348031234567"], ["8031234567", "+2348031234567"], ["234-703-123-4567", "+2347031234567"]])("%s", (input, out) => expect(normalizePhone(input)).toBe(out));
  it.each(["12345", "0603 123 4567", "+1 202 555 0101", ""])("rejects %s", (input) => expect(normalizePhone(input)).toBeNull());
});

describe("blocks", () => {
  it("covers every 30-minute block of the service", () => {
    expect(blocksFor("10:00", 30)).toEqual(["10:00"]);
    expect(blocksFor("10:30", 90)).toEqual(["10:30", "11:00", "11:30"]);
    expect(lockId("tunde", WED, "09:30")).toBe(`tunde_${WED}_0930`);
  });
});

describe("day status", () => {
  it("knows which days can be booked", () => {
    expect(dayStatus("2026-12-13", [], NOW)).toEqual({ open: false, reason: "past" });
    expect(dayStatus(SUN, [], NOW)).toEqual({ open: false, reason: "closed" });
    expect(dayStatus(WED, [WED], NOW)).toEqual({ open: false, reason: "holiday" });
    expect(dayStatus("2027-02-01", [], NOW)).toEqual({ open: false, reason: "too_far" });
    expect(dayStatus(WED, [], NOW)).toEqual({ open: true });
    expect(dayStatus("2026-12-14", [], NOW)).toEqual({ open: true }); // today is fine
  });
});

describe("available slots", () => {
  it("offers the whole day when empty and respects closing time", () => {
    const slots = availableSlots({ date: WED, durationMin: 30, locks: [], now: NOW });
    expect(slots[0]).toEqual({ start: "09:00", staffIds: ["tunde", "ife", "kemi"] });
    expect(slots.at(-1)!.start).toBe("18:30");
    expect(availableSlots({ date: WED, durationMin: 60, locks: [], now: NOW }).at(-1)!.start).toBe("18:00");
    expect(availableSlots({ date: SAT, durationMin: 30, locks: [], now: NOW })[0].start).toBe("10:00");
    expect(availableSlots({ date: SAT, durationMin: 30, locks: [], now: NOW }).at(-1)!.start).toBe("17:30");
  });
  it("is empty on closed, past and holiday days", () => {
    expect(availableSlots({ date: SUN, durationMin: 30, locks: [], now: NOW })).toEqual([]);
    expect(availableSlots({ date: "2026-12-10", durationMin: 30, locks: [], now: NOW })).toEqual([]);
    expect(availableSlots({ date: WED, durationMin: 30, locks: [], closures: [WED], now: NOW })).toEqual([]);
  });
  it("needs an hour's notice today", () => {
    const starts = availableSlots({ date: "2026-12-14", durationMin: 30, locks: [], now: NOW }).map((s) => s.start);
    expect(starts[0]).toBe("10:00"); // it is 09:00 now
    const later = availableSlots({ date: "2026-12-14", durationMin: 30, locks: [], now: new Date("2026-12-14T17:30:00Z") }).map((s) => s.start);
    expect(later).toEqual([]); // 18:30 Lagos: nothing starts before close with notice
  });
  it("removes a barber who is busy and needs consecutive free blocks", () => {
    const locks = [{ staffId: "tunde", date: WED, start: "10:00" }];
    const slots = availableSlots({ date: WED, durationMin: 30, locks, now: NOW });
    expect(slots.find((s) => s.start === "10:00")!.staffIds).toEqual(["ife", "kemi"]);
    // A 60-minute cut at 09:30 would run into Tunde's 10:00 block.
    expect(availableSlots({ date: WED, durationMin: 60, locks, now: NOW }).find((s) => s.start === "09:30")!.staffIds).toEqual(["ife", "kemi"]);
  });
  it("drops a time entirely when every barber is busy, and filters by barber", () => {
    const all = ["tunde", "ife", "kemi"].map((staffId) => ({ staffId, date: WED, start: "11:00" }));
    expect(availableSlots({ date: WED, durationMin: 30, locks: all, now: NOW }).some((s) => s.start === "11:00")).toBe(false);
    const onlyIfe = availableSlots({ date: WED, durationMin: 30, locks: [{ staffId: "ife", date: WED, start: "09:00" }], staffId: "ife", now: NOW });
    expect(onlyIfe.some((s) => s.start === "09:00")).toBe(false);
    expect(onlyIfe[0].staffIds).toEqual(["ife"]);
  });
});
