import { NextResponse } from "next/server";
import { adminFromRequest } from "./auth";

export const json = (data: unknown, status = 200) => NextResponse.json(data, { status, headers: { "Cache-Control": "no-store" } });
export const fail = (status: number, code: string, message: string, extra: object = {}) => json({ code, message, ...extra }, status);

/** The public address of the site, for links we put in payment redirects and emails. */
export function originFromHeaders(headers: Headers, fallbackUrl = "http://localhost:3000") {
  if (process.env.NEXT_PUBLIC_SITE_URL) return process.env.NEXT_PUBLIC_SITE_URL.replace(/\/$/, "");
  const url = new URL(fallbackUrl);
  const proto = headers.get("x-forwarded-proto") ?? url.protocol.replace(":", "");
  const host = headers.get("x-forwarded-host") ?? headers.get("host") ?? url.host;
  return `${proto}://${host}`;
}
export const originOf = (request: Request) => originFromHeaders(request.headers, request.url);

/** Browsers always send Origin on cross-site POSTs; refuse any that isn't us. */
export function sameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin) return true;
  try { return new URL(origin).host === (request.headers.get("x-forwarded-host") ?? request.headers.get("host")); } catch { return false; }
}

const hits = new Map<string, number[]>();
/** Best-effort, per server instance. Enough to blunt casual abuse; use a shared store for more. */
export function rateLimited(key: string, max: number, windowMs: number) {
  const now = Date.now();
  if (hits.size > 2000) hits.clear();
  const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  recent.push(now);
  hits.set(key, recent);
  return recent.length > max;
}
export const clientIp = (request: Request) => request.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? "local";

export async function readJson(request: Request, maxBytes = 16_384): Promise<unknown> {
  const text = await request.text();
  if (text.length > maxBytes) throw new Error("too_large");
  return JSON.parse(text || "null");
}

/** Guard for admin routes: a valid session, and for writes a same-origin request. */
export async function requireAdmin(request: Request) {
  if (request.method !== "GET" && !sameOrigin(request)) return { error: fail(403, "forbidden", "Cross-site request refused.") };
  const admin = await adminFromRequest(request);
  return admin ? { admin } : { error: fail(401, "unauthorised", "Please sign in.") };
}
