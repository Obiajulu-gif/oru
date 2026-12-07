"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { WalletGate, useWallet } from "@/components/WalletGate";
import { formatCents } from "@/lib/money";
import s from "./client.module.css";

type Sub = {
  id: string; content: string; status: string; taskTitle: string; projectName: string; priceCents: number;
  payoutId: string | null; payoutState: string | null;
};
const MIN_CENTS = 1000; // agency auto-accept minimum
const IN_FLIGHT = "payment still in flight";
const POST = { method: "POST", headers: { "content-type": "application/json" } };

export default function ClientPage() {
  return (
    <WalletGate role="client">
      <Client />
    </WalletGate>
  );
}

function Client() {
  const wallet = useWallet();
  const w = useRef(wallet);
  w.current = wallet;
  const [subs, setSubs] = useState<Sub[]>([]);
  const [budget, setBudget] = useState(0);
  const [busy, setBusy] = useState<Set<string>>(new Set());
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [dollars, setDollars] = useState("10.00");
  const [opening, setOpening] = useState<number | null>(null); // budget when the open was requested
  const [fundErr, setFundErr] = useState("");
  const loading = useRef(false);
  const again = useRef(false);

  const load = useCallback(async () => {
    if (loading.current) { again.current = true; return; } // never overlap; run once more after this one
    loading.current = true;
    try {
      const r = await fetch("/api/client/submissions");
      if (!r.ok) return;
      const d = await r.json();
      setSubs(d.submissions);
      setBudget(d.budgetCents);
    } catch {
      // retried on next poll
    } finally {
      loading.current = false;
      if (again.current) { again.current = false; load(); }
    }
  }, []);

  // Tell the agency our wallet pubkey (once per pubkey). Server reads `peerId`; `pubkey` kept for parity with the worker route.
  useEffect(() => {
    fetch("/api/client/peer", { ...POST, body: JSON.stringify({ peerId: wallet.pubkey, pubkey: wallet.pubkey }) }).catch(() => {});
  }, [wallet.pubkey]);

  useEffect(() => { load(); }, [load]);

  // Poll every 5s while a channel is opening or any payout is still moving; stops itself when idle.
  const active = subs.some((x) => x.payoutState && !["paid", "failed"].includes(x.payoutState));
  const shouldPoll = active || opening !== null;
  useEffect(() => {
    if (!shouldPoll) return;
    const t = setInterval(load, 5000);
    return () => clearInterval(t);
  }, [shouldPoll, load]);

  useEffect(() => {
    if (opening !== null && budget > opening) setOpening(null);
  }, [budget, opening]);

  // Re-enable Fund if the budget never rises (channel open failed or is very slow).
  useEffect(() => {
    if (opening === null) return;
    const t = setTimeout(() => {
      setOpening(null);
      setFundErr("Budget did not update after 5 minutes. Check your wallet and try again.");
    }, 5 * 60_000);
    return () => clearTimeout(t);
  }, [opening]);

  const setBusyFor = (id: string, on: boolean) =>
    setBusy((p) => { const n = new Set(p); if (on) n.add(id); else n.delete(id); return n; });
  const note = (id: string, m: string) => setNotes((p) => ({ ...p, [id]: m }));

  async function approve(sub: Sub) {
    if (busy.has(sub.id)) return;
    setBusyFor(sub.id, true);
    note(sub.id, "");
    try {
      const a = await fetch(`/api/client/submissions/${sub.id}/approve`, POST);
      const ad = await a.json();
      if (!a.ok) { note(sub.id, `Approve failed: ${ad.error}`); return; }
      const paid = await w.current.pay(ad.clientInvoice); // never throws
      // Always confirm: the server decides by invoice status (also covers fake-node mode).
      const c = await fetch(`/api/client/payouts/${ad.payoutId}/confirm`, POST);
      const cd = await c.json().catch(() => ({}));
      const ok = c.ok && ["funded", "queued", "paying", "paid"].includes(cd.state);
      if (ok) note(sub.id, `Payment ${cd.state}`);
      else if (!paid.ok && paid.error?.includes(IN_FLIGHT)) note(sub.id, "Payment pending, still in flight");
      else if (!paid.ok) note(sub.id, `Payment failed: ${paid.error}`);
      else note(sub.id, `Payment not confirmed yet${cd.state ? ` (${cd.state})` : ""}`);
    } catch (e) {
      note(sub.id, `Error: ${String(e)}`);
    } finally {
      setBusyFor(sub.id, false);
      await load();
    }
  }

  async function reject(sub: Sub) {
    if (busy.has(sub.id)) return;
    setBusyFor(sub.id, true);
    try {
      const r = await fetch(`/api/client/submissions/${sub.id}/reject`, POST);
      if (!r.ok) note(sub.id, `Reject failed: ${(await r.json().catch(() => ({}))).error}`);
    } finally {
      setBusyFor(sub.id, false);
      await load();
    }
  }

  const cents = Math.round(parseFloat(dollars) * 100);
  const validFund = Number.isFinite(cents) && cents >= MIN_CENTS;

  async function fund() {
    setFundErr("");
    if (!validFund) { setFundErr("Minimum budget is $10.00"); return; }
    setOpening(budget);
    try {
      await wallet.openBudgetChannel(cents);
    } catch (e) {
      setOpening(null);
      setFundErr(String(e instanceof Error ? e.message : e));
    }
  }

  return (
    <main className={s.main}>
      <h1>Oru client</h1>
      <p className={s.muted}>
        Wallet: {wallet.connected ? "connected" : "not connected"}
        {wallet.lastError && <span className={s.err}> ({wallet.lastError})</span>}
      </p>
      <section className={s.card}>
        <div className={s.balance}>{formatCents(budget)}</div>
        <span className={s.muted}>Available budget (oUSD)</span>
        <strong>Your wallet address</strong>
        <span className={s.addr}>{wallet.address}</span>
        <span className={s.muted}>Fund this address with testnet CKB and oUSD before opening a budget channel</span>
        <div className={s.row}>
          <label>Fund budget ($) <input inputMode="decimal" value={dollars} onChange={(e) => setDollars(e.target.value)} /></label>
          <button onClick={fund} disabled={opening !== null || !validFund}>Fund budget</button>
        </div>
        {opening !== null && <span className={s.muted}>Channel opening… (about 1–2 minutes on testnet)</span>}
        {fundErr && <span className={s.err}>{fundErr}</span>}
      </section>
      <h2>Submissions</h2>
      {subs.map((x) => {
        const b = busy.has(x.id);
        const lowBudget = budget < x.priceCents;
        const decided = x.status !== "submitted" || !!x.payoutState;
        return (
          <section key={x.id} className={s.card}>
            <strong>{x.taskTitle}</strong>
            <span className={s.muted}>{x.projectName} · {formatCents(x.priceCents)}</span>
            <p className={s.pre}>{x.content}</p>
            <span className={s.state}>{x.payoutState ?? x.status}</span>
            {!decided && (
              <div className={s.row}>
                <button onClick={() => approve(x)} disabled={b || lowBudget}>{lowBudget ? "Top up budget" : "Approve"}</button>
                <button onClick={() => reject(x)} disabled={b}>Reject</button>
              </div>
            )}
            {x.payoutState === "approved" && (
              <div className={s.row}>
                <button onClick={() => approve(x)} disabled={b}>Retry payment</button>
              </div>
            )}
            {notes[x.id] && <span className={s.muted}>{notes[x.id]}</span>}
          </section>
        );
      })}
      {!subs.length && <p className={s.muted}>No submissions yet.</p>}
    </main>
  );
}
