import type { AgencyNode } from "./agency-node";

type Inv = { invoice: string; amountCents: number; createdAt: number; paid: boolean };

/** In-memory AgencyNode for tests and ORU_FAKE_NODE=1. */
export class FakeAgencyNode implements AgencyNode {
  paid: string[] = [];
  opened: { pubkey: string; cents: number }[] = [];
  private invoices = new Map<string, Inv>(); // by paymentHash
  private budgets = new Map<string, number>();
  private failsLeft = 0;
  private down = false;

  constructor(private opts: { autoPayAfterMs?: number } = {}) {}

  setBudget(peerId: string, cents: number) {
    this.budgets.set(peerId, cents);
  }
  markPaid(paymentHash: string) {
    const inv = this.invoices.get(paymentHash);
    if (!inv) throw new Error(`unknown payment hash ${paymentHash}`);
    inv.paid = true;
  }
  failNextPayments(n: number) {
    this.failsLeft = n;
  }
  setDown(down: boolean) {
    this.down = down;
  }
  invoiceAmount(invoice: string) {
    return [...this.invoices.values()].find((i) => i.invoice === invoice)?.amountCents;
  }

  private async up() {
    await Promise.resolve(); // yield, so concurrent callers interleave like a real network call
    if (this.down) throw new Error("fake node is down");
  }

  async createInvoice(amountCents: number, _memo: string) {
    await this.up();
    const paymentHash = `fake-hash-${crypto.randomUUID()}`;
    const invoice = `fake-inv-${crypto.randomUUID()}`;
    this.invoices.set(paymentHash, { invoice, amountCents, createdAt: Date.now(), paid: false });
    return { invoice, paymentHash };
  }

  async invoiceStatus(paymentHash: string) {
    await this.up();
    const inv = this.invoices.get(paymentHash);
    if (!inv) return "Cancelled" as const;
    const auto = this.opts.autoPayAfterMs;
    if (auto !== undefined && Date.now() - inv.createdAt >= auto) inv.paid = true;
    return inv.paid ? ("Paid" as const) : ("Open" as const);
  }

  async payInvoice(invoice: string) {
    await this.up();
    const paymentHash = `fake-pay-${invoice}`;
    if (this.failsLeft > 0) {
      this.failsLeft--;
      return { paymentHash, ok: false, error: "fake payment failure" };
    }
    this.paid.push(invoice);
    return { paymentHash, ok: true };
  }

  async openChannel(pubkey: string, cents: number) {
    await this.up();
    this.opened.push({ pubkey, cents });
    return { ok: true };
  }

  async clientBudgetCents(clientPeerId: string) {
    await this.up();
    return this.budgets.get(clientPeerId) ?? 0;
  }
}
