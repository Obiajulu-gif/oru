"use client";
import { useState } from "react";

type W = { address: string; connected: boolean; lastError?: string };

/** Wallet summary shown at the top of every wallet page: state, address with copy, and what the address is for. */
export function WalletPanel({ wallet, hint }: { wallet: W; hint: string }) {
  const [copied, setCopied] = useState(false);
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
      {!wallet.connected && wallet.lastError && (
        <p className="notice bad" role="status">
          {wallet.lastError}. Payments wait until the connection is back. Keep this tab open.
        </p>
      )}
    </section>
  );
}
