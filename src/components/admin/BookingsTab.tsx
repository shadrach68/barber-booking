"use client";

import { LoaderCircle, Mail, Phone } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { formatNaira } from "@/lib/money";
import { addDays, formatDateLong, formatTime12, shopNow } from "@/lib/time";
import { api, StatusBadge, type AdminBooking } from "./shared";

const RANGES = [
  { id: "today", label: "Today", from: (t: string) => t, to: (t: string) => t },
  { id: "week", label: "Next 7 days", from: (t: string) => t, to: (t: string) => addDays(t, 6) },
  { id: "month", label: "Next 30 days", from: (t: string) => t, to: (t: string) => addDays(t, 30) },
  { id: "past", label: "Past 14 days", from: (t: string) => addDays(t, -14), to: (t: string) => addDays(t, -1) },
] as const;

export function BookingsTab() {
  const [range, setRange] = useState<(typeof RANGES)[number]["id"]>("week");
  const [result, setResult] = useState<{ range: string; bookings: AdminBooking[] } | null>(null);
  const bookings = result && result.range === range ? result.bookings : null;
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState("");

  const [reload, setReload] = useState(0);
  const load = () => setReload((n) => n + 1);
  useEffect(() => {
    let alive = true;
    const today = shopNow().date;
    const r = RANGES.find((x) => x.id === range)!;
    api<{ bookings: AdminBooking[] }>(`/api/admin/bookings?from=${r.from(today)}&to=${r.to(today)}`).then(
      (data) => { if (alive) { setError(""); setResult({ range, bookings: data.bookings }); } },
      (e: Error) => { if (alive) { setError(e.message); setResult({ range, bookings: [] }); } },
    );
    return () => { alive = false; };
  }, [range, reload]);

  async function act(id: string, action: "complete" | "no_show" | "cancel" | "refunded", confirmText?: string) {
    if (confirmText && !confirm(confirmText)) return;
    setBusyId(id);
    try { await api(`/api/admin/bookings/${id}`, { method: "PATCH", body: JSON.stringify({ action }) }); load(); }
    catch (e) { setError((e as Error).message); }
    setBusyId("");
  }

  const stats = useMemo(() => {
    const list = bookings ?? [];
    return {
      active: list.filter((b) => b.status === "confirmed").length,
      deposits: list.filter((b) => b.paidAt && b.status !== "cancelled" && b.status !== "payment_conflict").reduce((s, b) => s + b.depositKobo, 0),
      refunds: list.filter((b) => b.refund === "due").length,
    };
  }, [bookings]);

  const byDate = useMemo(() => {
    const groups = new Map<string, AdminBooking[]>();
    for (const b of bookings ?? []) groups.set(b.date, [...(groups.get(b.date) ?? []), b]);
    return [...groups.entries()];
  }, [bookings]);

  return (
    <div>
      <div className="mb-8 flex flex-wrap gap-2" role="group" aria-label="Date range">
        {RANGES.map((r) => <button key={r.id} type="button" className="chip" aria-pressed={range === r.id} onClick={() => setRange(r.id)}>{r.label}</button>)}
      </div>

      <dl className="mb-10 grid gap-4 sm:grid-cols-3">
        {[["Confirmed bookings", String(stats.active)], ["Deposits collected", formatNaira(stats.deposits)], ["Refunds to send", String(stats.refunds)]].map(([k, v]) => (
          <div key={k} className="panel p-5"><dt className="text-sm text-muted">{k}</dt><dd className="display mt-1 text-3xl">{v}</dd></div>
        ))}
      </dl>

      {error && <p role="alert" className="mb-6 text-sm text-danger">{error}</p>}
      {bookings === null ? <div className="panel h-40 animate-pulse" aria-busy="true" /> : byDate.length === 0 ? (
        <p className="panel p-8 text-center text-muted">No bookings in this period.</p>
      ) : byDate.map(([date, list]) => (
        <section key={date} aria-label={formatDateLong(date)} className="mb-8">
          <h3 className="mb-3 text-sm font-semibold uppercase tracking-wider text-brass">{formatDateLong(date)}</h3>
          <ul className="space-y-3">
            {list.map((b) => (
              <li key={b.id} className="panel p-5" data-booking={b.id}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-lg font-semibold">{formatTime12(b.start)} · {b.customer.name}</p>
                    <p className="text-sm text-muted">{b.serviceName} with {b.staffName} · {b.durationMin} min</p>
                  </div>
                  <div className="flex items-center gap-2">
                    {b.refund === "due" && <span className="badge border-danger/50 text-danger">Refund due</span>}
                    {b.refund === "done" && <span className="badge border-cream/20 text-muted">Refunded</span>}
                    <StatusBadge status={b.status} />
                  </div>
                </div>
                <p className="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-sm text-muted">
                  <a href={`tel:${b.customer.phone}`} className="inline-flex items-center gap-1.5 hover:text-cream"><Phone className="size-3.5" />{b.customer.phone}</a>
                  <a href={`mailto:${b.customer.email}`} className="inline-flex items-center gap-1.5 hover:text-cream"><Mail className="size-3.5" />{b.customer.email}</a>
                  <span>Deposit {formatNaira(b.depositKobo)} · balance {formatNaira(b.priceKobo - b.depositKobo)}</span>
                </p>
                <div className="mt-4 flex flex-wrap gap-2">
                  {busyId === b.id && <LoaderCircle className="size-5 animate-spin text-brass" aria-label="Working" />}
                  {b.status === "confirmed" && <>
                    <button type="button" className="btn btn-ghost btn-sm" disabled={!!busyId} onClick={() => act(b.id, "complete")}>Mark completed</button>
                    <button type="button" className="btn btn-ghost btn-sm" disabled={!!busyId} onClick={() => act(b.id, "no_show")}>No-show</button>
                    <button type="button" className="btn btn-danger btn-sm" disabled={!!busyId} onClick={() => act(b.id, "cancel", `Cancel ${b.customer.name}'s booking? Their deposit will be marked for refund and they'll be emailed.`)}>Cancel</button>
                  </>}
                  {b.status === "pending_payment" && <button type="button" className="btn btn-danger btn-sm" disabled={!!busyId} onClick={() => act(b.id, "cancel", "Release this unpaid hold?")}>Release hold</button>}
                  {b.refund === "due" && <button type="button" className="btn btn-primary btn-sm" disabled={!!busyId} onClick={() => act(b.id, "refunded", "Mark this refund as sent? Do this after refunding in your Paystack dashboard.")}>Mark refund sent</button>}
                </div>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
