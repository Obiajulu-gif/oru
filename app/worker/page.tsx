"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { WalletGate, useWallet } from "@/components/WalletGate";
import { formatCents } from "@/lib/money";
import s from "./worker.module.css";

// Module-level: survives remounts and is shared by the whole tab, so a payout is never invoiced twice concurrently.
const inFlight = new Set<string>();

type Task = { id: string; projectName: string; title: string; netCents: number; budgetLocked: boolean };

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
  const running = useRef(false);
  const w = useRef(wallet);
  w.current = wallet;

  // Tell the agency our wallet pubkey so it can open a payout channel.
  useEffect(() => {
    fetch("/api/worker/peer", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ pubkey: wallet.pubkey }) });
  }, [wallet.pubkey]);

  useEffect(() => {
    fetch("/api/worker/tasks").then((r) => (r.ok ? r.json() : [])).then(setTasks);
  }, []);

  // Every 5s: invoice each pending payout once (skip ids still in flight), then refresh balance.
  useEffect(() => {
    let stop = false;
    async function tick() {
      if (running.current) return; // no overlapping ticks
      running.current = true;
      try {
        const b = await fetch("/api/worker/balance").then((r) => (r.ok ? r.json() : null));
        if (!stop && b) setPaid(b.paidCents);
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
    setRising(paid > shown);
    const t = setInterval(() => setShown((v) => (Math.abs(paid - v) <= 1 ? paid : v + Math.ceil((paid - v) / 8))), 40);
    return () => clearInterval(t);
  }, [paid, shown]);

  return (
    <main className={s.main}>
      <h1>Oru worker</h1>
      <p className={s.muted}>
        Wallet: {wallet.connected ? "connected" : "not connected"}
        {wallet.lastError && <span className={s.err}> ({wallet.lastError})</span>}
      </p>
      <section className={s.card}>
        <div className={`${s.balance} ${rising ? s.rise : ""}`}>{formatCents(shown)}</div>
        <span className={s.muted}>Earned (oUSD)</span>
        <button onClick={() => setCashOut(true)}>Cash out</button>
        {cashOut && (
          <div className={s.dialog} role="dialog" aria-label="Cash out">
            <strong>Naira cash-out — Mocked (roadmap)</strong>
            <p className={s.muted}>Converting oUSD to Naira is not built yet.</p>
            <button onClick={() => setCashOut(false)}>Close</button>
          </div>
        )}
      </section>
      <section className={s.card}>
        <strong>Your wallet address</strong>
        <span className={s.addr}>{wallet.address}</span>
        <span className={s.muted}>Your wallet needs a little CKB to accept a payout channel; your agency sends it.</span>
      </section>
      <h2>Tasks</h2>
      {tasks.map((t) => (
        <Link key={t.id} href={`/worker/tasks/${t.id}`} className={s.card}>
          <strong>{t.title}</strong>
          <span className={s.muted}>{t.projectName} · you earn {formatCents(t.netCents)}</span>
          {t.budgetLocked && <span className={s.badge}>Budget locked ✓</span>}
        </Link>
      ))}
      {!tasks.length && <p className={s.muted}>No tasks assigned yet.</p>}
    </main>
  );
}
