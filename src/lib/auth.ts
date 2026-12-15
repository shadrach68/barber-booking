import { getAuth } from "firebase-admin/auth";
import { getFirebaseApp } from "./db/firestore";

export const SESSION_COOKIE = "admin_session";
export const SESSION_MAX_AGE_S = 60 * 60 * 24 * 5;

const allowlist = () => (process.env.ADMIN_EMAILS ?? "").split(",").map((e) => e.trim().toLowerCase()).filter(Boolean);
const isAdminEmail = (email?: string) => !!email && allowlist().includes(email.toLowerCase());

/** Verifies a fresh Firebase sign-in and, if the email is on the allowlist, mints a server session cookie. */
export async function createAdminSession(idToken: string) {
  const auth = getAuth(getFirebaseApp());
  const decoded = await auth.verifyIdToken(idToken, true);
  if (!isAdminEmail(decoded.email)) return null;
  if (Date.now() / 1000 - decoded.auth_time > 5 * 60) return null; // must have signed in just now
  return auth.createSessionCookie(idToken, { expiresIn: SESSION_MAX_AGE_S * 1000 });
}

export async function adminFromCookie(cookie: string | undefined | null): Promise<{ email: string } | null> {
  if (!cookie) return null;
  try {
    const decoded = await getAuth(getFirebaseApp()).verifySessionCookie(cookie, true);
    return isAdminEmail(decoded.email) ? { email: decoded.email! } : null;
  } catch {
    return null;
  }
}

export const adminFromRequest = (request: Request) =>
  adminFromCookie(request.headers.get("cookie")?.split(/;\s*/).find((c) => c.startsWith(`${SESSION_COOKIE}=`))?.slice(SESSION_COOKIE.length + 1));
