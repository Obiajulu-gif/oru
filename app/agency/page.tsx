"use client";
import { useCallback, useEffect, useState } from "react";
import { formatCents } from "@/lib/money";

type Project = {
  id: string; name: string; clientId: string; priceCents: number; cutBps: number; fronted: boolean;
  lockedCents: number; paidCents: number; marginCents: number; queuedCents: number; failedCents: number; failedPayoutIds: string[];
};
type Person = { id: string; role: string; name: string };
type Sub = { id: string; projectName: string; taskTitle: string; workerName: string; content: string; priceCents: number };
type Failed = { id: string; projectName: string; taskTitle: string; workerName: string; netCents: number; attempts: number; lastError: string | null };

const css = `
.ag{max-width:1100px;margin:0 auto;padding:24px 16px;display:grid;gap:28px}
.ag h2{margin:0 0 8px;font-size:18px}
.ag table{width:100%;border-collapse:collapse;font-size:14px}
.ag th,.ag td{text-align:left;padding:8px;border-bottom:1px solid #8884}
.ag form{display:grid;gap:8px;max-width:420px}
.ag input,.ag select,.ag textarea,.ag button{padding:8px;font:inherit}
.ag .err{color:#b00020}.ag .muted{opacity:.6;font-size:13px}
.ag .row{display:flex;gap:16px;flex-wrap:wrap}
`;

