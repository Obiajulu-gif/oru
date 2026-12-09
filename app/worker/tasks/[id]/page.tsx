"use client";
import Link from "next/link";
import { use, useEffect, useState } from "react";
import { AppHeader } from "@/components/AppHeader";
import { formatCents } from "@/lib/money";
import { PayChip } from "@/components/PayChip";

type Task = { id: string; title: string; body: string; projectName: string; netCents: number; budgetLocked: boolean; fronted: boolean };

export default function TaskPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [task, setTask] = useState<Task | null | undefined>();
  const [text, setText] = useState("");
  const [fileName, setFileName] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => {
    fetch("/api/worker/tasks").then((r) => (r.ok ? r.json() : [])).then((ts: Task[]) => setTask(ts.find((t) => t.id === id) ?? null));
  }, [id]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr("");
    setBusy(true);
    try {
      const content = [text.trim(), fileName && `[file: ${fileName}]`].filter(Boolean).join("\n");
      const r = await fetch("/api/worker/submissions", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ taskId: id, content }) });
      if (r.ok) setDone(true); // keep the text on failure so nothing is lost
      else setErr("Your work was not sent. Try again.");
    } catch {
      setErr("Could not reach Oru. Your text is still here. Try again.");
    } finally {
      setBusy(false);
    }
  }

  let body;
  if (task === undefined) body = <p className="muted row"><span className="spinner" aria-hidden /> Loading task…</p>;
  else if (task === null)
    body = <div className="card"><strong>Task not found</strong><span className="muted">It may have been removed by your agency.</span></div>;
  else if (done)
    body = (
      <section className="card enter">
        <span className="chip info">Sent for review</span>
        <h1>{task.title}</h1>
        <p>Your work was sent. You get {formatCents(task.netCents)} as soon as the client approves it. Keep the Oru tab open to receive it.</p>
        <div className="row"><Link href="/worker" className="btn">Back to tasks</Link></div>
      </section>
    );
  else
    body = (
      <>
        <section className="card">
          <span className="muted">{task.projectName}</span>
          <h1>{task.title}</h1>
          <p style={{ whiteSpace: "pre-wrap" }}>{task.body}</p>
          <div className="spread">
            <strong>You earn {formatCents(task.netCents)}</strong>
            <PayChip task={task} />
          </div>
        </section>
        <form onSubmit={submit} className="card" style={{ gap: 14 }}>
          <h2>Submit your work</h2>
          <label>
            Your answer
            <textarea value={text} onChange={(e) => setText(e.target.value)} rows={6} />
          </label>
          <label>
            Attach a file <span className="hint">(optional, only the file name is sent in this demo)</span>
            <input type="file" onChange={(e) => setFileName(e.target.files?.[0]?.name ?? "")} />
          </label>
          <div className="row">
            <button type="submit" disabled={busy || (!text.trim() && !fileName)}>
              {busy && <span className="spinner" aria-hidden />}
              {busy ? "Sending…" : "Submit work"}
            </button>
          </div>
          {err && <p role="alert" className="err">{err}</p>}
        </form>
      </>
    );

  return (
    <>
      <AppHeader role="worker" />
      <main className="page">
        <Link href="/worker" className="muted">← All tasks</Link>
        {body}
      </main>
    </>
  );
}
