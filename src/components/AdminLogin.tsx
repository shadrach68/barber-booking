"use client";

import { hardNavigate } from "@/lib/navigate";
import { signInWithEmailAndPassword, signOut } from "firebase/auth";
import { AlertCircle, LoaderCircle } from "lucide-react";
import { useState, type FormEvent } from "react";
import { clientAuth } from "@/lib/firebase-client";

export function AdminLogin() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    if (!email.trim() || !password) { setError("Enter your email and password."); return; }
    setBusy(true);
    setError("");
    try {
      const auth = clientAuth();
      const { user } = await signInWithEmailAndPassword(auth, email.trim(), password);
      const res = await fetch("/api/admin/session", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ idToken: await user.getIdToken() }) });
      await signOut(auth); // the server keeps the session; nothing else needs the browser login
      if (res.ok) return hardNavigate("/admin");
      setError(((await res.json()) as { message?: string }).message ?? "Sign-in failed.");
    } catch (e) {
      const code = (e as { code?: string }).code ?? "";
      setError(/invalid-credential|wrong-password|user-not-found|invalid-email/.test(code) ? "That email or password isn't right." : code.includes("too-many") ? "Too many attempts. Try again in a few minutes." : "Sign-in failed. Check your connection and try again.");
    }
    setBusy(false);
  }

  return (
    <form onSubmit={submit} noValidate className="panel space-y-5 p-6 sm:p-8">
      <div><label htmlFor="email" className="label">Email</label><input id="email" type="email" autoComplete="username" className="field" value={email} onChange={(e) => setEmail(e.target.value)} /></div>
      <div><label htmlFor="password" className="label">Password</label><input id="password" type="password" autoComplete="current-password" className="field" value={password} onChange={(e) => setPassword(e.target.value)} /></div>
      {error && <p role="alert" className="flex gap-2 text-sm text-danger"><AlertCircle className="mt-0.5 size-4 shrink-0" />{error}</p>}
      <button type="submit" className="btn btn-primary w-full" disabled={busy}>{busy && <LoaderCircle className="size-4 animate-spin" />} Sign in</button>
    </form>
  );
}
