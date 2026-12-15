import { hardNavigate } from "@/lib/navigate";
import type { Booking } from "@/lib/db/types";

export type AdminBooking = Booking;

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, { ...init, headers: { "Content-Type": "application/json", ...init?.headers } });
  const data = (await res.json().catch(() => ({}))) as T & { message?: string; errors?: Record<string, string> };
  if (res.status === 401) { hardNavigate("/admin/login"); throw new Error("Signed out"); }
  if (!res.ok) throw Object.assign(new Error(data.message ?? "Something went wrong."), { errors: data.errors });
  return data;
}

const tone: Record<string, string> = {
  confirmed: "border-ok/50 text-ok", completed: "border-ok/30 text-muted", pending_payment: "border-brass/50 text-brass-soft",
  expired: "border-cream/20 text-muted", cancelled: "border-cream/20 text-muted", no_show: "border-danger/40 text-danger", payment_conflict: "border-danger/50 text-danger",
};
const label: Record<string, string> = { confirmed: "Confirmed", completed: "Completed", pending_payment: "Awaiting payment", expired: "Expired", cancelled: "Cancelled", no_show: "No-show", payment_conflict: "Needs refund" };

export const StatusBadge = ({ status }: { status: string }) => <span className={`badge ${tone[status] ?? ""}`}>{label[status] ?? status}</span>;
