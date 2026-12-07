import Link from "next/link";
import s from "./page.module.css";

const steps = [
  { n: "1", title: "Client sets a budget", body: "The client locks a task budget in a Fiber channel to the agency. The money stays in the client's wallet until they approve work." },
  { n: "2", title: "Worker does the task", body: "Workers see which tasks are already funded before they start, so they never work for a budget that is not there." },
  { n: "3", title: "Approve and pay", body: "When the client approves, the worker is paid in seconds. The agency keeps its cut on the same payment." },
];

export default function Home() {
  return (
    <main className={s.main}>
      <header className={s.hero}>
        <p className={s.kicker}>Per-task payroll on Fiber Network</p>
        <h1 className={s.title}>Oru</h1>
        <p className={s.lead}>
          Remote micro-workers get paid for each approved task, in seconds, not at the end of the month.
          Clients only pay for work they accept. Agencies keep their margin without chasing invoices.
        </p>
        <Link href="/login" className={s.cta}>Log in with an invite code</Link>
      </header>

      <section className={s.steps} aria-label="How it works">
        {steps.map((x) => (
          <div key={x.n} className={s.step}>
            <span className={s.num}>{x.n}</span>
            <h2>{x.title}</h2>
            <p>{x.body}</p>
          </div>
        ))}
      </section>

      <section className={s.roles}>
        <div><strong>Agency</strong><span>Runs the Fiber node, sets prices and its cut, opens payout channels to workers.</span></div>
        <div><strong>Client</strong><span>Funds a budget from a browser wallet and approves or rejects each submission.</span></div>
        <div><strong>Worker</strong><span>Submits tasks and watches the balance rise. No bank account needed.</span></div>
      </section>

      <p className={s.note}>
        Testnet demo. Payments use oUSD, a test token on CKB testnet, so no real money moves. Wallets run in your browser
        (Chrome or Edge).
      </p>
    </main>
  );
}
