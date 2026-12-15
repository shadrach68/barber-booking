"use client";

import { AlertCircle, LoaderCircle } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

export function CancelBooking({ id, token, freeCancelHours, refundable }: { id: string; token: string; freeCancelHours: number; refundable: boolean }) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function cancel() {
    setBusy(true);
    setError("");
    try {
      const res = await fetch(`/api/bookings/${id}/cancel`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token }) });
      if (res.ok) return router.refresh();
      setError(((await res.json()) as { message?: string }).message ?? "Something went wrong.");
    } catch {
      setError("We couldn't reach the server. Please try again.");
    }
    setBusy(false);
  }

  return (
    <div className="mt-8 border-t border-cream/10 pt-6">
      <h2 className="font-semibold">Need to cancel?</h2>
      <p className="mt-1 text-sm text-muted">
        Free up to {freeCancelHours} hours before your appointment{refundable ? ", and your deposit is refunded" : ""}. Closer than that, please call the shop.
      </p>
      {!confirming ? (
        <button type="button" className="btn btn-danger btn-sm mt-4" onClick={() => setConfirming(true)}>Cancel this booking</button>
      ) : (
        <div className="mt-4 flex flex-wrap items-center gap-3" role="group" aria-label="Confirm cancellation">
          <button type="button" className="btn btn-danger btn-sm" disabled={busy} onClick={cancel}>{busy ? <LoaderCircle className="size-4 animate-spin" /> : null} Yes, cancel it</button>
          <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => setConfirming(false)}>Keep my booking</button>
        </div>
      )}
      {error && <p role="alert" className="mt-4 flex gap-2 text-sm text-danger"><AlertCircle className="mt-0.5 size-4 shrink-0" />{error}</p>}
    </div>
  );
}
