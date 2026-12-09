"use client";
import { useCallback, useEffect, useState } from "react";
import { formatCents } from "@/lib/money";
import { AppHeader } from "@/components/AppHeader";
import { errorText, statusLabel } from "@/lib/status";

type Project = {
  id: string; name: string; clientId: string; priceCents: number; cutBps: number; fronted: boolean;
  lockedCents: number; paidCents: number; marginCents: number; queuedCents: number; failedCents: number; failedPayoutIds: string[];
};
type Person = { id: string; role: string; name: string };
type Sub = { id: string; projectName: string; taskTitle: string; workerName: string; content: string; priceCents: number };
type Failed = { id: string; projectName: string; taskTitle: string; workerName: string; netCents: number; attempts: number; lastError: string | null };


export default function Agency() {
  const [auth, setAuth] = useState<"loading" | "ok" | "denied">("loading");
  const [projects, setProjects] = useState<Project[]>([]);
  const [people, setPeople] = useState<Person[]>([]);
  const [subs, setSubs] = useState<Sub[]>([]);
  const [failed, setFailed] = useState<Failed[]>([]);
  const [msg, setMsg] = useState("");
  const [ok, setOk] = useState("");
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
    setOk("");
    const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
    if (!r.ok) setMsg(errorText((await r.json().catch(() => ({}))).error ?? r.status));
    await load();
    return r.ok;
  }

  async function openChannel(workerId: string, dollars: number) {
    setMsg("");
    const r = await fetch(`/api/agency/participants/${workerId}/channel`, {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ cents: Math.round(dollars * 100) }),
    });
    const b = await r.json().catch(() => ({}));
    setChan((c) => ({ ...c, [workerId]: r.ok && b.ok ? "Opening. Takes about 1 to 2 minutes." : `Failed: ${errorText(b.error ?? r.status)}` }));
  }

  async function newProject(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const f = new FormData(form);
    const ok = await post("/api/agency/projects", {
      name: f.get("name"), clientId: f.get("clientId"),
      priceCents: Math.round(Number(f.get("price")) * 100), cutBps: Math.round(Number(f.get("cut")) * 100),
      fronted: f.get("fronted") === "on", workerIds: f.getAll("workerIds"),
    });
    if (ok) { form.reset(); setOk("Project created."); }
  }

  async function newTask(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const f = new FormData(form);
    if (await post("/api/agency/tasks", { projectId: f.get("projectId"), title: f.get("title"), body: f.get("body") })) { form.reset(); setOk("Task added. Workers on that project can see it now."); }
  }

  if (auth === "loading")
    return <><AppHeader role="agency" /><main className="page wide"><p className="muted row"><span className="spinner" aria-hidden /> Loading…</p></main></>;
  if (auth === "denied")
    return (
      <><AppHeader role="agency" />
        <main className="page"><section className="card"><h1>Agency accounts only</h1><p className="muted">Log in with your agency invite code to see this page.</p><div className="row"><a className="btn" href="/login">Log in</a></div></section></main>
      </>
    );

  const clients = people.filter((p) => p.role === "client");
  const workers = people.filter((p) => p.role === "worker");
  const clientName = (id: string) => people.find((p) => p.id === id)?.name ?? id.slice(0, 8);
  const total = (k: "paidCents" | "marginCents" | "queuedCents") => projects.reduce((n, p) => n + p[k], 0);
  const failedSt = statusLabel("failed");

  return (
    <>
      <AppHeader role="agency" />
      <main className="page wide">
        <div className="spread">
          <h1>Agency dashboard</h1>
          <button className="secondary small" onClick={load}>Refresh</button>
        </div>
        {msg && <p className="notice bad toast" role="alert">{msg} <button className="secondary small" onClick={() => setMsg("")}>Dismiss</button></p>}
        {ok && <p className="notice ok toast" role="status">{ok} <button className="secondary small" onClick={() => setOk("")}>Dismiss</button></p>}

        <div style={{ display: "grid", gap: 12, gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))" }}>
          <div className="card"><span className="muted">Paid to workers</span><div className="big">{formatCents(total("paidCents"))}</div></div>
          <div className="card"><span className="muted">Margin earned</span><div className="big">{formatCents(total("marginCents"))}</div></div>
          <div className="card"><span className="muted">Waiting for offline workers</span><div className="big">{formatCents(total("queuedCents"))}</div></div>
          <div className="card"><span className="muted">Failed payouts</span><div className="big" style={failed.length ? { color: "var(--danger)" } : undefined}>{failed.length}</div></div>
        </div>

        {failed.length > 0 && (
          <section className="card">
            <h2>Failed payouts <span className={`chip ${failedSt.tone}`}>{failed.length}</span></h2>
            <div className="table-wrap">
              <table>
                <thead><tr><th>Project</th><th>Task</th><th>Worker</th><th className="num">Amount</th><th className="num">Attempts</th><th>Last error</th><th /></tr></thead>
                <tbody>
                  {failed.map((f) => (
                    <tr key={f.id}>
                      <td>{f.projectName}</td><td>{f.taskTitle}</td><td>{f.workerName}</td><td className="num">{formatCents(f.netCents)}</td><td className="num">{f.attempts}</td>
                      <td className="err">{f.lastError ?? "-"}</td>
                      <td><button className="small" onClick={() => post(`/api/agency/payouts/${f.id}/retry`)}>Retry</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        <section className="card">
          <h2>Fronted work to accept {subs.length > 0 && <span className="chip info">{subs.length}</span>}</h2>
          <span className="muted">On fronted projects you pay the worker first and bill the client later.</span>
          {subs.length ? (
            <div className="table-wrap">
              <table>
                <thead><tr><th>Project</th><th>Task</th><th>Worker</th><th>Submission</th><th className="num">Pays</th><th /></tr></thead>
                <tbody>
                  {subs.map((x) => (
                    <tr key={x.id}>
                      <td>{x.projectName}</td><td>{x.taskTitle}</td><td>{x.workerName}</td><td style={{ whiteSpace: "pre-wrap" }}>{x.content}</td><td className="num">{formatCents(x.priceCents)}</td>
                      <td><button className="small" onClick={() => post(`/api/agency/submissions/${x.id}/accept`)}>Accept and pay</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <p className="muted">Nothing waiting.</p>}
        </section>

        <section className="card">
          <h2>Projects</h2>
          <div className="table-wrap">
            <table>
              <thead>
                <tr><th>Project</th><th>Client</th><th className="num">Price</th><th className="num">Cut</th><th>Type</th><th className="num">Locked budget</th><th className="num">Paid</th><th className="num">Margin</th><th className="num">Queued</th><th className="num">Failed</th></tr>
              </thead>
              <tbody>
                {projects.map((p) => (
                  <tr key={p.id}>
                    <td><strong>{p.name}</strong></td><td>{clientName(p.clientId)}</td><td className="num">{formatCents(p.priceCents)}</td><td className="num">{p.cutBps / 100}%</td>
                    <td>{p.fronted ? <span className="chip info">Fronted</span> : <span className="chip">Client-funded</span>}</td>
                    <td className="num">{formatCents(p.lockedCents)}</td><td className="num">{formatCents(p.paidCents)}</td>
                    <td className="num">{formatCents(p.marginCents)}</td>
                    <td className="num">{formatCents(p.queuedCents)}{p.fronted && p.queuedCents > 0 && <span className="muted"> owed</span>}</td>
                    <td className="num">{p.failedPayoutIds.length ? <span className="err">{p.failedPayoutIds.length} ({formatCents(p.failedCents)})</span> : "0"}</td>
                  </tr>
                ))}
                {!projects.length && <tr><td colSpan={10} className="muted">No projects yet. Create one below.</td></tr>}
              </tbody>
            </table>
          </div>
        </section>

        <div style={{ display: "grid", gap: 16, gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", alignItems: "start" }}>
          <form onSubmit={newProject} className="card" style={{ gap: 12 }}>
            <h2>New project</h2>
            <label>Project name<input name="name" required /></label>
            <label>Client
              <select name="clientId" required>{clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
            </label>
            <div className="row" style={{ alignItems: "start" }}>
              <label style={{ flex: 1 }}>Price per task (USD)<input name="price" type="number" min={0.01} max={1000} step={0.01} placeholder="0.50" required /></label>
              <label style={{ flex: 1 }}>Agency cut (%)<input name="cut" type="number" min={0} max={50} step={0.01} defaultValue={10} required /></label>
            </div>
            <label className="check"><input name="fronted" type="checkbox" /> Fronted: the agency pays workers first</label>
            <fieldset style={{ border: 0, display: "grid", gap: 4 }}>
              <legend style={{ fontSize: 14, fontWeight: 500, marginBottom: 4 }}>Workers on this project</legend>
              {workers.map((w) => <label key={w.id} className="check"><input name="workerIds" type="checkbox" value={w.id} /> {w.name}</label>)}
            </fieldset>
            <div className="row"><button type="submit">Create project</button></div>
          </form>

          <form onSubmit={newTask} className="card" style={{ gap: 12 }}>
            <h2>New task</h2>
            <label>Project
              <select name="projectId" required>{projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
            </label>
            <label>Task title<input name="title" required /></label>
            <label>Instructions for the worker<textarea name="body" rows={4} required /></label>
            <div className="row"><button type="submit" disabled={!projects.length}>Add task</button></div>
          </form>
        </div>

        <section className="card">
          <h2>Worker payout channels</h2>
          <span className="muted">Open a channel once per worker so Oru can pay them. The amount is the most you can send before topping up.</span>
          {workers.map((w) => (
            <div key={w.id} className="spread" style={{ borderTop: "1px solid var(--line)", paddingTop: 10 }}>
              <strong>{w.name}</strong>
              <div className="row">
                <label className="check">$
                  <input type="number" min={1} max={1000} step={1} value={amt[w.id] ?? 20} onChange={(e) => setAmt({ ...amt, [w.id]: Number(e.target.value) })} style={{ width: 90 }} aria-label={`Channel amount in USD for ${w.name}`} />
                </label>
                <button className="secondary small" disabled={!((amt[w.id] ?? 20) >= 1)} onClick={() => openChannel(w.id, amt[w.id] ?? 20)}>Open channel</button>
              </div>
              {chan[w.id] && <span className={chan[w.id].startsWith("Failed") ? "err" : "muted"} style={{ flexBasis: "100%" }}>{chan[w.id]}</span>}
            </div>
          ))}
          {!workers.length && <p className="muted">No workers yet.</p>}
        </section>
      </main>
    </>
  );
}
