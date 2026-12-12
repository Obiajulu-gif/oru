// Plain-language labels for submission/payout states, shared by client and agency screens.
type Tone = "ok" | "wait" | "bad" | "info";
const LABELS: Record<string, [string, Tone]> = {
  submitted: ["Waiting for review", "info"],
  rejected: ["Rejected", "bad"],
  approved: ["Approved, payment not sent", "wait"],
  funded: ["Paid by client, sending to worker", "wait"],
  queued: ["Worker offline, will pay when back", "wait"],
  paying: ["Paying worker", "wait"],
  paid: ["Worker paid", "ok"],
  failed: ["Payout failed", "bad"],
};

export function statusLabel(state: string): { label: string; tone: Tone } {
  const [label, tone] = LABELS[state] ?? [state, "info"];
  return { label, tone };
}

// Server error codes -> sentences a person can act on.
const ERRORS: Record<string, string> = {
  unauthenticated: "Your session ended. Log in again.",
  forbidden: "This account cannot do that.",
  not_found: "That item no longer exists. Refresh the page.",
  top_up_budget: "Not enough budget. Top up your budget first.",
  invalid_input: "Some fields are missing or out of range. Check them and try again.",
  not_submitted: "This work was already reviewed.",
  not_failed: "This payout is no longer failed. Refresh the page.",
  project_is_fronted: "This project is fronted. The agency accepts its work.",
  project_not_fronted: "This project is not fronted. The client reviews its work.",
  invalid_invoice: "The payment request was not valid. Try again.",
  cannot_attach_invoice: "The payment request was not valid. Try again.",
  faucet_used: "Test funds were already sent to this account.",
  faucet_unavailable: "Test funds are not available on this site.",
  faucet_failed: "Could not send test funds. Try again in a minute.",
};
export function errorText(code: unknown): string {
  const c = String(code ?? "");
  return ERRORS[c] ?? (c ? `Something went wrong (${c}).` : "Something went wrong. Try again.");
}
