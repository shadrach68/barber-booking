import { cert, getApps, initializeApp, type App } from "firebase-admin/app";
import { getFirestore, type Firestore, type Transaction } from "firebase-admin/firestore";
import { DEFAULT_SERVICES } from "../config";
import { sortServices } from "../services";
import { blocksFor, lockId, type Lock } from "../slots";
import type { Booking, ConfirmResult, Repo, Service } from "./types";

type LockDoc = Lock & { bookingId: string; expiresAt: string | null };

export function getFirebaseApp(): App {
  const existing = getApps()[0];
  if (existing) return existing;
  const { FIREBASE_PROJECT_ID: projectId, FIREBASE_CLIENT_EMAIL: clientEmail, FIREBASE_PRIVATE_KEY } = process.env;
  // With the local emulators no credentials are needed, only a project id.
  if (process.env.FIRESTORE_EMULATOR_HOST || !clientEmail) return initializeApp({ projectId: projectId ?? "demo-barber-booking" });
  return initializeApp({ credential: cert({ projectId, clientEmail, privateKey: FIREBASE_PRIVATE_KEY?.replace(/\\n/g, "\n") }) });
}

/** Every field is optional in Firestore, so drop `undefined`s before writing. */
const clean = <T extends object>(value: T) => JSON.parse(JSON.stringify(value)) as T;

export class FirestoreRepo implements Repo {
  private db: Firestore;
  constructor(db: Firestore = getFirestore(getFirebaseApp())) {
    this.db = db;
  }

  private services = () => this.db.collection("services");
  private closures = () => this.db.collection("closures");
  private bookings = () => this.db.collection("bookings");
  private locks = () => this.db.collection("slotLocks");

  async listServices() {
    const snap = await this.services().get();
    if (snap.empty) {
      // First run: put the starter menu in so the shop owner has something to edit.
      const batch = this.db.batch();
      for (const s of DEFAULT_SERVICES) batch.set(this.services().doc(s.id), { ...s, active: true });
      await batch.commit();
      return sortServices(DEFAULT_SERVICES.map((s) => ({ ...s, active: true })));
    }
    return sortServices(snap.docs.map((d) => d.data() as Service));
  }
  async upsertService(s: Service) { await this.services().doc(s.id).set(s); }
  async deleteService(id: string) { await this.services().doc(id).delete(); }

  async listClosures() { return (await this.closures().get()).docs.map((d) => d.id).sort(); }
  async addClosure(date: string) { await this.closures().doc(date).set({ date }); }
  async removeClosure(date: string) { await this.closures().doc(date).delete(); }

  async activeLocks(date: string, nowIso: string) {
    const snap = await this.locks().where("date", "==", date).get();
    return snap.docs.map((d) => d.data() as LockDoc)
      .filter((l) => l.expiresAt === null || l.expiresAt > nowIso)
      .map(({ staffId, date, start }) => ({ staffId, date, start }));
  }

  private lockRefs(b: { staffId: string; date: string; start: string; durationMin: number }) {
    return blocksFor(b.start, b.durationMin).map((start) => ({
      start, ref: this.locks().doc(lockId(b.staffId, b.date, start)),
    }));
  }

  async createBooking(booking: Booking, blocks: Lock[], nowIso: string) {
    return this.db.runTransaction(async (tx: Transaction) => {
      const refs = blocks.map((b) => ({ b, ref: this.locks().doc(lockId(b.staffId, b.date, b.start)) }));
      const snaps = await Promise.all(refs.map(({ ref }) => tx.get(ref)));
      const taken = snaps.some((s) => {
        const l = s.data() as LockDoc | undefined;
        return s.exists && l && (l.expiresAt === null || l.expiresAt > nowIso);
      });
      if (taken) return { ok: false as const, reason: "slot_taken" as const };
      for (const { b, ref } of refs) tx.set(ref, { ...b, bookingId: booking.id, expiresAt: booking.holdExpiresAt ?? null });
      tx.set(this.bookings().doc(booking.id), clean(booking));
      return { ok: true as const };
    });
  }

