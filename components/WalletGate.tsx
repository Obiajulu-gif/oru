"use client";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { startWallet, type Role, type Wallet } from "@/lib/browser-wallet";
import { walletSupport } from "@/lib/wallet-support";
import { AppHeader } from "@/components/AppHeader";

const Ctx = createContext<Wallet | null>(null);
export function useWallet(): Wallet {
  const w = useContext(Ctx);
  if (!w) throw new Error("useWallet must be used inside <WalletGate>");
  return w;
}

function Gate({ role, children }: { role: Role; children: ReactNode }) {
  return (
    <>
      <AppHeader role={role} />
      <main className="page">
        <section className="card">{children}</section>
      </main>
    </>
  );
}

export function WalletGate({ role, children }: { role: Role; children: ReactNode }) {
  const ackKey = "oru-keys-ack-" + role;
  const [ready, setReady] = useState(false); // client mounted
  const [supported, setSupported] = useState(true);
  const [acked, setAcked] = useState(false);
  const [wallet, setWallet] = useState<Wallet | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [secs, setSecs] = useState(0);

  useEffect(() => {
    setSupported(walletSupport(navigator.userAgent, self.crossOriginIsolated) === "ok");
    setAcked(localStorage.getItem(ackKey) === "1");
    setReady(true);
  }, [ackKey]);

  useEffect(() => {
    if (!ready || !supported || !acked) return;
    startWallet(role).then(setWallet, (e) => setError(String(e instanceof Error ? e.message : e)));
  }, [ready, supported, acked, role, attempt]);

  // Elapsed seconds while the wallet starts, so a slow start does not look frozen.
  useEffect(() => {
    if (wallet || error || !acked) return;
    const t0 = Date.now();
    const t = setInterval(() => setSecs(Math.round((Date.now() - t0) / 1000)), 1000);
    return () => clearInterval(t);
  }, [wallet, error, acked, attempt]);

  if (!ready) return null;
  if (!supported)
    return (
      <Gate role={role}>
        <h1>Open Oru in Chrome or Edge</h1>
        <p className="muted">Your Fiber wallet runs inside the browser and needs Chrome or Edge on a computer.</p>
      </Gate>
    );
  if (!acked)
    return (
      <Gate role={role}>
        <h1>Your wallet lives in this browser</h1>
        <p>Oru creates a Fiber wallet for you here. Its keys are stored only in this browser.</p>
        <p className="notice bad">If you clear this site&apos;s data or switch browsers, the money in this wallet is lost.</p>
        <div className="row">
          <button onClick={() => { localStorage.setItem(ackKey, "1"); setAcked(true); }}>I understand, start my wallet</button>
        </div>
      </Gate>
    );
  if (error)
    return (
      <Gate role={role}>
        <h1>Your wallet did not start</h1>
        <p className="err">{error}</p>
        <p className="muted">Check your internet connection, then try again.</p>
        <div className="row">
          <button onClick={() => { setError(""); setSecs(0); setAttempt((a) => a + 1); }}>Try again</button>
        </div>
      </Gate>
    );
  if (!wallet)
    return (
      <Gate role={role}>
        <div className="row">
          <span className="spinner" aria-hidden />
          <h1 role="status">Starting your wallet…</h1>
        </div>
        <p className="muted">
          This usually takes 30 to 60 seconds the first time. Keep this tab open. ({secs}s)
        </p>
      </Gate>
    );
  return <Live wallet={wallet}>{children}</Live>;
}

// Re-render consumers when the wallet's connected/lastError change (methods are closures, so a copy is fine).
function Live({ wallet, children }: { wallet: Wallet; children: ReactNode }) {
  const [snap, setSnap] = useState<Wallet>({ ...wallet });
  useEffect(() => wallet.subscribe(() => setSnap({ ...wallet })), [wallet]);
  return <Ctx.Provider value={snap}>{children}</Ctx.Provider>;
}