export default function Agency() {
  const [auth, setAuth] = useState<"loading" | "ok" | "denied">("loading");
  const [projects, setProjects] = useState<Project[]>([]);
  const [people, setPeople] = useState<Person[]>([]);
  const [subs, setSubs] = useState<Sub[]>([]);
  const [failed, setFailed] = useState<Failed[]>([]);
  const [msg, setMsg] = useState("");
  const [chan, setChan] = useState<Record<string, string>>({});
  const [amt, setAmt] = useState<Record<string, number>>({});

  const load = useCallback(async () => {
    const [p, pe, s, f] = await Promise.all(
      ["projects", "participants", "submissions", "payouts"].map((x) => fetch(`/api/agency/${x}`)),
    );
    if (p.status === 401 || p.status === 403) return setAuth("denied");
    setProjects(await p.json());
    setPeople(await pe.json());
    setSubs(await s.json());
    setFailed(await f.json());
    setAuth("ok");
  }, []);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { load(); }, [load]);

  async function post(url: string, body?: unknown) {
    setMsg("");
    const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
    if (!r.ok) setMsg(`Error: ${(await r.json().catch(() => ({}))).error ?? r.status}`);
    await load();
    return r.ok;
  }

  async function openChannel(workerId: string, dollars: number) {
    setMsg("");
    const r = await fetch(`/api/agency/participants/${workerId}/channel`, {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ cents: Math.round(dollars * 100) }),
    });
    const b = await r.json().catch(() => ({}));
    setChan((c) => ({ ...c, [workerId]: r.ok && b.ok ? "Channel opening requested" : `Failed: ${b.error ?? r.status}` }));
  }

  async function newProject(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const f = new FormData(form);
    const ok = await post("/api/agency/projects", {
      name: f.get("name"), clientId: f.get("clientId"), priceCents: Number(f.get("priceCents")), cutBps: Number(f.get("cutBps")),
      fronted: f.get("fronted") === "on", workerIds: f.getAll("workerIds"),
    });
    if (ok) form.reset();
  }

  async function newTask(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const f = new FormData(form);
    if (await post("/api/agency/tasks", { projectId: f.get("projectId"), title: f.get("title"), body: f.get("body") })) form.reset();
  }

  if (auth === "loading") return <main className="ag"><style>{css}</style><p>Loading…</p></main>;
  if (auth === "denied")
    return <main className="ag"><style>{css}</style><p>Agency access only. <a href="/login">Log in</a></p><p className="muted">Mocked (roadmap): login</p></main>;

  const clients = people.filter((p) => p.role === "client");
  const workers = people.filter((p) => p.role === "worker");
  const clientName = (id: string) => people.find((p) => p.id === id)?.name ?? id.slice(0, 8);

  return (
    <main className="ag">
      <style>{css}</style>
      <h1>Agency</h1>
      {msg && <p className="err" role="alert">{msg}</p>}

      <section>
        <h2>Projects</h2>
        <table>
          <thead>
            <tr><th>Project</th><th>Client</th><th>Price</th><th>Cut</th><th>Fronted</th><th>Locked budget</th><th>Paid volume</th><th>Margin earned</th><th>Queued</th><th>Failed</th></tr>
          </thead>
          <tbody>
            {projects.map((p) => (
              <tr key={p.id}>
                <td>{p.name}</td><td>{clientName(p.clientId)}</td><td>{formatCents(p.priceCents)}</td><td>{p.cutBps / 100}%</td>
                <td>{p.fronted ? "Yes" : "No"}</td><td>{formatCents(p.lockedCents)}</td><td>{formatCents(p.paidCents)}</td>
                <td>{formatCents(p.marginCents)}</td>
                <td>{formatCents(p.queuedCents)}{p.fronted && p.queuedCents > 0 && <span className="muted"> owed</span>}</td>
                <td>{p.failedPayoutIds.length} ({formatCents(p.failedCents)})</td>
              </tr>
            ))}
            {!projects.length && <tr><td colSpan={10} className="muted">No projects yet</td></tr>}
          </tbody>
        </table>
      </section>

      <div className="row">
        <section>
          <h2>New project</h2>
          <form onSubmit={newProject}>
            <input name="name" placeholder="Name" required />
            <select name="clientId" required>{clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
            <input name="priceCents" type="number" min={1} placeholder="Price (cents)" required />
            <input name="cutBps" type="number" min={0} max={5000} defaultValue={1000} placeholder="Cut (bps)" required />
            <label><input name="fronted" type="checkbox" /> Fronted (we pay workers first)</label>
            <fieldset>
              <legend>Workers</legend>
              {workers.map((w) => <label key={w.id} style={{ display: "block" }}><input name="workerIds" type="checkbox" value={w.id} /> {w.name}</label>)}
            </fieldset>
            <button type="submit">Create project</button>
          </form>
        </section>
        <section>
          <h2>New task</h2>
          <form onSubmit={newTask}>
            <select name="projectId" required>{projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
            <input name="title" placeholder="Title" required />
            <textarea name="body" placeholder="Brief" rows={4} required />
            <button type="submit">Add task</button>
          </form>
        </section>
      </div>

      <section>
        <h2>Worker payout channels</h2>
        {workers.map((w) => (
          <p key={w.id}>
            {w.name}{" "}
            $<input type="number" min={1} max={1000} step={1} value={amt[w.id] ?? 20} onChange={(e) => setAmt({ ...amt, [w.id]: Number(e.target.value) })} style={{ width: 80 }} aria-label={`Channel amount for ${w.name}`} />{" "}
            <button disabled={!((amt[w.id] ?? 20) >= 1)} onClick={() => openChannel(w.id, amt[w.id] ?? 20)}>Open payout channel</button>{" "}
            {chan[w.id] && <span className={chan[w.id].startsWith("Failed") ? "err" : "muted"}>{chan[w.id]}</span>}
          </p>
        ))}
        {!workers.length && <p className="muted">No workers</p>}
      </section>

      <section>
        <h2>Fronted work to accept</h2>
        <table>
          <thead><tr><th>Project</th><th>Task</th><th>Worker</th><th>Submission</th><th>Pays</th><th /></tr></thead>
          <tbody>
            {subs.map((s) => (
              <tr key={s.id}>
                <td>{s.projectName}</td><td>{s.taskTitle}</td><td>{s.workerName}</td><td>{s.content}</td><td>{formatCents(s.priceCents)}</td>
                <td><button onClick={() => post(`/api/agency/submissions/${s.id}/accept`)}>Accept &amp; pay</button></td>
              </tr>
            ))}
            {!subs.length && <tr><td colSpan={6} className="muted">Nothing waiting</td></tr>}
          </tbody>
        </table>
      </section>

      <section>
        <h2>Failed payouts</h2>
        <table>
          <thead><tr><th>Project</th><th>Task</th><th>Worker</th><th>Amount</th><th>Attempts</th><th>Last error</th><th /></tr></thead>
          <tbody>
            {failed.map((f) => (
              <tr key={f.id}>
                <td>{f.projectName}</td><td>{f.taskTitle}</td><td>{f.workerName}</td><td>{formatCents(f.netCents)}</td><td>{f.attempts}</td>
                <td className="err">{f.lastError ?? "-"}</td>
                <td><button onClick={() => post(`/api/agency/payouts/${f.id}/retry`)}>Retry</button></td>
              </tr>
            ))}
            {!failed.length && <tr><td colSpan={7} className="muted">No failed payouts</td></tr>}
          </tbody>
        </table>
      </section>
    </main>
  );
}
