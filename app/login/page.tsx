"use client";
import Link from "next/link";
import { useState } from "react";

const ROLE_HOME: Record<string, string> = { agency: "/agency", client: "/client", worker: "/worker" };

export default function Login() {
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      const r = await fetch("/api/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ code: code.trim() }) });
      if (!r.ok) return setError("That invite code was not found. Check it and try again.");
      const me = await r.json();
      window.location.href = ROLE_HOME[me.role] ?? "/";
    } catch {
      setError("Could not reach Oru. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="page" style={{ maxWidth: 420, paddingTop: 72 }}>
      <Link href="/" className="brand">Oru</Link>
      <form onSubmit={submit} className="card" style={{ gap: 14 }}>
        <h1>Log in</h1>
        <label>
          Invite code
          <input value={code} onChange={(e) => setCode(e.target.value)} autoFocus autoComplete="off" spellCheck={false} placeholder="e.g. worker-ada-…" aria-describedby="code-hint" />
          <span id="code-hint" className="hint">Your agency sends you this code.</span>
        </label>
        <button type="submit" disabled={busy || !code.trim()}>
          {busy && <span className="spinner" aria-hidden />}
          {busy ? "Logging in…" : "Log in"}
        </button>
        {error && <p role="alert" className="err">{error}</p>}
      </form>
    </main>
  );
}
