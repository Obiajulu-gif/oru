import Link from "next/link";
import s from "./page.module.css";

const steps = [
  { title: "Client sets a budget", body: "The client locks a task budget in a Fiber channel to the agency. The money stays in the client's wallet until they approve work." },
  { title: "Worker does the task", body: "Each task shows whether its budget is already locked, so workers never start work that has no money behind it." },
  { title: "Approve and pay", body: "The client approves, and the worker is paid in seconds. The agency keeps its cut from the same payment." },
];

const roles = [
  { name: "Worker", get: "Paid per approved task, straight to a wallet in your browser. No bank account needed.", do: "Pick a task, submit your work, watch your balance go up." },
  { name: "Client", get: "Pay only for work you accept. Unused budget stays yours.", do: "Add budget once, then approve or reject each submission." },
  { name: "Agency", get: "Your margin on every task, with no invoices to chase.", do: "Set prices and your cut, add tasks, open payout channels." },
];

// Real numbers from the testnet run in scripts/e2e-testnet.md.
const feed = [
  { task: "Label 10 images", who: "Ada", amount: "$0.45", time: "4.2 s" },
  { task: "Transcribe a clip", who: "Bayo", amount: "$0.45", time: "11.7 s" },
  { task: "Summarise an article", who: "Chi", amount: "$0.45", time: "paid when back online" },
];

export default function Home() {
  return (
    <>
      <nav className={s.nav} aria-label="Main">
        <Link href="/" className="brand">Oru</Link>
        <div className={s.links}>
          <a href="#how">How it works</a>
          <a href="#roles">Who it is for</a>
          <Link href="/login" className="btn small">Log in</Link>
        </div>
      </nav>

      <main className={s.main}>
        <header className={s.hero}>
          <div className={s.copy}>
            <p className={s.kicker}>Per-task payroll on Fiber Network</p>
            <h1 className={s.title}>Get paid for each task, seconds after it is approved.</h1>
            <p className={s.lead}>
              Oru pays remote micro-workers task by task instead of once a month. Clients only pay for work they accept.
              Agencies keep their margin without chasing invoices.
            </p>
            <div className="row">
              <Link href="/login" className="btn">Log in with your invite code</Link>
              <a href="#how" className="btn secondary">See how it works</a>
            </div>
            <p className="muted">Invite codes come from your agency.</p>
          </div>

          <div className={`card ${s.preview}`} aria-label="Example payouts">
            <div className="spread">
              <strong>Example payouts</strong>
              <span className="chip ok">Timed on CKB testnet</span>
            </div>
            <ul className={s.feed}>
              {feed.map((f, i) => (
                <li key={f.task} className="enter" style={{ animationDelay: `${150 + i * 120}ms` }}>
                  <div>
                    <strong>{f.task}</strong>
                    <span className="muted">{f.who} · {f.time}</span>
                  </div>
                  <span className={s.amount}>+{f.amount}</span>
                </li>
              ))}
            </ul>
            <span className="muted">Client pays $0.50. Worker gets $0.45, agency keeps $0.05.</span>
          </div>
        </header>

        <section id="how" className={s.section} aria-labelledby="how-h">
          <h2 id="how-h">How it works</h2>
          <ol className={s.steps}>
            {steps.map((x, i) => (
              <li key={x.title} className="card">
                <span className={s.num} aria-hidden>{i + 1}</span>
                <h3>{x.title}</h3>
                <p className="muted">{x.body}</p>
              </li>
            ))}
          </ol>
        </section>

        <section id="roles" className={s.section} aria-labelledby="roles-h">
          <h2 id="roles-h">Who it is for</h2>
          <div className={s.roles}>
            {roles.map((r) => (
              <div key={r.name} className="card">
                <h3>{r.name}</h3>
                <p>{r.get}</p>
                <p className="muted">{r.do}</p>
              </div>
            ))}
          </div>
        </section>

        <section className={`card ${s.start}`}>
          <div>
            <h2>Ready to start?</h2>
            <p className="muted">Use Chrome or Edge on a computer. Your wallet is created the first time you log in.</p>
          </div>
          <Link href="/login" className="btn">Log in</Link>
        </section>

        <footer className={s.note}>
          Testnet demo. Payments use oUSD, a test token on CKB testnet, so no real money moves.
        </footer>
      </main>
    </>
  );
}
