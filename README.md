# Crown & Clipper: online booking for a barber shop

A complete booking system for a (fictional) Lagos barber shop. Customers pick a service, a barber and a time, pay a deposit, and get a private link to manage their appointment. The owner signs in to an admin dashboard to run the day.

Built with **Next.js 16 (App Router)**, **TypeScript**, **Tailwind CSS 4**, **Firebase** (Firestore + Authentication), **Paystack** payments and optional **Resend** emails.

**Live demo: https://barber-booking-topaz.vercel.app**

> This is a demo project for a made-up business. Out of the box it runs in a clearly labelled **demo payment mode** so nobody can be charged by accident.

## What it does

**Customers**
- Browse services and prices, choose a barber (or "any barber") and a free time.
- Only times that are genuinely free are shown, based on service length, each barber's calendar, opening hours, closed days and a minimum lead time.
- Pay a deposit (30%, minimum ₦1,000) with Paystack; the balance is paid at the shop.
- Get a confirmation page and email with a private link to view or cancel the booking. Cancelling 24+ hours ahead marks the deposit for refund.

**Owner (`/admin`)**
- Sign in with Firebase Authentication (email allow-list).
- See bookings by day with customer contact details; mark completed / no-show; cancel; release unpaid holds.
- Track deposits collected and refunds still to send.
- Add, edit, hide or delete services; close specific days.

## The 3D landing page

The hero has a real-time 3D scene (React Three Fiber): a barber pole with climbing stripes, scissors that snip, a comb and drifting gold dust. It follows the pointer and the scroll.

It is built to never get in the way:
- three.js loads only after the page has painted, and drawing stops when the hero is off screen.
- The scene steps down its own quality if frames run slow, and falls back to a plain CSS pole on devices without usable graphics, including software-rendered WebGL.
- A **Motion on/off** button in the header (and the device's "reduce motion" setting) switches all animation off, leaving a still frame.
- Phones get a lighter, dimmed version so the text stays readable.
- The scene never blocks clicks, and nothing 3D loads on the booking or admin pages.

To test the scene on a machine without a GPU, add `?scene3d=force` to the address.

## How the tricky parts work

| Problem | Approach |
| --- | --- |
| **Double booking** | Every 30-minute block of a barber's day is a lock document (`staff_date_time`). A booking claims all its blocks in one Firestore **transaction**; if any is taken, nothing is written. Tested with 12 simultaneous requests: exactly one wins. |
| **Abandoned checkouts** | Unpaid bookings hold the slot for 15 minutes, then it frees itself. |
| **Payment confirmation** | Confirmed from both the return page and Paystack's webhook. It is idempotent, and the amount and currency are checked against the booking, so a mismatched payment never confirms. The webhook signature (HMAC-SHA512) is verified, and Paystack is asked directly before anything is trusted. |
| **Paid after the slot was taken** | The booking becomes `payment_conflict`, is flagged "refund due" and the customer is told plainly. |
| **Manage links** | The link secret is an HMAC of the booking id, compared in constant time. It is never stored, so a database leak can't be used to cancel bookings. |
| **Admin security** | Firebase sign-in on the client, then the server verifies the ID token, checks the email allow-list and requires a fresh sign-in before issuing an `httpOnly`, `SameSite=Strict` session cookie. Every admin route re-checks it, and writes also check `Origin`. |
| **Database access** | Firestore security rules deny all client access. Everything goes through the server with the Admin SDK. |
| **Money** | Whole kobo integers throughout; no floating point. |
| **Time zones** | All shop logic runs in `Africa/Lagos`, independent of the server or visitor time zone. |

## Run it locally

Requirements: Node 24 (the version Vercel is pinned to in `package.json`). For the emulators also install the Firebase CLI (`npm i -g firebase-tools`) and a Java 21+ runtime.

```bash
npm install
cp .env.example .env.local          # then fill in what you need (see below)
npm run dev
```

With **no Firebase settings** in development, the app uses an in-memory store (data resets on restart) so you can click through the customer flow immediately. Set `DEMO_PAYMENTS=1` to try the fake checkout.

### With the Firebase emulators (recommended; includes the admin area)

```bash
npm run emulators                   # Firestore :8080, Auth :9099
# in another terminal, with these in .env.local:
#   FIREBASE_PROJECT_ID=demo-barber-booking
#   FIRESTORE_EMULATOR_HOST=127.0.0.1:8080
#   FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099
#   NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR=1
#   NEXT_PUBLIC_FIREBASE_API_KEY=fake  NEXT_PUBLIC_FIREBASE_PROJECT_ID=demo-barber-booking
#   ADMIN_EMAILS=owner@crownclipper.test   DEMO_PAYMENTS=1
npm run seed -- --admin owner@crownclipper.test --password choose-a-password
npm run dev
```

Then open `/admin` and sign in.

## Go live

1. **Firebase**: create a project, enable **Firestore** and **Authentication → Email/Password**, add your owner user, deploy `firestore.rules`, and create a service-account key. Fill the `FIREBASE_*` and `NEXT_PUBLIC_FIREBASE_*` variables.
2. **Admins**: put the owner's email in `ADMIN_EMAILS`.
3. **Paystack**: add `PAYSTACK_SECRET_KEY` (start with a `sk_test_` key) and set the webhook URL in the Paystack dashboard to `https://YOUR-SITE/api/payments/webhook`.
4. **Secret**: set `BOOKING_SECRET` (`openssl rand -base64 32`).
5. **Emails** (optional): set `RESEND_API_KEY` and `BOOKING_EMAIL_FROM` with a verified domain.
6. Deploy (e.g. Vercel), then `npm run seed` once to create the starter services.

In production the app refuses to start without Firebase and a booking secret, and the demo checkout is never available when a Paystack key is present.

Edit shop details, hours, barbers and booking rules in `src/lib/config.ts`.

## Tests

```bash
npm test                  # business rules + the repository contract on an in-memory store
npm run test:emulator     # the same contract against the real Firestore emulator
npm run typecheck && npm run lint
```

The suite covers slot generation, overlap and lead-time rules, concurrent booking races, hold expiry, idempotent payment confirmation, amount/currency mismatches, late payments, cancellation windows, webhook signatures, input validation and Nigerian phone normalisation.

## Project layout

```
src/lib/            booking rules, slots, money/time, payments, auth, validation
src/lib/db/         Repo interface, Firestore implementation, in-memory implementation
src/app/api/        availability, bookings, payments webhook, admin routes
src/app/            landing page, /book, /booking/[id], /pay/demo, /admin
tests/              unit tests + a shared repository contract suite
```
