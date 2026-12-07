export type PayoutState = "approved" | "funded" | "queued" | "paying" | "paid" | "failed";

export type PayoutEvent =
  | "client_paid"
  | "fronted"
  | "no_worker_invoice"
  | "worker_invoiced"
  | "pay_ok"
  | "pay_err"
  | "invoice_expired"
  | "node_down"
  | "retry";

type Target = PayoutState | ((attempts: number) => PayoutState);

// Key is `${from}+${event}`. `attempts` includes the current failure and only matters for pay_err.
const TABLE: Record<string, Target> = {
  "approved+client_paid": "funded",
  "approved+fronted": "funded",
  "funded+no_worker_invoice": "queued",
  "funded+worker_invoiced": "paying",
  "queued+worker_invoiced": "paying",
  "paying+pay_ok": "paid",
  "funded+pay_ok": "paid", // expired worker invoice whose payment had already settled
  "queued+pay_ok": "paid",
  "paying+pay_err": (attempts) => (attempts >= 3 ? "failed" : "queued"),
  "paying+invoice_expired": "queued",
  "paying+node_down": "queued",
  "failed+retry": "queued",
};

export function next(state: PayoutState, event: PayoutEvent, attempts: number): PayoutState {
  const target = TABLE[`${state}+${event}`];
  if (target === undefined) throw new Error(`bad transition ${state}+${event}`);
  return typeof target === "function" ? target(attempts) : target;
}
