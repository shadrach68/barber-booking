import { ArrowRight, CalendarCheck, Clock, CreditCard, MapPin, Phone, Scissors } from "lucide-react";
import Link from "next/link";
import { SiteHeader } from "@/components/SiteHeader";
import { BOOKING_RULES, DEFAULT_SERVICES, HOURS, SHOP, STAFF } from "@/lib/config";
import { getRepo } from "@/lib/db";
import type { Service } from "@/lib/db/types";
import { formatNaira } from "@/lib/money";
import { sortServices } from "@/lib/services";
import { formatTime12 } from "@/lib/time";

export const dynamic = "force-dynamic";

async function loadServices(): Promise<Service[]> {
  try {
    return (await getRepo().listServices()).filter((s) => s.active);
  } catch {
    return sortServices(DEFAULT_SERVICES.map((s) => ({ ...s, active: true }))); // still show the menu if the database is down
  }
}

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const weekOrder = [1, 2, 3, 4, 5, 6, 0];

export default async function Home() {
  const services = await loadServices();
  const deposit = BOOKING_RULES.depositPercent;

  return (
    <>
      <SiteHeader />
      <main id="main">
        <section className="grain relative isolate overflow-hidden pb-20 pt-36 sm:pb-28 sm:pt-44">
          <div aria-hidden className="pole absolute right-[8%] top-0 -z-10 hidden h-full w-14 opacity-90 md:block" />
          <div aria-hidden className="absolute -left-40 top-1/3 -z-10 size-[34rem] rounded-full bg-brass/10 blur-3xl" />
          <div className="shell">
            <p className="eyebrow mb-6">Lekki, Lagos · Est. 2019</p>
            <h1 className="display max-w-4xl text-[clamp(3rem,9vw,7.5rem)]">
              Sharp cuts.<br /><span className="italic text-brass-soft">Calm chairs.</span><br />Zero waiting.
            </h1>
            <p className="mt-8 max-w-xl text-lg leading-relaxed text-muted">
              Choose your service, pick a time that suits you and lock it in with a small deposit. Your chair is ready when you arrive.
            </p>
            <div className="mt-10 flex flex-col gap-3 sm:flex-row">
              <Link href="/book" className="btn btn-primary">Book your chair <ArrowRight className="size-4" /></Link>
              <a href="#services" className="btn btn-ghost">See services &amp; prices</a>
            </div>
            <dl className="mt-14 grid max-w-2xl gap-6 border-t border-cream/10 pt-8 sm:grid-cols-3">
              {[["Open", "Mon–Sat, from 9am"], ["Deposit", `${deposit}% to confirm`], ["Cancel free", `${BOOKING_RULES.freeCancelHours}h before`]].map(([k, v]) => (
                <div key={k}><dt className="eyebrow">{k}</dt><dd className="mt-1">{v}</dd></div>
              ))}
            </dl>
          </div>
        </section>

        <section id="services" aria-labelledby="services-title" className="shell scroll-mt-20 py-20 sm:py-28">
          <p className="eyebrow mb-4">The menu</p>
          <h2 id="services-title" className="display text-[clamp(2.2rem,5vw,3.8rem)]">Services &amp; prices</h2>
          <ul className="mt-12 divide-y divide-cream/10 border-y border-cream/10">
            {services.map((s) => (
              <li key={s.id}>
                <Link href={`/book?service=${s.id}`} className="group grid items-center gap-x-6 gap-y-1 py-6 transition-colors hover:bg-cream/[0.03] sm:grid-cols-[1fr_auto_auto] sm:px-3">
                  <div>
                    <h3 className="display text-2xl">{s.name}</h3>
                    <p className="mt-1 max-w-xl text-sm text-muted">{s.description}</p>
                  </div>
                  <p className="flex items-center gap-2 text-sm text-muted"><Clock className="size-4" />{s.durationMin} min</p>
                  <p className="flex items-center gap-4 text-xl font-semibold">
                    {formatNaira(s.priceKobo)}
                    <ArrowRight className="size-5 text-brass opacity-0 transition-all group-hover:translate-x-1 group-hover:opacity-100 group-focus-visible:opacity-100" aria-label="Book this service" />
                  </p>
                </Link>
              </li>
            ))}
          </ul>
        </section>

        <section id="team" aria-labelledby="team-title" className="scroll-mt-20 border-y border-cream/10 bg-surface py-20 sm:py-28">
          <div className="shell">
            <p className="eyebrow mb-4">The chairs</p>
            <h2 id="team-title" className="display text-[clamp(2.2rem,5vw,3.8rem)]">Meet your barbers</h2>
            <ul className="mt-12 grid gap-px overflow-hidden rounded-2xl border border-cream/10 bg-cream/10 sm:grid-cols-3">
              {STAFF.map((b) => (
                <li key={b.id} className="bg-surface p-8">
                  <span aria-hidden className="display grid size-16 place-items-center rounded-full border border-brass/50 text-3xl text-brass-soft">{b.name[0]}</span>
                  <h3 className="display mt-6 text-3xl">{b.name}</h3>
                  <p className="mt-1 text-muted">{b.role}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section aria-labelledby="how-title" className="shell py-20 sm:py-28">
          <p className="eyebrow mb-4">How it works</p>
          <h2 id="how-title" className="display text-[clamp(2.2rem,5vw,3.8rem)]">Three steps, two minutes</h2>
          <ol className="mt-12 grid gap-10 sm:grid-cols-3">
            {[
              [Scissors, "Pick your service", "Choose a cut, a barber and a time. Only genuinely free times are shown."],
              [CreditCard, `Pay a ${deposit}% deposit`, "Secured by Paystack. The balance is paid at the shop after your cut."],
              [CalendarCheck, "Show up", `You get a confirmation and a link to change your mind. Free cancellation up to ${BOOKING_RULES.freeCancelHours} hours before.`],
            ].map(([Icon, title, text], i) => {
              const I = Icon as typeof Scissors;
              return (
                <li key={i}>
                  <span className="display text-5xl text-brass/40">0{i + 1}</span>
                  <I className="mt-4 size-6 text-brass" aria-hidden />
                  <h3 className="mt-3 text-xl font-semibold">{title as string}</h3>
                  <p className="mt-2 leading-relaxed text-muted">{text as string}</p>
                </li>
              );
            })}
          </ol>
        </section>

        <section id="visit" aria-labelledby="visit-title" className="scroll-mt-20 border-t border-cream/10 bg-surface py-20 sm:py-28">
          <div className="shell grid gap-14 lg:grid-cols-2">
            <div>
              <p className="eyebrow mb-4">Find us</p>
              <h2 id="visit-title" className="display text-[clamp(2.2rem,5vw,3.8rem)]">Visit the shop</h2>
              <p className="mt-8 flex gap-3 text-lg"><MapPin className="mt-1 size-5 shrink-0 text-brass" aria-hidden />{SHOP.address}</p>
              <p className="mt-4 flex gap-3 text-lg"><Phone className="size-5 shrink-0 translate-y-1 text-brass" aria-hidden /><a href={`tel:${SHOP.phone.replace(/\s/g, "")}`} className="hover:text-brass-soft">{SHOP.phone}</a></p>
              <Link href="/book" className="btn btn-primary mt-10">Book your chair</Link>
            </div>
            <table className="w-full max-w-md self-start text-left">
              <caption className="sr-only">Opening hours</caption>
              <tbody className="divide-y divide-cream/10">
                {weekOrder.map((d) => {
                  const h = HOURS[d];
                  return (
                    <tr key={d}>
                      <th scope="row" className="py-3.5 pr-6 font-medium">{DAYS[d]}</th>
                      <td className={`py-3.5 text-right ${h ? "" : "text-muted"}`}>{h ? `${formatTime12(h.open)} – ${formatTime12(h.close)}` : "Closed"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      </main>
      <footer className="shell flex flex-col gap-2 py-10 text-sm text-muted sm:flex-row sm:justify-between">
        <p>© {SHOP.name}</p>
        <p>A demo booking system for a fictional shop. No real appointments or charges.</p>
      </footer>
    </>
  );
}
