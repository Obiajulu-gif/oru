export type UdtScript = { code_hash: string; hash_type: "type" | "data" | "data1" | "data2"; args: string };

export type ParsedInvoice = { paymentHash: string; amountUnits: bigint; udtScript?: UdtScript; payee?: string; expiresAt?: Date };

/** "none" = the node has no payment session for this hash. */
export type PaymentStatus = "none" | "Created" | "Inflight" | "Success" | "Failed";

export const sameScript = (a: UdtScript | undefined, b: UdtScript) =>
  !!a && a.hash_type === b.hash_type && a.code_hash.toLowerCase() === b.code_hash.toLowerCase() && a.args.toLowerCase() === b.args.toLowerCase();

export interface AgencyNode {
  readonly udtScript: UdtScript; // the asset (oUSD) payouts are made in
  readonly unitsPerCent: bigint;
  createInvoice(amountCents: number, memo: string): Promise<{ invoice: string; paymentHash: string }>;
  invoiceStatus(paymentHash: string): Promise<"Open" | "Paid" | "Cancelled" | "Expired">;
  parseInvoice(invoice: string): Promise<ParsedInvoice>; // throws on an unparseable invoice
  paymentStatus(paymentHash: string): Promise<PaymentStatus>;
  payInvoice(invoice: string): Promise<{ paymentHash: string; ok: boolean; error?: string }>;
  openChannel(pubkey: string, cents: number): Promise<{ ok: boolean; error?: string }>; // agency opens a payout channel to a worker
  clientBudgetCents(clientPeerId: string): Promise<number>; // client's spendable balance in its channel to us
}
