"use client";

import { X } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { formatDateLong, shopNow } from "@/lib/time";
import { api } from "./shared";

export function ClosuresTab() {
  const [closures, setClosures] = useState<string[] | null>(null);
  const [date, setDate] = useState("");
  const [error, setError] = useState("");

  useEffect(() => { api<{ closures: string[] }>("/api/admin/closures").then((d) => setClosures(d.closures), (e) => { setError(e.message); setClosures([]); }); }, []);

  async function add(event: FormEvent) {
    event.preventDefault();
    if (!date) { setError("Pick a date to close."); return; }
    setError("");
    try { setClosures((await api<{ closures: string[] }>("/api/admin/closures", { method: "POST", body: JSON.stringify({ date }) })).closures); setDate(""); } catch (e) { setError((e as Error).message); }
  }
  async function remove(d: string) {
    try { setClosures((await api<{ closures: string[] }>(`/api/admin/closures?date=${d}`, { method: "DELETE" })).closures); } catch (e) { setError((e as Error).message); }
  }

  const upcoming = (closures ?? []).filter((d) => d >= shopNow().date);
  return (
    <div>
      <p className="mb-6 text-muted">Close the shop for a holiday or an event. Customers won&apos;t see any times on these days. Existing bookings aren&apos;t changed, so cancel those yourself.</p>
      <form onSubmit={add} noValidate className="mb-8 flex flex-wrap items-end gap-3">
        <div><label htmlFor="closure-date" className="label">Date</label><input id="closure-date" type="date" className="field" min={shopNow().date} value={date} onChange={(e) => setDate(e.target.value)} /></div>
        <button className="btn btn-primary">Close this day</button>
      </form>
      {error && <p role="alert" className="mb-4 text-sm text-danger">{error}</p>}
      {closures === null ? <div className="panel h-24 animate-pulse" aria-busy="true" /> : upcoming.length === 0 ? <p className="panel p-6 text-center text-muted">No upcoming closed days.</p> : (
        <ul className="divide-y divide-cream/10 rounded-2xl border border-cream/10">
          {upcoming.map((d) => (
            <li key={d} className="flex items-center justify-between p-4"><span>{formatDateLong(d)}</span>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => remove(d)} aria-label={`Reopen ${formatDateLong(d)}`}><X className="size-4" /> Reopen</button></li>
          ))}
        </ul>
      )}
    </div>
  );
}
