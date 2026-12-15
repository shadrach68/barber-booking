"use client";

import { AlertCircle, ArrowLeft, CalendarDays, Check, Clock, LoaderCircle, ShieldCheck, User } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import type { Service } from "@/lib/db/types";
import { depositFor, formatNaira } from "@/lib/money";
import { normalizePhone } from "@/lib/phone";
import { dayStatus, type Slot } from "@/lib/slots";
import { addDays, formatDateLong, formatTime12, fromMinutes, shopNow, toMinutes } from "@/lib/time";

type Config = {
  shop: { name: string; address: string };
  staff: { id: string; name: string; role: string }[];
  closures: string[];
  services: Service[];
  rules: { maxDaysAhead: number; depositPercent: number; depositMinKobo: number; freeCancelHours: number; holdMin: number };
  payments: "paystack" | "demo" | null;
};
type Fields = { name: string; phone: string; email: string };

const dayShort = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", timeZone: "UTC" });
const dayMonth = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

function Step({ n, title, done, children }: { n: number; title: string; done?: boolean; children: React.ReactNode }) {
  return (
    <section aria-labelledby={`step-${n}`} className="border-t border-cream/10 py-8 first:border-t-0 first:pt-0">
      <h2 id={`step-${n}`} className="mb-5 flex items-center gap-3 text-lg font-semibold">
        <span className={`grid size-8 place-items-center rounded-full text-sm ${done ? "bg-brass text-ink" : "border border-cream/25 text-muted"}`}>{done ? <Check className="size-4" /> : n}</span>
        {title}
      </h2>
      {children}
    </section>
  );
}

