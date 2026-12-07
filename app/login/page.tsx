"use client";
import { useState } from "react";

const ROLE_HOME: Record<string, string> = { agency: "/agency", client: "/client", worker: "/worker" };

export default function Login() {
  const [code, setCode] = useState("");
  const [error, setError] = useState("");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const r = await fetch("/api/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ code }) });
    if (!r.ok) return setError("Unknown invite code");
    const me = await r.json();
    window.location.href = ROLE_HOME[me.role] ?? "/";
  }

  return (
    <main style={{ maxWidth: 360, margin: "80px auto", padding: 16 }}>
      <h1>Oru</h1>
      <form onSubmit={submit} style={{ display: "grid", gap: 12 }}>
        <label>
          Invite code
          <input value={code} onChange={(e) => setCode(e.target.value)} style={{ display: "block", width: "100%", padding: 8 }} />
        </label>
        <button type="submit" style={{ padding: 8 }}>Continue</button>
        {error && <p role="alert" style={{ color: "#b00020" }}>{error}</p>}
      </form>
      <p style={{ opacity: 0.6, fontSize: 13 }}>Mocked (roadmap): login</p>
    </main>
  );
}
