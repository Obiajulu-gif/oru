"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { WalletGate, useWallet } from "@/components/WalletGate";
import { formatCents } from "@/lib/money";
import { AppHeader } from "@/components/AppHeader";
import { WalletPanel } from "@/components/WalletPanel";
import { errorText, statusLabel } from "@/lib/status";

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

  // Poll every 5s while a channel is opening or a payout is moving; every 15s when idle so new work shows up.
  const active = subs.some((x) => x.payoutState && !["paid", "failed"].includes(x.payoutState));
  const fast = active || opening !== null;
  useEffect(() => {
    const t = setInterval(load, fast ? 5000 : 15000);
    return () => clearInterval(t);
  }, [fast, load]);

  useEffect(() => {
    if (opening !== null && budget > opening) setOpening(null);
  }, [budget, opening]);

  // Re-enable Fund if the budget never rises (channel open failed or is very slow).
  useEffect(() => {
    if (opening === null) return;
    const t = setTimeout(() => {
      setOpening(null);
      setFundErr("Your budget did not update after 5 minutes. Check that your wallet has testnet CKB and oUSD, then try again.");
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
      if (!a.ok) { note(sub.id, errorText(ad.error)); return; }
      const paid = await w.current.pay(ad.clientInvoice); // never throws
      // Always confirm: the server decides by invoice status (also covers fake-node mode).
      // The agency node can take a moment to mark the invoice paid; ask again briefly before falling back to the sweep.
      let c: Response, cd: { state?: string };
      for (let i = 0; ; i++) {
        c = await fetch(`/api/client/payouts/${ad.payoutId}/confirm`, POST);
        cd = await c.json().catch(() => ({}));
        if (!paid.ok || !c.ok || cd.state !== "approved" || i >= 8) break;
        await new Promise((r) => setTimeout(r, 1000));
      }
      const ok = c.ok && ["funded", "queued", "paying", "paid"].includes(cd.state ?? "");
      if (ok) note(sub.id, cd.state === "paid" ? "Worker paid." : "Payment sent. The worker is paid in a few seconds.");
      else if (!paid.ok && paid.error?.includes(IN_FLIGHT)) note(sub.id, "Payment is still on its way. This page updates on its own.");
      else if (!paid.ok) note(sub.id, `Payment did not go through: ${paid.error}. Try again.`);
      else note(sub.id, "Payment not confirmed yet. This page updates on its own.");
    } catch (e) {
      note(sub.id, `Something went wrong: ${String(e instanceof Error ? e.message : e)}`);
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
      if (!r.ok) note(sub.id, errorText((await r.json().catch(() => ({}))).error));
    } finally {
      setBusyFor(sub.id, false);
      await load();
    }
  }

  const cents = Math.round(parseFloat(dollars) * 100);
  const validFund = Number.isFinite(cents) && cents >= MIN_CENTS;

  async function fund() {
    setFundErr("");
    if (!validFund) { setFundErr("The smallest budget is $10.00."); return; }
    setOpening(budget);
    try {
      await wallet.openBudgetChannel(cents);
    } catch (e) {
      setOpening(null);
      setFundErr(String(e instanceof Error ? e.message : e));
    }
  }

  const waiting = subs.filter((x) => x.status === "submitted" && !x.payoutState);
  const done = subs.filter((x) => !(x.status === "submitted" && !x.payoutState));

  const card = (x: Sub) => {
    const b = busy.has(x.id);
    const lowBudget = budget < x.priceCents;
    const st = statusLabel(x.payoutState ?? x.status);
    return (
      <section key={x.id} className="card enter">
        <div className="spread">
          <strong>{x.taskTitle}</strong>
          <strong>{formatCents(x.priceCents)}</strong>
        </div>
        <span className="muted">{x.projectName}</span>
        <p style={{ whiteSpace: "pre-wrap", wordBreak: "break-word" }}>{x.content}</p>
        <span key={st.label} className={`chip ${st.tone} enter`}>{st.label}</span>
        {x.status === "submitted" && !x.payoutState && (
          <>
            <div className="row">
              <button onClick={() => approve(x)} disabled={b || lowBudget}>
                {b && <span className="spinner" aria-hidden />}
                {b ? "Paying…" : `Approve and pay ${formatCents(x.priceCents)}`}
              </button>
              <button className="danger" onClick={() => reject(x)} disabled={b}>Reject</button>
            </div>
            {lowBudget && <span className="err">Your budget is too low for this task. Add budget above to approve it.</span>}
          </>
        )}
        {x.payoutState === "approved" && (
          <div className="row">
            <button onClick={() => approve(x)} disabled={b}>{b ? "Paying…" : "Try payment again"}</button>
          </div>
        )}
        {notes[x.id] && <span className="muted" role="status">{notes[x.id]}</span>}
      </section>
    );
  };

  return (
    <>
      <AppHeader role="client" wallet={wallet} />
      <main className="page">
        <WalletPanel wallet={wallet} hint="Your wallet needs testnet CKB and oUSD before you add budget." faucet="client" />
        <section className="card">
          <span className="muted">Available budget</span>
          <div className="big">{formatCents(budget)} <span className="muted">oUSD</span></div>
          <span className="muted">This money stays locked for your tasks. You only pay for work you approve.</span>
          <form className="row" style={{ alignItems: "end", marginTop: 6 }} onSubmit={(e) => { e.preventDefault(); fund(); }}>
            <label style={{ flex: "1 1 160px" }}>
              Add budget (USD)
              <input inputMode="decimal" value={dollars} onChange={(e) => setDollars(e.target.value)} aria-describedby="fund-hint" />
            </label>
            <button type="submit" disabled={opening !== null || !validFund}>
              {opening !== null && <span className="spinner" aria-hidden />}
              {opening !== null ? "Adding budget…" : "Add budget"}
            </button>
          </form>
          <span id="fund-hint" className="hint">Minimum $10.00.</span>
          {opening !== null && <p className="notice" role="status">Opening your budget channel. This takes about 1 to 2 minutes on testnet.</p>}
          {fundErr && <p className="notice bad" role="alert">{fundErr}</p>}
        </section>

        <section style={{ display: "grid", gap: 10 }}>
          <div className="spread">
            <h2>Needs your review {waiting.length > 0 && <span className="chip info">{waiting.length}</span>}</h2>
            <button className="secondary small" onClick={load}>Refresh</button>
          </div>
          {waiting.map(card)}
          {!waiting.length && <p className="muted">Nothing to review. New work from workers appears here on its own.</p>}
        </section>

        {done.length > 0 && (
          <section style={{ display: "grid", gap: 10 }}>
            <h2>History</h2>
            {done.map(card)}
          </section>
        )}

      </main>
    </>
  );
}
