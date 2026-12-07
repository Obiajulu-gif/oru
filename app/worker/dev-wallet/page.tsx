"use client";
// Temporary dev page for Task 6; the controller deletes it after checking.
import { useEffect, useState } from "react";
import { WalletGate, useWallet } from "@/components/WalletGate";

function Panel() {
  const w = useWallet();
  const [bal, setBal] = useState<number | null>(null);
  const [inv, setInv] = useState("");
  useEffect(() => { w.balanceCents().then(setBal, () => setBal(-1)); }, [w]);
  return (
    <div style={{ fontFamily: "monospace", padding: 16, wordBreak: "break-all" }}>
      <p>pubkey: {w.pubkey}</p>
      <p>address: {w.address}</p>
      <p>balanceCents: {bal}</p>
      <p>connected: {String(w.connected)}</p>
      <p>lastError: {w.lastError ?? "none"}</p>
      <button onClick={async () => setInv((await w.createInvoice(1, "dev 1 cent")).invoice)}>Create 1-cent invoice</button>
      <p>{inv}</p>
    </div>
  );
}
export default function Page() {
  return <WalletGate role="worker"><Panel /></WalletGate>;
}
