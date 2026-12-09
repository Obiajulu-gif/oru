"use client";
import Link from "next/link";

const ROLE_LABEL = { agency: "Agency", client: "Client", worker: "Worker" } as const;

async function signOut() {
  await fetch("/api/logout", { method: "POST" }).catch(() => {});
  window.location.href = "/login";
}

/** Same header on every signed-in screen: brand, role, wallet state, sign out. */
export function AppHeader({ role, wallet }: { role: keyof typeof ROLE_LABEL; wallet?: { connected: boolean; lastError?: string } }) {
  return (
    <header className="appbar">
      <div className="appbar-in">
        <Link href="/" className="brand" aria-label="Oru home">Oru</Link>
        <span className="chip">{ROLE_LABEL[role]}</span>
        {wallet && (
          <span className={`chip ${wallet.connected ? "ok" : "wait"}`} title={wallet.lastError || undefined}>
            <span className="dot" aria-hidden />
            {wallet.connected ? "Wallet connected" : "Wallet reconnecting"}
          </span>
        )}
        <button className="secondary small" onClick={signOut} style={{ marginLeft: "auto" }}>Sign out</button>
      </div>
    </header>
  );
}