export function BookingFlow() {
  const search = useSearchParams();
  const [config, setConfig] = useState<Config | null>(null);
  const [loadError, setLoadError] = useState("");
  const [serviceId, setServiceId] = useState(search.get("service") ?? "");
  const [staffId, setStaffId] = useState("any");
  const [date, setDate] = useState("");
  const [pickedStart, setStart] = useState("");
  const [loaded, setLoaded] = useState<{ key: string; slots: Slot[]; error: string } | null>(null);
  const [fields, setFields] = useState<Fields>({ name: "", phone: "", email: "" });
  const [company, setCompany] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const [configTry, setConfigTry] = useState(0);
  useEffect(() => {
    let alive = true;
    fetch("/api/config")
      .then((res) => (res.ok ? (res.json() as Promise<Config>) : Promise.reject(new Error())))
      .then((data) => {
        if (!alive) return;
        setConfig(data);
        setServiceId((current) => (data.services.some((s) => s.id === current) ? current : ""));
      })
      .catch(() => alive && setLoadError("We couldn't load the booking page. Please check your connection and try again."));
    return () => { alive = false; };
  }, [configTry]);

  const service = config?.services.find((s) => s.id === serviceId);
  const today = useMemo(() => shopNow().date, []);
  const days = useMemo(
    () => (config ? Array.from({ length: config.rules.maxDaysAhead + 1 }, (_, i) => addDays(today, i)).map((d) => ({ date: d, ...dayStatus(d, config.closures) })) : []),
    [config, today],
  );

  // Fresh availability whenever the service, barber or day changes.
  // Results are stored with the request they belong to, so a stale answer is never shown for a newer choice.
  const slotsKey = service && date ? `${service.id}|${date}|${staffId}` : "";
  const [slotsTry, setSlotsTry] = useState(0); // bump to re-fetch the same day
  useEffect(() => {
    if (!slotsKey) return;
    const [sid, d, st] = slotsKey.split("|");
    const controller = new AbortController();
    fetch(`/api/availability?serviceId=${sid}&date=${d}&staffId=${st}`, { signal: controller.signal })
      .then((res) => (res.ok ? (res.json() as Promise<{ slots: Slot[] }>) : Promise.reject(new Error())))
      .then((data) => setLoaded({ key: slotsKey, slots: data.slots, error: "" }))
      .catch((e: Error) => { if (e.name !== "AbortError") setLoaded({ key: slotsKey, slots: [], error: "We couldn't load times. Please try again." }); });
    return () => controller.abort();
  }, [slotsKey, slotsTry]);
  const refreshSlots = () => setSlotsTry((n) => n + 1);
  const current = loaded && loaded.key === slotsKey ? loaded : null;
  const slots = current?.slots ?? null;
  const slotsError = current?.error ?? "";

  const start = slots?.some((s) => s.start === pickedStart) ? pickedStart : ""; // a pick only counts while it is still free
  const deposit = service && config ? depositFor(service.priceKobo, config.rules.depositPercent, config.rules.depositMinKobo) : 0;
  const chosenBarber = start && slots ? (staffId === "any" ? slots.find((s) => s.start === start)?.staffIds[0] : staffId) : undefined;
  const barberName = config?.staff.find((b) => b.id === chosenBarber)?.name;
  const ready = Boolean(service && date && start);

  const validate = () => {
    const e: Record<string, string> = {};
    if (fields.name.trim().length < 2) e["customer.name"] = "Please enter your name.";
    if (!normalizePhone(fields.phone.trim())) e["customer.phone"] = "Enter a valid Nigerian phone number, e.g. 0803 123 4567.";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(fields.email.trim())) e["customer.email"] = "Enter a valid email address.";
    return e;
  };

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (submitting || !service || !ready) return;
    const found = validate();
    setErrors(found);
    setFormError("");
    const first = Object.keys(found)[0];
    if (first) { document.getElementById(first.replace(".", "-"))?.focus(); return; }

    setSubmitting(true);
    try {
      const res = await fetch("/api/bookings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ serviceId: service.id, staffId, date, start, customer: fields, company }),
      });
      const data = (await res.json()) as { checkoutUrl?: string; message?: string; errors?: Record<string, string> };
      if (res.status === 201 && data.checkoutUrl) { window.location.assign(data.checkoutUrl); return; }
      if (data.errors) setErrors(data.errors);
      if (res.status === 409) refreshSlots();
      setFormError(data.message ?? "Something went wrong. Please try again.");
    } catch {
      setFormError("We couldn't reach the server. Check your connection and try again.");
    }
    setSubmitting(false);
  }

  if (loadError) {
    return (
      <div role="alert" className="panel p-8 text-center">
        <AlertCircle className="mx-auto size-8 text-danger" />
        <p className="mt-4">{loadError}</p>
        <button type="button" onClick={() => { setLoadError(""); setConfigTry((n) => n + 1); }} className="btn btn-primary mt-6">Try again</button>
      </div>
    );
  }
  if (!config) return <div className="panel h-96 animate-pulse" aria-busy="true" aria-label="Loading" />;

  const text = (key: keyof Fields, label: string, props: React.InputHTMLAttributes<HTMLInputElement>) => {
    const err = errors[`customer.${key}`];
    return (
      <div>
        <label htmlFor={`customer-${key}`} className="label">{label}</label>
        <input id={`customer-${key}`} name={key} className="field" value={fields[key]} aria-invalid={!!err} aria-describedby={err ? `err-${key}` : undefined}
          onChange={(e) => { setFields({ ...fields, [key]: e.target.value }); if (err) setErrors({ ...errors, [`customer.${key}`]: "" }); }} {...props} />
        {err && <p id={`err-${key}`} className="error">{err}</p>}
      </div>
    );
  };

  return (
    <form onSubmit={submit} noValidate className="grid grid-cols-[minmax(0,1fr)] items-start gap-10 lg:grid-cols-[minmax(0,1fr)_22rem]">
      <div>
        {config.payments === null && (
          <p role="alert" className="panel mb-8 flex gap-3 border-danger/40 p-4 text-sm"><AlertCircle className="size-5 shrink-0 text-danger" />Online booking is paused right now. Please call the shop to book.</p>
        )}

        <Step n={1} title="Choose a service" done={!!service}>
          <fieldset>
            <legend className="sr-only">Service</legend>
            <div className="grid gap-3 sm:grid-cols-2">
              {config.services.map((s) => (
                <label key={s.id} className={`panel cursor-pointer p-4 transition-colors has-[:checked]:border-brass has-[:checked]:bg-brass/10 has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-brass-soft ${serviceId === s.id ? "" : "hover:border-cream/30"}`}>
                  <input type="radio" name="service" value={s.id} checked={serviceId === s.id} onChange={() => setServiceId(s.id)} className="sr-only" />
                  <span className="flex items-baseline justify-between gap-3"><span className="font-semibold">{s.name}</span><span className="font-semibold text-brass-soft">{formatNaira(s.priceKobo)}</span></span>
                  <span className="mt-1 block text-sm text-muted">{s.durationMin} min · {s.description}</span>
                </label>
              ))}
            </div>
          </fieldset>
        </Step>

        <Step n={2} title="Pick a barber and time" done={ready}>
          <div className={service ? "" : "pointer-events-none opacity-40"} aria-disabled={!service}>
            <p className="label">Barber</p>
            <div className="mb-6 flex flex-wrap gap-2" role="group" aria-label="Barber">
              {[{ id: "any", name: "Any barber" }, ...config.staff].map((b) => (
                <button key={b.id} type="button" className="chip" aria-pressed={staffId === b.id} onClick={() => setStaffId(b.id)}>{b.name}</button>
              ))}
            </div>

            <p className="label">Day</p>
            <div className="-mx-1 mb-6 flex snap-x gap-2 overflow-x-auto px-1 pb-2" role="group" aria-label="Day">
              {days.map((d) => (
                <button key={d.date} type="button" disabled={!d.open} aria-pressed={date === d.date} onClick={() => setDate(d.date)}
                  aria-label={`${formatDateLong(d.date)}${d.open ? "" : " (unavailable)"}`}
                  className="chip flex min-h-16 min-w-16 shrink-0 snap-start flex-col items-center justify-center !rounded-2xl !px-3 leading-tight">
                  <span className="text-xs opacity-80">{dayShort(d.date)}</span>
                  <span className="text-base font-semibold">{dayMonth(d.date)}</span>
                </button>
              ))}
            </div>

            <p className="label">Time{date && <span> · {formatDateLong(date)}</span>}</p>
            {!date ? (
              <p className="text-sm text-muted">Choose a day to see free times.</p>
            ) : slots === null ? (
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-5" aria-busy="true">{Array.from({ length: 10 }, (_, i) => <div key={i} className="h-11 animate-pulse rounded-full bg-cream/5" />)}</div>
            ) : slotsError ? (
              <p role="alert" className="text-sm text-danger">{slotsError} <button type="button" onClick={refreshSlots} className="underline">Retry</button></p>
            ) : slots.length === 0 ? (
              <p className="text-sm text-muted">No free times that day{staffId !== "any" ? " for this barber" : ""}. Try another day or barber.</p>
            ) : (
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-5" role="group" aria-label="Available times">
                {slots.map((s) => <button key={s.start} type="button" className="chip" aria-pressed={start === s.start} onClick={() => setStart(s.start)}>{formatTime12(s.start)}</button>)}
              </div>
            )}
          </div>
        </Step>

        <Step n={3} title="Your details">
          <div className={ready ? "" : "pointer-events-none opacity-40"} aria-disabled={!ready}>
            <div className="grid gap-5 sm:grid-cols-2">
              {text("name", "Full name", { autoComplete: "name", maxLength: 80 })}
              {text("phone", "Phone number", { autoComplete: "tel", inputMode: "tel", placeholder: "0803 123 4567" })}
            </div>
            <div className="mt-5">{text("email", "Email (for your confirmation)", { type: "email", autoComplete: "email", inputMode: "email", maxLength: 254 })}</div>
            <div aria-hidden className="absolute -left-[9999px]"><label>Company<input tabIndex={-1} autoComplete="off" value={company} onChange={(e) => setCompany(e.target.value)} /></label></div>
          </div>
        </Step>
      </div>

      <aside className="panel p-6 lg:sticky lg:top-6" aria-label="Booking summary">
        <h2 className="display text-2xl">Your booking</h2>
        <dl className="mt-5 space-y-3 text-sm">
          <div className="flex gap-3"><User className="mt-0.5 size-4 shrink-0 text-brass" /><div><dt className="sr-only">Service</dt><dd>{service ? <><b>{service.name}</b> · {service.durationMin} min</> : <span className="text-muted">No service yet</span>}</dd></div></div>
          <div className="flex gap-3"><CalendarDays className="mt-0.5 size-4 shrink-0 text-brass" /><div><dt className="sr-only">Date</dt><dd>{date ? formatDateLong(date) : <span className="text-muted">No day yet</span>}</dd></div></div>
          <div className="flex gap-3"><Clock className="mt-0.5 size-4 shrink-0 text-brass" /><div><dt className="sr-only">Time</dt><dd>{start && service ? <>{formatTime12(start)} – {formatTime12(fromMinutes(toMinutes(start) + service.durationMin))}{barberName && <> with <b>{barberName}</b></>}</> : <span className="text-muted">No time yet</span>}</dd></div></div>
        </dl>
        {service && (
          <dl className="mt-6 space-y-2 border-t border-cream/10 pt-5 text-sm">
            <div className="flex justify-between"><dt className="text-muted">Price</dt><dd>{formatNaira(service.priceKobo)}</dd></div>
            <div className="flex justify-between text-base font-semibold"><dt>Deposit today</dt><dd className="text-brass-soft">{formatNaira(deposit)}</dd></div>
            <div className="flex justify-between"><dt className="text-muted">Pay at the shop</dt><dd>{formatNaira(service.priceKobo - deposit)}</dd></div>
          </dl>
        )}
        {formError && <p role="alert" className="mt-5 flex gap-2 rounded-xl border border-danger/40 p-3 text-sm text-danger"><AlertCircle className="mt-0.5 size-4 shrink-0" />{formError}</p>}
        <button type="submit" disabled={!ready || submitting || config.payments === null} className="btn btn-primary mt-6 w-full">
          {submitting ? <><LoaderCircle className="size-4 animate-spin" /> Starting payment…</> : <>Pay {service ? formatNaira(deposit) : ""} deposit</>}
        </button>
        <p className="mt-4 flex gap-2 text-xs leading-relaxed text-muted"><ShieldCheck className="size-4 shrink-0 text-brass" />
          {config.payments === "demo" ? "Demo mode: no real payment is taken." : "Secure payment by Paystack."} Your slot is held for {config.rules.holdMin} minutes. Free cancellation up to {config.rules.freeCancelHours} hours before.</p>
        <Link href="/" className="mt-5 inline-flex items-center gap-1.5 text-sm text-muted hover:text-cream"><ArrowLeft className="size-4" /> Back to the shop</Link>
      </aside>
    </form>
  );
}
