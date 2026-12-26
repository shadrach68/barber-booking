import { NextResponse } from "next/server";
import { fail, readJson, sameOrigin } from "@/lib/api";
import { createAdminSession, SESSION_COOKIE, SESSION_MAX_AGE_S } from "@/lib/auth";

export async function POST(request: Request) {
  if (!sameOrigin(request)) return fail(403, "forbidden", "Cross-site request refused.");
  let idToken = "";
  try { idToken = String((await readJson(request, 8192) as { idToken?: string } | null)?.idToken ?? ""); } catch { return fail(400, "bad_request", "Invalid request."); }
  try {
    const cookie = await createAdminSession(idToken);
    if (!cookie) return fail(403, "forbidden", "This account isn't allowed to manage the shop.");
    const res = NextResponse.json({ ok: true });
    res.cookies.set(SESSION_COOKIE, cookie, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "strict", path: "/", maxAge: SESSION_MAX_AGE_S });
    return res;
  } catch (error) {
    // Log the reason (never the token) so a misconfigured deployment can be diagnosed from the server logs.
    const e = error as { code?: string; message?: string };
    console.error("admin session failed:", e.code ?? "", (e.message ?? String(error)).slice(0, 300));
    return fail(401, "unauthorised", "Sign-in could not be verified. Please try again.");
  }
}

export async function DELETE(request: Request) {
  if (!sameOrigin(request)) return fail(403, "forbidden", "Cross-site request refused.");
  const res = NextResponse.json({ ok: true });
  res.cookies.set(SESSION_COOKIE, "", { httpOnly: true, path: "/", maxAge: 0 });
  return res;
}
