export function splitFee(grossCents: number, cutBps: number) {
  if (!Number.isInteger(grossCents) || grossCents < 1) throw new RangeError("grossCents must be an integer >= 1");
  if (!Number.isInteger(cutBps) || cutBps < 0 || cutBps > 5000) throw new RangeError("cutBps must be an integer in 0..5000");
  const cutCents = Math.floor((grossCents * cutBps) / 10000);
  return { grossCents, cutCents, netCents: grossCents - cutCents };
}

export const formatCents = (cents: number) => `$${(cents / 100).toFixed(2)}`;
