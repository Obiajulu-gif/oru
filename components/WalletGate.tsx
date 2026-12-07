"use client";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { startWallet, type Role, type Wallet } from "@/lib/browser-wallet";
import { walletSupport } from "@/lib/wallet-support";

const Ctx = createContext<Wallet | null>(null);
export function useWallet(): Wallet {
  const w = useContext(Ctx);
  if (!w) throw new Error("useWallet must be used inside <WalletGate>");
  return w;
}

const box = { padding: 16, maxWidth: 560, fontFamily: "sans-serif" } as const;

export function WalletGate({ role, children }: { role: Role; children: ReactNode }) {
  const ackKey = "oru-keys-ack-" + role;
  const [ready, setReady] = useState(false); // client mounted
  const [supported, setSupported] = useState(true);
  const [acked, setAcked] = useState(false);
  const [wallet, setWallet] = useState<Wallet | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    setSupported(walletSupport(navigator.userAgent, self.crossOriginIsolated) === "ok");
    setAcked(localStorage.getItem(ackKey) === "1");
    setReady(true);
  }, [ackKey]);

  useEffect(() => {
    if (!ready || !supported || !acked) return;
    startWallet(role).then(setWallet, (e) => setError(String(e)));
  }, [ready, supported, acked, role]);

  if (!ready) return null;
  if (!supported) return <p style={box}>Use Chrome or Edge to run your Fiber wallet.</p>;
  if (!acked)
    return (
      <div style={box}>
        <p><strong>Back up your keys.</strong> Your wallet keys live only in this browser. If you clear site data, the funds in your wallet are lost.</p>
        <button onClick={() => { localStorage.setItem(ackKey, "1"); setAcked(true); }}>I understand</button>
      </div>
    );
  if (error) return <p style={{ ...box, color: "#b00020" }}>Could not start your Fiber wallet: {error}</p>;
  if (!wallet) return <p style={box}>Starting your Fiber wallet…</p>;
  return <Live wallet={wallet}>{children}</Live>;
}

// Re-render consumers when the wallet's connected/lastError change (methods are closures, so a copy is fine).
function Live({ wallet, children }: { wallet: Wallet; children: ReactNode }) {
  const [snap, setSnap] = useState<Wallet>({ ...wallet });
  useEffect(() => wallet.subscribe(() => setSnap({ ...wallet })), [wallet]);
  return <Ctx.Provider value={snap}>{children}</Ctx.Provider>;
}
