import type { AgencyNode, ParsedInvoice, PaymentStatus, UdtScript } from "./agency-node";

type Status = "Open" | "Paid" | "Cancelled" | "Expired";
type Inv = ParsedInvoice & { invoice: string; amountCents: number; createdAt: number; status: Status };

export const FAKE_UDT: UdtScript = { code_hash: "0x" + "11".repeat(32), hash_type: "type", args: "0x" + "22".repeat(32) };
export const FAKE_AGENCY_PUBKEY = "02" + "aa".repeat(32);

/** In-memory AgencyNode for tests and ORU_FAKE_NODE=1. Only invoices it issued itself parse. */
export class FakeAgencyNode implements AgencyNode {
  readonly udtScript = FAKE_UDT;
  readonly unitsPerCent = BigInt(1);
  paid: string[] = [];
  opened: { pubkey: string; cents: number }[] = [];
  private invoices = new Map<string, Inv>(); // by paymentHash
  private payments = new Map<string, PaymentStatus>(); // by paymentHash
  private budgets = new Map<string, number>();
  private failsLeft = 0;
  private down = false;

  constructor(private opts: { autoPayAfterMs?: number } = {}) {}

  setBudget(peerId: string, cents: number) {
    this.budgets.set(peerId, cents);
  }
  markPaid(paymentHash: string) {
    this.setInvoiceStatus(paymentHash, "Paid");
  }
  setInvoiceStatus(paymentHash: string, status: Status) {
    const inv = this.invoices.get(paymentHash);
    if (!inv) throw new Error(`unknown payment hash ${paymentHash}`);
    inv.status = status;
  }
  setPaymentStatus(paymentHash: string, status: PaymentStatus) {
    this.payments.set(paymentHash, status);
  }
  failNextPayments(n: number) {
    this.failsLeft = n;
  }
  setDown(down: boolean) {
    this.down = down;
  }
  invoiceAmount(invoice: string) {
    return this.find(invoice)?.amountCents;
  }

  /** An invoice "issued by" another node (a worker's wallet). Defaults: oUSD, payee given, 1h expiry. */
  makeInvoice(o: { cents: number; payee: string; udtScript?: UdtScript; expiresAt?: Date }) {
    const paymentHash = `fake-hash-${crypto.randomUUID()}`;
    const invoice = `fake-inv-${crypto.randomUUID()}`;
    this.invoices.set(paymentHash, {
      invoice,
      paymentHash,
      amountCents: o.cents,
      amountUnits: BigInt(o.cents) * this.unitsPerCent,
      udtScript: o.udtScript ?? FAKE_UDT,
      payee: o.payee,
      expiresAt: o.expiresAt ?? new Date(Date.now() + 3600_000),
      createdAt: Date.now(),
      status: "Open",
    });
    return { invoice, paymentHash };
  }

  private find(invoice: string) {
    return [...this.invoices.values()].find((i) => i.invoice === invoice);
  }

  private async up() {
    await Promise.resolve(); // yield, so concurrent callers interleave like a real network call
    if (this.down) throw new Error("fake node is down");
  }

  async createInvoice(amountCents: number, _memo: string) {
    await this.up();
    return this.makeInvoice({ cents: amountCents, payee: FAKE_AGENCY_PUBKEY });
  }

  async invoiceStatus(paymentHash: string) {
    await this.up();
    const inv = this.invoices.get(paymentHash);
    if (!inv) return "Cancelled" as const;
    const auto = this.opts.autoPayAfterMs;
    if (auto !== undefined && inv.status === "Open" && Date.now() - inv.createdAt >= auto) inv.status = "Paid";
    return inv.status;
  }

  async parseInvoice(invoice: string): Promise<ParsedInvoice> {
    await this.up();
    const inv = this.find(invoice);
    if (!inv) throw new Error("invalid invoice");
    const { paymentHash, amountUnits, udtScript, payee, expiresAt } = inv;
    return { paymentHash, amountUnits, udtScript, payee, expiresAt };
  }

  async paymentStatus(paymentHash: string) {
    await this.up();
    return this.payments.get(paymentHash) ?? "none";
  }

  async payInvoice(invoice: string) {
    await this.up();
    const paymentHash = this.find(invoice)?.paymentHash ?? `fake-pay-${invoice}`;
    if (this.payments.get(paymentHash) === "Success") return { paymentHash, ok: true };
    if (this.failsLeft > 0) {
      this.failsLeft--;
      this.payments.set(paymentHash, "Failed");
      return { paymentHash, ok: false, error: "fake payment failure" };
    }
    this.paid.push(invoice);
    this.payments.set(paymentHash, "Success");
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
