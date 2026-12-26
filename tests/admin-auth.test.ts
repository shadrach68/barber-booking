import { createSign, generateKeyPairSync, type JsonWebKey } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { adminFromCookie, createAdminSession } from "../src/lib/auth";
import { IdTokenError, verifyIdToken } from "../src/lib/firebase-id-token";

const PROJECT = "crown-clipper-prod";
const NOW = 1_800_000_000;
const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString("base64url");

const pair = () => generateKeyPairSync("rsa", { modulusLength: 2048 });
const good = pair();
const other = pair();
const jwk = (k: typeof good, kid: string) => ({ ...(k.publicKey.export({ format: "jwk" }) as JsonWebKey), kid });
const keys = async () => [jwk(good, "good-kid")];

function token(over: Record<string, unknown> = {}, opts: { key?: typeof good; kid?: string; alg?: string } = {}) {
  const header = b64({ alg: opts.alg ?? "RS256", kid: opts.kid ?? "good-kid", typ: "JWT" });
  const body = b64({ aud: PROJECT, iss: `https://securetoken.google.com/${PROJECT}`, sub: "uid1", email: "owner@shop.test", iat: NOW - 10, auth_time: NOW - 10, exp: NOW + 3000, ...over });
  const sig = opts.alg === "none" ? "" : createSign("RSA-SHA256").update(`${header}.${body}`).sign((opts.key ?? good).privateKey).toString("base64url");
  return `${header}.${body}.${sig}`;
}
const verify = (t: string, extra = {}) => verifyIdToken(t, { projectId: PROJECT, keys, nowSec: NOW, ...extra });
const rejects = async (p: Promise<unknown>, msg: RegExp) => { const e = await p.then(() => null, (x) => x); expect(e).toBeInstanceOf(IdTokenError); expect(e.message).toMatch(msg); };

describe("Firebase ID token verification", () => {
  it("accepts a genuine, current token", async () => {
    expect(await verify(token())).toMatchObject({ email: "owner@shop.test", sub: "uid1" });
  });
  it("rejects a token signed with someone else's key (forgery)", async () => { await rejects(verify(token({}, { key: other })), /signature/i); });
  it("rejects a tampered payload", async () => {
    const [h, , s] = token().split(".");
    await rejects(verify(`${h}.${b64({ aud: PROJECT, iss: `https://securetoken.google.com/${PROJECT}`, sub: "uid1", email: "attacker@evil.test", iat: NOW, auth_time: NOW, exp: NOW + 999 })}.${s}`), /signature/i);
  });
  it("rejects an unknown signing key id", async () => { await rejects(verify(token({}, { kid: "nope" })), /unknown/i); });
  it("rejects the wrong project, issuer, expired and future tokens", async () => {
    await rejects(verify(token({ aud: "other-project" })), /audience/i);
    await rejects(verify(token({ iss: "https://evil.test/x" })), /issuer/i);
    await rejects(verify(token({ exp: NOW - 1 })), /expired/i);
    await rejects(verify(token({ iat: NOW + 3600 })), /future/i);
    await rejects(verify(token({ sub: "" })), /subject/i);
  });
  it("rejects unsigned and weird-algorithm tokens in production", async () => {
    await rejects(verify(token({}, { alg: "none" })), /unsigned/i);
    await rejects(verify(token({}, { alg: "HS256" })), /algorithm/i);
    await rejects(verify("not.a.jwt"), /malformed/i);
    await rejects(verify("garbage"), /malformed/i);
  });
  it("accepts unsigned emulator tokens only for a demo- project in emulator mode", async () => {
    const t = (project: string) => { const h = b64({ alg: "none", typ: "JWT" }); const p = b64({ aud: project, iss: `https://securetoken.google.com/${project}`, sub: "u", email: "o@x.test", iat: NOW, auth_time: NOW, exp: NOW + 100 }); return `${h}.${p}.`; };
    expect((await verifyIdToken(t("demo-x"), { projectId: "demo-x", nowSec: NOW, emulator: true })).email).toBe("o@x.test");
    await rejects(verifyIdToken(t("demo-x"), { projectId: "demo-x", nowSec: NOW, emulator: false }), /unsigned/i);
    await rejects(verifyIdToken(t("real-project"), { projectId: "real-project", nowSec: NOW, emulator: true }), /unsigned/i);
  });
});

describe("admin session", () => {
  const saved = { ...process.env };
  beforeEach(() => { process.env.ADMIN_EMAILS = "Owner@Shop.test, second@shop.test"; process.env.BOOKING_SECRET = "test-secret-0123456789abcdef"; process.env.FIREBASE_PROJECT_ID = "demo-test"; process.env.FIREBASE_AUTH_EMULATOR_HOST = "127.0.0.1:9099"; });
  afterEach(() => { process.env = { ...saved }; });
  const emu = (email: string, authTime = NOW) => { const h = b64({ alg: "none" }); const p = b64({ aud: "demo-test", iss: "https://securetoken.google.com/demo-test", sub: "u", email, iat: authTime, auth_time: authTime, exp: NOW + 1000 }); return `${h}.${p}.`; };

  it("issues a cookie for an allow-listed email (case-insensitive) and reads it back", async () => {
    const cookie = await createAdminSession(emu("OWNER@shop.test"), NOW);
    expect(cookie).toBeTruthy();
    expect(await adminFromCookie(cookie, NOW + 60)).toEqual({ email: "owner@shop.test" });
    expect(await adminFromCookie(encodeURIComponent(cookie!), NOW + 60)).toEqual({ email: "owner@shop.test" });
  });
  it("refuses emails that aren't on the list and stale sign-ins", async () => {
    expect(await createAdminSession(emu("stranger@evil.test"), NOW)).toBeNull();
    expect(await createAdminSession(emu("owner@shop.test", NOW - 3600), NOW)).toBeNull();
  });
  it("rejects forged, tampered, expired cookies and cookies for removed admins", async () => {
    const cookie = (await createAdminSession(emu("owner@shop.test"), NOW))!;
    expect(await adminFromCookie(null)).toBeNull();
    expect(await adminFromCookie("garbage")).toBeNull();
    expect(await adminFromCookie(cookie.slice(0, -2) + "xx", NOW)).toBeNull();
    const forged = Buffer.from(JSON.stringify({ email: "owner@shop.test", exp: NOW + 9e6 })).toString("base64url") + "." + cookie.split(".")[1];
    expect(await adminFromCookie(forged, NOW)).toBeNull();
    expect(await adminFromCookie(cookie, NOW + 60 * 60 * 24 * 6)).toBeNull();
    process.env.ADMIN_EMAILS = "second@shop.test";
    expect(await adminFromCookie(cookie, NOW + 60)).toBeNull();
  });
});