  async getBooking(id: string) {
    const snap = await this.bookings().doc(id).get();
    return snap.exists ? (snap.data() as Booking) : null;
  }

  async findBookingByPaymentRef(ref: string) {
    const snap = await this.bookings().where("paymentRef", "==", ref).limit(1).get();
    return snap.empty ? null : (snap.docs[0].data() as Booking);
  }

  async listBookings(from: string, to: string) {
    const snap = await this.bookings().where("date", ">=", from).where("date", "<=", to).get();
    return snap.docs.map((d) => d.data() as Booking).sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start));
  }

  async confirmPayment(id: string, paidAtIso: string, nowIso: string): Promise<ConfirmResult> {
    return this.db.runTransaction(async (tx: Transaction) => {
      const bookingRef = this.bookings().doc(id);
      const snap = await tx.get(bookingRef);
      if (!snap.exists) return { result: "not_found" as const };
      const booking = snap.data() as Booking;
      if (booking.status === "confirmed") return { result: "already_confirmed" as const, booking };
      if (booking.status !== "pending_payment" && booking.status !== "expired") return { result: "invalid_state" as const, booking };

      const refs = this.lockRefs(booking);
      const lockSnaps = await Promise.all(refs.map(({ ref }) => tx.get(ref)));
      const clash = lockSnaps.some((s) => {
        const l = s.data() as LockDoc | undefined;
        return s.exists && l && l.bookingId !== id && (l.expiresAt === null || l.expiresAt > nowIso);
      });

      if (clash) {
        const next: Booking = { ...booking, status: "payment_conflict", paidAt: paidAtIso, refund: "due", updatedAt: nowIso };
        delete next.holdExpiresAt;
        tx.set(bookingRef, clean(next));
        return { result: "conflict" as const, booking: next };
      }
      for (const { start, ref } of refs) {
        tx.set(ref, { staffId: booking.staffId, date: booking.date, start, bookingId: id, expiresAt: null });
      }
      const next: Booking = { ...booking, status: "confirmed", paidAt: paidAtIso, updatedAt: nowIso };
      delete next.holdExpiresAt;
      tx.set(bookingRef, clean(next));
      return { result: "confirmed" as const, booking: next };
    });
  }

  async cancelBooking(id: string, nowIso: string, refund?: "due") {
    return this.db.runTransaction(async (tx: Transaction) => {
      const bookingRef = this.bookings().doc(id);
      const snap = await tx.get(bookingRef);
      if (!snap.exists) return null;
      const booking = snap.data() as Booking;
      const refs = this.lockRefs(booking);
      const lockSnaps = await Promise.all(refs.map(({ ref }) => tx.get(ref)));
      lockSnaps.forEach((s, i) => { if (s.exists && (s.data() as LockDoc).bookingId === id) tx.delete(refs[i].ref); });
      const next: Booking = { ...booking, status: "cancelled", updatedAt: nowIso, ...(refund ? { refund } : {}) };
      delete next.holdExpiresAt;
      tx.set(bookingRef, clean(next));
      return next;
    });
  }

  private async patch(id: string, fields: Partial<Booking>, nowIso: string, only?: (b: Booking) => boolean) {
    return this.db.runTransaction(async (tx: Transaction) => {
      const ref = this.bookings().doc(id);
      const snap = await tx.get(ref);
      if (!snap.exists) return null;
      const booking = snap.data() as Booking;
      if (only && !only(booking)) return booking;
      const next = { ...booking, ...fields, updatedAt: nowIso };
      tx.set(ref, clean(next));
      return next;
    });
  }
  setStatus(id: string, status: "completed" | "no_show", nowIso: string) { return this.patch(id, { status }, nowIso); }
  markRefunded(id: string, nowIso: string) { return this.patch(id, { refund: "done" }, nowIso, (b) => b.refund === "due"); }
}
