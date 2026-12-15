import type { Lock } from "../slots";

export type Service = {
  id: string;
  name: string;
  description: string;
  priceKobo: number;
  durationMin: number;
  active: boolean;
};

export type BookingStatus = "pending_payment" | "confirmed" | "cancelled" | "completed" | "no_show" | "expired" | "payment_conflict";

export type Booking = {
  id: string;
  serviceId: string;
  serviceName: string;
  staffId: string;
  staffName: string;
  date: string;
  start: string;
  end: string;
  durationMin: number;
  customer: { name: string; phone: string; email: string };
  priceKobo: number;
  depositKobo: number;
  status: BookingStatus;
  paymentRef: string;
  paidAt?: string;
  /** A paid deposit that must be returned to the customer. */
  refund?: "due" | "done";
  /** While unpaid, the slot is held until this ISO time. */
  holdExpiresAt?: string;
  createdAt: string;
  updatedAt: string;
};

export type ConfirmResult =
  | { result: "confirmed" | "already_confirmed"; booking: Booking }
  | { result: "conflict"; booking: Booking }
  | { result: "invalid_state"; booking: Booking }
  | { result: "not_found" };

/** Storage the booking logic needs. Implemented for Firestore and, for tests and local use, in memory. */
export interface Repo {
  listServices(): Promise<Service[]>;
  upsertService(service: Service): Promise<void>;
  deleteService(id: string): Promise<void>;

  listClosures(): Promise<string[]>;
  addClosure(date: string): Promise<void>;
  removeClosure(date: string): Promise<void>;

  /** Occupied blocks on a day. Expired unpaid holds are not included. */
  activeLocks(date: string, nowIso: string): Promise<Lock[]>;

  /** Atomically claim every block and store the booking, or change nothing. */
  createBooking(booking: Booking, blocks: Lock[], nowIso: string): Promise<{ ok: true } | { ok: false; reason: "slot_taken" }>;
  getBooking(id: string): Promise<Booking | null>;
  findBookingByPaymentRef(ref: string): Promise<Booking | null>;
  listBookings(fromDate: string, toDate: string): Promise<Booking[]>;

  /** Idempotent: safe to call for the same payment any number of times. */
  confirmPayment(id: string, paidAtIso: string, nowIso: string): Promise<ConfirmResult>;
  /** Frees the blocks and marks the booking cancelled. */
  cancelBooking(id: string, nowIso: string, refund?: "due"): Promise<Booking | null>;
  setStatus(id: string, status: "completed" | "no_show", nowIso: string): Promise<Booking | null>;
  markRefunded(id: string, nowIso: string): Promise<Booking | null>;
}
