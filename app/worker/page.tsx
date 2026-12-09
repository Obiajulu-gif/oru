"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { WalletGate, useWallet } from "@/components/WalletGate";
import { AppHeader } from "@/components/AppHeader";
import { formatCents } from "@/lib/money";
import { PayChip } from "@/components/PayChip";

// Module-level: survives remounts and is shared by the whole tab, so a payout is never invoiced twice concurrently.
const inFlight = new Set<string>();

type Task = { id: string; projectName: string; title: string; netCents: number; budgetLocked: boolean; fronted: boolean };

export default function WorkerPage() {
  return (
    <WalletGate role="worker">
      <Worker />
    </WalletGate>
  );
}

function Worker() {
  const wallet = useWallet();
  const [tasks, setTasks] = useState<Task[]>([]);
  const [paid, setPaid] = useState(0);
  const [shown, setShown] = useState(0);
  const [rising, setRising] = useState(false);
  const [cashOut, setCashOut] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const running = useRef(false);
  const w = useRef(wallet);
  w.current = wallet;

  // Tell the agency our wallet pubkey so it can open a payout channel.
  useEffect(() => {
    fetch("/api/worker/peer", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ pubkey: wallet.pubkey }) });
  }, [wallet.pubkey]);

  // Every 5s: invoice each pending payout once (skip ids still in flight), then refresh balance.
  useEffect(() => {
    let stop = false;
    async function tick() {
      if (running.current) return; // no overlapping ticks
      running.current = true;
      try {
        const b = await fetch("/api/worker/balance").then((r) => (r.ok ? r.json() : null));
        if (!stop && b) setPaid(b.paidCents);
        const ts = await fetch("/api/worker/tasks").then((r) => (r.ok ? r.json() : null));
        if (!stop && ts) { setTasks(ts); setLoaded(true); }
        if (stop || !w.current.connected) return;
        const pend: { payoutId: string; netCents: number }[] = await fetch("/api/worker/pending").then((r) => (r.ok ? r.json() : []));
        for (const p of pend) {
          if (stop || !w.current.connected || inFlight.has(p.payoutId)) continue;
          inFlight.add(p.payoutId);
          try {
            const { invoice, expiresAt } = await w.current.createInvoice(p.netCents, p.payoutId);
            if (stop) continue;
            await fetch(`/api/worker/payouts/${p.payoutId}/invoice`, {
              method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ invoice, expiresAt }),
            });
          } catch {
            // retried on a later tick
          } finally {
            inFlight.delete(p.payoutId);
          }
        }
      } catch {
        // network error: try again next tick
      } finally {
        running.current = false;
      }
    }
    tick();
    const t = setInterval(tick, 5000);
    return () => { stop = true; clearInterval(t); };
  }, []);

  // Animate the shown balance up to the real one.
  useEffect(() => {
    if (shown === paid) return;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) { setShown(paid); return; }
    setRising(paid > shown);
    const t = setInterval(() => setShown((v) => (Math.abs(paid - v) <= 1 ? paid : v + Math.ceil((paid - v) / 8))), 40);
    return () => clearInterval(t);
  }, [paid, shown]);

  return (
    <>
      <AppHeader role="worker" wallet={wallet} />
      <main className="page">
        <section className="card">
          <span className="muted">Earned so far</span>
          <div className="big" style={rising ? { color: "var(--brand)", transition: "color .4s" } : { transition: "color .4s" }} aria-hidden>
            {formatCents(shown)} <span className="muted">oUSD</span>
          </div>
          {/* Announce only the settled amount, not every animation frame. */}
          <span className="sr-only" aria-live="polite">{formatCents(paid)} oUSD earned</span>
          <div className="row">
            <button className="secondary" onClick={() => setCashOut((v) => !v)} aria-expanded={cashOut}>Cash out to Naira</button>
          </div>
          {cashOut && (
            <p className="notice" role="status">
              Cash out to Naira is coming soon. For now your oUSD stays safe in this browser wallet.
            </p>
          )}
        </section>

        <section style={{ display: "grid", gap: 10 }}>
          <div className="spread">
            <h2>Your tasks</h2>
            <span className="muted">Updates every few seconds</span>
          </div>
          {tasks.map((t) => (
            <Link key={t.id} href={`/worker/tasks/${t.id}`} className="card enter">
              <div className="spread">
                <strong>{t.title}</strong>
                <strong>{formatCents(t.netCents)}</strong>
              </div>
              <div className="spread">
                <span className="muted">{t.projectName}</span>
                <PayChip task={t} />
              </div>
            </Link>
          ))}
          {!loaded && <p className="muted row"><span className="spinner" aria-hidden /> Loading tasks…</p>}
          {loaded && !tasks.length && (
            <div className="card">
              <strong>No tasks yet</strong>
              <span className="muted">New tasks from your agency appear here on their own. You do not need to refresh.</span>
            </div>
          )}
        </section>

        <details className="card">
          <summary style={{ cursor: "pointer", fontWeight: 600 }}>Wallet details</summary>
          <span className="muted">Wallet address</span>
          <span className="mono">{wallet.address}</span>
          <span className="muted">Your agency sends a little CKB here so your wallet can receive payouts.</span>
          {wallet.lastError && <span className="err">Last connection error: {wallet.lastError}</span>}
        </details>
      </main>
    </>
  );
}
