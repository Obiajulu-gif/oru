import { ccc } from "@ckb-ccc/core";
import { eq } from "drizzle-orm";
import type { Db } from "@/db/client";
import { settings } from "@/db/schema";
import { OruError } from "@/lib/payouts/service";

/**
 * Testnet faucet: sends CKB (and, for clients, oUSD) to a participant's browser wallet,
 * once per participant. One transaction signed by the oUSD issuer key (ORU_FAUCET_KEY):
 * a plain CKB cell, plus a freshly minted oUSD cell (owner-mode xUDT mint).
 * Testnet only; the key holds no mainnet value.
 */
export async function claimTestFunds(db: Db, participantId: string, address: string, ckb: number, cents: number): Promise<{ tx: string }> {
  const key = process.env.ORU_FAUCET_KEY;
  if (!key) throw new OruError("faucet_unavailable");
  if (!/^ckt1[0-9a-z]{40,}$/.test(address)) throw new OruError("invalid_input");

  // Claim the slot first so two quick clicks cannot both send.
  const slot = `faucet:${participantId}`;
  const [claimed] = await db.insert(settings).values({ key: slot, value: address }).onConflictDoNothing().returning();
  if (!claimed) throw new OruError("faucet_used");

  try {
    const client = new ccc.ClientPublicTestnet();
    const signer = new ccc.SignerCkbPrivateKey(client, key.startsWith("0x") ? key : `0x${key}`);
    const to = (await ccc.Address.fromString(address, client)).script;
    const tx = ccc.Transaction.from({ outputs: [{ lock: to, capacity: ccc.fixedPointFrom(ckb) }], outputsData: ["0x"] });
    if (cents > 0) {
      const issuer = (await signer.getRecommendedAddressObj()).script;
      const type = await ccc.Script.fromKnownScript(client, ccc.KnownScript.XUdt, issuer.hash());
      tx.addOutput({ lock: to, type }, ccc.numLeToBytes(cents, 16));
      await tx.addCellDepsOfKnownScripts(client, ccc.KnownScript.XUdt);
    }
    // Owner-mode mint needs an issuer-locked input; completeInputsByCapacity adds one.
    await tx.completeInputsByCapacity(signer);
    await tx.completeFeeBy(signer);
    return { tx: await signer.sendTransaction(tx) };
  } catch (e) {
    await db.delete(settings).where(eq(settings.key, slot)); // let them retry
    console.error("faucet", e);
    throw new OruError("faucet_failed");
  }
}
