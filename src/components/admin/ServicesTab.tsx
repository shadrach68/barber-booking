"use client";

import { Pencil, Plus, Trash2 } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import type { Service } from "@/lib/db/types";
import { formatNaira } from "@/lib/money";
import { api } from "./shared";

type Draft = { id: string; name: string; description: string; price: string; durationMin: number; active: boolean; isNew: boolean };
const blank: Draft = { id: "", name: "", description: "", price: "", durationMin: 30, active: true, isNew: true };
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40);

export function ServicesTab() {
  const [services, setServices] = useState<Service[] | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const load = async () => { try { setServices((await api<{ services: Service[] }>("/api/admin/services")).services); } catch (e) { setError((e as Error).message); setServices([]); } };
  useEffect(() => {
    api<{ services: Service[] }>("/api/admin/services").then((d) => setServices(d.services), (e: Error) => { setError(e.message); setServices([]); });
  }, []);

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!draft || saving) return;
    setErrors({}); setError("");
    const price = Number(draft.price);
    if (!draft.price || !Number.isFinite(price) || price < 1000) { setErrors({ priceKobo: "Enter a price of at least ₦1,000." }); return; }
    setSaving(true);
    try {
      await api("/api/admin/services", { method: "PUT", body: JSON.stringify({ id: draft.isNew ? slug(draft.name) : draft.id, name: draft.name, description: draft.description, priceKobo: Math.round(price * 100), durationMin: draft.durationMin, active: draft.active }) });
      setDraft(null);
      await load();
    } catch (e) { setErrors((e as { errors?: Record<string, string> }).errors ?? {}); setError((e as Error).message); }
    setSaving(false);
  }

  async function remove(s: Service) {
    if (!confirm(`Delete "${s.name}"? Existing bookings keep their details. To just hide it, edit it and untick "Show to customers".`)) return;
    try { await api(`/api/admin/services?id=${s.id}`, { method: "DELETE" }); await load(); } catch (e) { setError((e as Error).message); }
  }

  const field = (key: string, label: string, input: React.ReactNode) => (
    <div><label htmlFor={`svc-${key}`} className="label">{label}</label>{input}{errors[key] && <p className="error">{errors[key]}</p>}</div>
  );

  return (
    <div>
      <div className="mb-6 flex items-center justify-between">
        <p className="text-muted">What customers can book, and what it costs.</p>
        {!draft && <button type="button" className="btn btn-primary btn-sm" onClick={() => setDraft(blank)}><Plus className="size-4" /> Add service</button>}
      </div>
      {error && !draft && <p role="alert" className="mb-4 text-sm text-danger">{error}</p>}

      {draft && (
        <form onSubmit={save} noValidate className="panel mb-8 space-y-5 p-6" aria-label={draft.isNew ? "New service" : "Edit service"}>
          <div className="grid gap-5 sm:grid-cols-2">
            {field("name", "Name", <input id="svc-name" className="field" value={draft.name} maxLength={60} onChange={(e) => setDraft({ ...draft, name: e.target.value })} required />)}
            {field("priceKobo", "Price (₦)", <input id="svc-priceKobo" className="field" inputMode="numeric" value={draft.price} onChange={(e) => setDraft({ ...draft, price: e.target.value.replace(/[^\d.]/g, "") })} />)}
          </div>
          {field("description", "Description", <input id="svc-description" className="field" value={draft.description} maxLength={200} onChange={(e) => setDraft({ ...draft, description: e.target.value })} />)}
          <div className="grid items-end gap-5 sm:grid-cols-2">
            {field("durationMin", "Duration", <select id="svc-durationMin" className="field" value={draft.durationMin} onChange={(e) => setDraft({ ...draft, durationMin: Number(e.target.value) })}>{[30, 60, 90, 120, 150, 180].map((m) => <option key={m} value={m}>{m} minutes</option>)}</select>)}
            <label className="flex min-h-12 items-center gap-3"><input type="checkbox" className="size-5 accent-brass" checked={draft.active} onChange={(e) => setDraft({ ...draft, active: e.target.checked })} /> Show to customers</label>
          </div>
          {errors.id && <p className="error">{errors.id}</p>}
          {error && <p role="alert" className="text-sm text-danger">{error}</p>}
          <div className="flex gap-3"><button className="btn btn-primary btn-sm" disabled={saving}>{saving ? "Saving…" : "Save service"}</button><button type="button" className="btn btn-ghost btn-sm" onClick={() => { setDraft(null); setErrors({}); setError(""); }}>Cancel</button></div>
        </form>
      )}

      {services === null ? <div className="panel h-40 animate-pulse" aria-busy="true" /> : (
        <ul className="divide-y divide-cream/10 rounded-2xl border border-cream/10">
          {services.map((s) => (
            <li key={s.id} className="flex flex-wrap items-center justify-between gap-4 p-5" data-service={s.id}>
              <div><p className="font-semibold">{s.name} {!s.active && <span className="badge ml-2 border-cream/20 text-muted">Hidden</span>}</p><p className="text-sm text-muted">{s.durationMin} min · {formatNaira(s.priceKobo)}</p></div>
              <div className="flex gap-2">
                <button type="button" className="btn btn-ghost btn-sm" aria-label={`Edit ${s.name}`} onClick={() => { setErrors({}); setError(""); setDraft({ id: s.id, name: s.name, description: s.description, price: String(s.priceKobo / 100), durationMin: s.durationMin, active: s.active, isNew: false }); }}><Pencil className="size-4" /> Edit</button>
                <button type="button" className="btn btn-danger btn-sm" aria-label={`Delete ${s.name}`} onClick={() => remove(s)}><Trash2 className="size-4" /></button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
