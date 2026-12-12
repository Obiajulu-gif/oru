"use client";
import { useState } from "react";
import { errorText } from "@/lib/status";

type W = { address: string; connected: boolean; lastError?: string };

/** Wallet summary shown at the top of every wallet page: state, address with copy, and what the address is for. */
export function WalletPanel({ wallet, hint, faucet }: { wallet: W; hint: string; faucet?: "client" | "worker" }) {
  const [copied, setCopied] = useState(false);
  const [funds, setFunds] = useState<{ busy?: boolean; msg?: string; ok?: boolean }>({});
  const short = wallet.address.length > 24 ? `${wallet.address.slice(0, 14)}…${wallet.address.slice(-8)}` : wallet.address;

  async function copy() {
    try {
      await navigator.clipboard.writeText(wallet.address);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // clipboard blocked: the full address is still selectable below
    }
  }

  // Testnet only: asks the app to send this wallet starter CKB (and oUSD for clients). Once per account.
  async function getFunds() {
    setFunds({ busy: true });
    const r = await fetch(`/api/${faucet}/faucet`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ address: wallet.address }) });
    const body = await r.json().catch(() => ({}));
    setFunds(r.ok
      ? { ok: true, msg: faucet === "client" ? "Sent 1000 test CKB and 20.00 oUSD. They arrive in about a minute." : "Sent 1000 test CKB. It arrives in about a minute." }
      : { msg: errorText(body.error) });
  }

  return (
    <section className="card wallet" aria-label="Your wallet">
      <div className="spread">
        <strong>Your wallet</strong>
        <span className={`chip ${wallet.connected ? "ok" : "wait"}`}>
          <span className="dot" aria-hidden />
          {wallet.connected ? "Connected to agency" : "Reconnecting to agency…"}
        </span>
      </div>
      <div className="wallet-addr">
        <code title={wallet.address}>{short}</code>
        <button type="button" className="secondary small" onClick={copy} aria-label="Copy wallet address">
          {copied ? "Copied" : "Copy address"}
        </button>
      </div>
      <details>
        <summary>Show full address</summary>
        <p className="mono">{wallet.address}</p>
      </details>
      <p className="hint">{hint}</p>
      {faucet && !funds.ok && (
        <div className="row">
          <button type="button" className="secondary small" onClick={getFunds} disabled={funds.busy}>
            {funds.busy ? "Sending…" : "Get test funds"}
          </button>
          <span className="hint">Free testnet coins, no real value.</span>
        </div>
      )}
      {funds.msg && <p className={`notice ${funds.ok ? "ok" : "bad"}`} role="status">{funds.msg}</p>}
      {!wallet.connected && wallet.lastError && (
        <p className="notice bad" role="status">
          {wallet.lastError}. Payments wait until the connection is back. Keep this tab open.
        </p>
      )}
    </section>
  );
}
