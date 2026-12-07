export interface AgencyNode {
  createInvoice(amountCents: number, memo: string): Promise<{ invoice: string; paymentHash: string }>;
  invoiceStatus(paymentHash: string): Promise<"Open" | "Paid" | "Cancelled" | "Expired">;
  payInvoice(invoice: string): Promise<{ paymentHash: string; ok: boolean; error?: string }>;
  openChannel(pubkey: string, cents: number): Promise<{ ok: boolean; error?: string }>; // agency opens a payout channel to a worker
  clientBudgetCents(clientPeerId: string): Promise<number>; // client's spendable balance in its channel to us
}
