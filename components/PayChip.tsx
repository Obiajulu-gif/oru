// Tells a worker, before they start, whether the pay for a task is already secured.
export function PayChip({ task }: { task: { budgetLocked: boolean; fronted: boolean } }) {
  if (task.fronted) return <span className="chip ok">Agency guarantees pay</span>;
  if (task.budgetLocked) return <span className="chip ok">Budget locked</span>;
  return <span className="chip wait">Waiting for client budget</span>;
}
