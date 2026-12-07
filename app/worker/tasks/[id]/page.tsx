"use client";
import Link from "next/link";
import { use, useEffect, useState } from "react";
import { formatCents } from "@/lib/money";
import s from "../../worker.module.css";

type Task = { id: string; title: string; body: string; netCents: number };

export default function TaskPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [task, setTask] = useState<Task | null | undefined>();
  const [text, setText] = useState("");
  const [fileName, setFileName] = useState("");
  const [msg, setMsg] = useState("");

  useEffect(() => {
    fetch("/api/worker/tasks").then((r) => (r.ok ? r.json() : [])).then((ts: Task[]) => setTask(ts.find((t) => t.id === id) ?? null));
  }, [id]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const content = [text.trim(), fileName && `[file: ${fileName}]`].filter(Boolean).join("\n");
    const r = await fetch("/api/worker/submissions", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ taskId: id, content }) });
    setMsg(r.ok ? "Submitted. You are paid after the client approves." : "Could not submit");
    if (r.ok) { setText(""); setFileName(""); }
  }

  if (task === undefined) return <main className={s.main}><p>Loading…</p></main>;
  if (task === null) return <main className={s.main}><p>Task not found. <Link href="/worker">Back</Link></p></main>;
  return (
    <main className={s.main}>
      <Link href="/worker">← Tasks</Link>
      <h1>{task.title}</h1>
      <p>{task.body}</p>
      <p className={s.muted}>You earn {formatCents(task.netCents)}</p>
      <form onSubmit={submit} style={{ display: "grid", gap: 8 }}>
        <label>
          Your work
          <textarea value={text} onChange={(e) => setText(e.target.value)} rows={6} style={{ display: "block", width: "100%" }} />
        </label>
        <label>
          Attach file
          <input type="file" onChange={(e) => setFileName(e.target.files?.[0]?.name ?? "")} style={{ display: "block" }} />
        </label>
        <p className={s.muted}>Mocked (roadmap): task tool</p>
        <button type="submit" disabled={!text.trim() && !fileName}>Submit work</button>
        {msg && <p role="status">{msg}</p>}
      </form>
    </main>
  );
}
