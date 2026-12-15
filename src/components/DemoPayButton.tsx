"use client";

import { hardNavigate } from "@/lib/navigate";
import { AlertCircle, LoaderCircle } from "lucide-react";
import { useState } from "react";

export function DemoPayButton({ reference, label }: { reference: string; label: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function pay() {
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/payments/demo", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ reference }) });
      const data = (await res.json()) as { bookingId?: string; token?: string; message?: string };
      if (res.ok && data.bookingId) return hardNavigate(`/booking/${data.bookingId}?t=${data.token}`);
      setError(data.message ?? "Something went wrong.");
    } catch {
      setError("We couldn't reach the server. Please try again.");
    }
    setBusy(false);
  }

  return (
    <>
      <button type="button" onClick={pay} disabled={busy} className="btn btn-primary mt-6 w-full">{busy && <LoaderCircle className="size-4 animate-spin" />} {label}</button>
      {error && <p role="alert" className="mt-4 flex gap-2 text-sm text-danger"><AlertCircle className="mt-0.5 size-4 shrink-0" />{error}</p>}
    </>
  );
}
