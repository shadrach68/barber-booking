import { createHmac, timingSafeEqual } from "node:crypto";

let warned = false;
function secret() {
  const s = process.env.BOOKING_SECRET;
  if (s && s.length >= 16) return s;
  if (process.env.NODE_ENV === "production") throw new Error("BOOKING_SECRET must be set (16+ random characters).");
  if (!warned) { console.warn("[booking] BOOKING_SECRET not set: using an insecure development value."); warned = true; }
  return "development-only-secret-change-me";
}

/** The secret in a customer's manage link. Derived from the booking id, so it can always be rebuilt (for emails) and is never stored. */
export const manageToken = (bookingId: string) => createHmac("sha256", secret()).update(`manage:${bookingId}`).digest("base64url");

export function tokenMatches(bookingId: string, token: string | null | undefined) {
  if (!token) return false;
  const a = Buffer.from(token);
  const b = Buffer.from(manageToken(bookingId));
  return a.length === b.length && timingSafeEqual(a, b);
}

/** A tamper-proof string: `value.signature`. Used for the admin session cookie. */
export function signValue(purpose: string, value: string) {
  const mac = createHmac("sha256", secret()).update(`${purpose}:${value}`).digest("base64url");
  return `${Buffer.from(value).toString("base64url")}.${mac}`;
}

/** Returns the original value if the signature is genuine for this purpose, otherwise null. */
export function readSigned(purpose: string, signed: string): string | null {
  const [body, mac] = signed.split(".");
  if (!body || !mac) return null;
  const value = Buffer.from(body, "base64url").toString();
  const expected = createHmac("sha256", secret()).update(`${purpose}:${value}`).digest("base64url");
  const a = Buffer.from(mac), b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b) ? value : null;
}
