import { createPublicKey, verify, type JsonWebKey } from "node:crypto";

/**
 * Verifies a Firebase Auth ID token using only Node's built-in crypto.
 * (firebase-admin's own verifier pulls in an ESM-only library that fails to load on some Node versions.)
 */

const KEYS_URL = "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com";
type Jwk = JsonWebKey & { kid: string };
export type KeySource = () => Promise<Jwk[]>;
export type IdTokenClaims = { email?: string; auth_time: number; sub: string };

let cache: { keys: Jwk[]; until: number } | null = null;

/** Google's current public signing keys, cached for as long as Google says they're valid. */
export const googleKeys: KeySource = async () => {
  if (cache && cache.until > Date.now()) return cache.keys;
  const res = await fetch(KEYS_URL, { signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new Error(`Could not fetch Firebase signing keys (${res.status})`);
  const maxAge = Number(/max-age=(\d+)/.exec(res.headers.get("cache-control") ?? "")?.[1] ?? 3600);
  const keys = ((await res.json()) as { keys: Jwk[] }).keys;
  cache = { keys, until: Date.now() + Math.min(maxAge, 86_400) * 1000 };
  return keys;
};

const decode = (part: string) => JSON.parse(Buffer.from(part, "base64url").toString());

export class IdTokenError extends Error {}

type Options = { projectId: string; keys?: KeySource; nowSec?: number; emulator?: boolean };

export async function verifyIdToken(idToken: string, opts: Options): Promise<IdTokenClaims> {
  const { projectId, keys = googleKeys, nowSec = Math.floor(Date.now() / 1000) } = opts;
  const parts = idToken.split(".");
  if (parts.length !== 3) throw new IdTokenError("Malformed token");
  let header: { alg?: string; kid?: string }, claims: Record<string, unknown>;
  try { header = decode(parts[0]); claims = decode(parts[1]); } catch { throw new IdTokenError("Malformed token"); }

  if (header.alg === "none") {
    // The local Auth emulator issues unsigned tokens. Only ever accepted for a throwaway "demo-" project in emulator mode.
    if (!(opts.emulator && projectId.startsWith("demo-"))) throw new IdTokenError("Unsigned tokens are not accepted");
  } else {
    if (header.alg !== "RS256" || !header.kid) throw new IdTokenError("Unsupported token algorithm");
    const jwk = (await keys()).find((k) => k.kid === header.kid);
    if (!jwk) throw new IdTokenError("Unknown signing key");
    const ok = verify("RSA-SHA256", Buffer.from(`${parts[0]}.${parts[1]}`), createPublicKey({ key: jwk, format: "jwk" }), Buffer.from(parts[2], "base64url"));
    if (!ok) throw new IdTokenError("Bad signature");
  }

  const num = (v: unknown) => (typeof v === "number" ? v : NaN);
  if (claims.aud !== projectId) throw new IdTokenError("Wrong audience");
  if (claims.iss !== `https://securetoken.google.com/${projectId}`) throw new IdTokenError("Wrong issuer");
  if (!(num(claims.exp) > nowSec)) throw new IdTokenError("Token expired");
  if (!(num(claims.iat) <= nowSec + 300)) throw new IdTokenError("Token issued in the future");
  if (!(num(claims.auth_time) <= nowSec + 300)) throw new IdTokenError("Bad auth_time");
  if (typeof claims.sub !== "string" || !claims.sub) throw new IdTokenError("Missing subject");
  return { email: typeof claims.email === "string" ? claims.email : undefined, auth_time: num(claims.auth_time), sub: claims.sub };
}
