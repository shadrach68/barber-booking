import { verifyIdToken } from "./firebase-id-token";
import { readSigned, signValue } from "./token";

export const SESSION_COOKIE = "admin_session";
export const SESSION_MAX_AGE_S = 60 * 60 * 24 * 5;
const PURPOSE = "admin-session";

const allowlist = () => (process.env.ADMIN_EMAILS ?? "").split(",").map((e) => e.trim().toLowerCase()).filter(Boolean);
const isAdminEmail = (email?: string) => !!email && allowlist().includes(email.toLowerCase());
const projectId = () => process.env.FIREBASE_PROJECT_ID ?? process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ?? "";

/**
 * Checks a fresh Firebase sign-in and, if the email is on the allow-list, returns a signed session cookie value.
 * The allow-list is checked again on every request, so removing someone from ADMIN_EMAILS locks them out immediately.
 */
export async function createAdminSession(idToken: string, nowSec = Math.floor(Date.now() / 1000)) {
  const claims = await verifyIdToken(idToken, { projectId: projectId(), nowSec, emulator: !!process.env.FIREBASE_AUTH_EMULATOR_HOST });
  if (!isAdminEmail(claims.email)) return null;
  if (nowSec - claims.auth_time > 5 * 60) return null; // must have signed in just now
  return signValue(PURPOSE, JSON.stringify({ email: claims.email!.toLowerCase(), exp: nowSec + SESSION_MAX_AGE_S }));
}

export async function adminFromCookie(cookie: string | undefined | null, nowSec = Math.floor(Date.now() / 1000)): Promise<{ email: string } | null> {
  if (!cookie) return null;
  try {
    const raw = readSigned(PURPOSE, decodeURIComponent(cookie));
    if (!raw) return null;
    const { email, exp } = JSON.parse(raw) as { email?: string; exp?: number };
    return typeof exp === "number" && exp > nowSec && isAdminEmail(email) ? { email: email! } : null;
  } catch {
    return null;
  }
}

export const adminFromRequest = (request: Request) =>
  adminFromCookie(request.headers.get("cookie")?.split(/;\s*/).find((c) => c.startsWith(`${SESSION_COOKIE}=`))?.slice(SESSION_COOKIE.length + 1));
