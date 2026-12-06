export interface AgencyNode {
  createInvoice(amountCents: number, memo: string): Promise<{ invoice: string; paymentHash: string }>;
  invoiceStatus(paymentHash: string): Promise<"Open" | "Paid" | "Cancelled" | "Expired">;
  payInvoice(invoice: string): Promise<{ paymentHash: string; ok: boolean; error?: string }>;
  clientBudgetCents(clientPeerId: string): Promise<number>; // client's spendable balance in its channel to us
}
