import { blocksFor, lockId, type Lock } from "../slots";
import type { Booking, ConfirmResult, Repo, Service } from "./types";
import { DEFAULT_SERVICES } from "../config";
import { sortServices } from "../services";

type LockDoc = Lock & { bookingId: string; expiresAt: string | null };

/** In-memory Repo: used by the test-suite and for local development without Firebase. */
export class MemoryRepo implements Repo {
  private services = new Map<string, Service>(DEFAULT_SERVICES.map((s) => [s.id, { ...s, active: true }]));
  private closures = new Set<string>();
  private bookings = new Map<string, Booking>();
  private locks = new Map<string, LockDoc>();

  async listServices() { return sortServices([...this.services.values()].map((s) => ({ ...s }))); }
  async upsertService(s: Service) { this.services.set(s.id, { ...s }); }
  async deleteService(id: string) { this.services.delete(id); }

  async listClosures() { return [...this.closures].sort(); }
  async addClosure(date: string) { this.closures.add(date); }
  async removeClosure(date: string) { this.closures.delete(date); }

  private isActive(l: LockDoc, nowIso: string) { return l.expiresAt === null || l.expiresAt > nowIso; }

  async activeLocks(date: string, nowIso: string) {
    return [...this.locks.values()].filter((l) => l.date === date && this.isActive(l, nowIso)).map(({ staffId, date, start }) => ({ staffId, date, start }));
  }

  private blocksOf(b: Booking): Lock[] {
    return blocksFor(b.start, b.durationMin).map((start) => ({ staffId: b.staffId, date: b.date, start }));
  }

  async createBooking(booking: Booking, blocks: Lock[], nowIso: string) {
    for (const b of blocks) {
      const existing = this.locks.get(lockId(b.staffId, b.date, b.start));
      if (existing && this.isActive(existing, nowIso)) return { ok: false as const, reason: "slot_taken" as const };
    }
    for (const b of blocks) {
      this.locks.set(lockId(b.staffId, b.date, b.start), { ...b, bookingId: booking.id, expiresAt: booking.holdExpiresAt ?? null });
    }
    this.bookings.set(booking.id, structuredClone(booking));
    return { ok: true as const };
  }

  async getBooking(id: string) { const b = this.bookings.get(id); return b ? structuredClone(b) : null; }
  async findBookingByPaymentRef(ref: string) {
    const b = [...this.bookings.values()].find((x) => x.paymentRef === ref);
    return b ? structuredClone(b) : null;
  }
  async listBookings(from: string, to: string) {
    return [...this.bookings.values()].filter((b) => b.date >= from && b.date <= to)
      .sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start)).map((b) => structuredClone(b));
  }

  async confirmPayment(id: string, paidAtIso: string, nowIso: string): Promise<ConfirmResult> {
    const booking = this.bookings.get(id);
    if (!booking) return { result: "not_found" };
    if (booking.status === "confirmed") return { result: "already_confirmed", booking: structuredClone(booking) };
    if (booking.status !== "pending_payment" && booking.status !== "expired") return { result: "invalid_state", booking: structuredClone(booking) };

    const blocks = this.blocksOf(booking);
    const clash = blocks.some((b) => {
      const l = this.locks.get(lockId(b.staffId, b.date, b.start));
      return l && l.bookingId !== id && this.isActive(l, nowIso);
    });
    if (clash) {
      Object.assign(booking, { status: "payment_conflict", paidAt: paidAtIso, refund: "due", holdExpiresAt: undefined, updatedAt: nowIso });
      return { result: "conflict", booking: structuredClone(booking) };
    }
    for (const b of blocks) this.locks.set(lockId(b.staffId, b.date, b.start), { ...b, bookingId: id, expiresAt: null });
    Object.assign(booking, { status: "confirmed", paidAt: paidAtIso, holdExpiresAt: undefined, updatedAt: nowIso });
    return { result: "confirmed", booking: structuredClone(booking) };
  }

  async cancelBooking(id: string, nowIso: string, refund?: "due") {
    const booking = this.bookings.get(id);
    if (!booking) return null;
    for (const b of this.blocksOf(booking)) {
      const key = lockId(b.staffId, b.date, b.start);
      if (this.locks.get(key)?.bookingId === id) this.locks.delete(key);
    }
    Object.assign(booking, { status: "cancelled", holdExpiresAt: undefined, updatedAt: nowIso, ...(refund ? { refund } : {}) });
    return structuredClone(booking);
  }

  async setStatus(id: string, status: "completed" | "no_show", nowIso: string) {
    const booking = this.bookings.get(id);
    if (!booking) return null;
    Object.assign(booking, { status, updatedAt: nowIso });
    return structuredClone(booking);
  }

  async markRefunded(id: string, nowIso: string) {
    const booking = this.bookings.get(id);
    if (!booking || booking.refund !== "due") return booking ? structuredClone(booking) : null;
    Object.assign(booking, { refund: "done", updatedAt: nowIso });
    return structuredClone(booking);
  }
}
