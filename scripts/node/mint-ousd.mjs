// Mints the Oru test stablecoin "oUSD" (testnet xUDT, 2 decimals = cents).
// Issuer = separate key in ~/oru-node/issuer/key (fnn encrypts its own key, so the node
// wallet cannot sign here). xUDT args = issuer lock hash (owner mode).
// Usage: ORU_ISSUER_KEY=<hex privkey> node scripts/node/mint-ousd.mjs <amountCents> [toAddress]
// Prints the oUSD type script so it can go into every node's udt_whitelist.
import { ccc } from "@ckb-ccc/core";

const key = process.env.ORU_ISSUER_KEY;
if (!key) throw new Error("ORU_ISSUER_KEY not set");
const amount = BigInt(process.argv[2] ?? "0");
if (amount <= 0n) throw new Error("amountCents must be > 0");

const client = new ccc.ClientPublicTestnet();
const signer = new ccc.SignerCkbPrivateKey(client, key.startsWith("0x") ? key : `0x${key}`);
const issuer = await signer.getRecommendedAddressObj();
const to = process.argv[3]
  ? (await ccc.Address.fromString(process.argv[3], client)).script
  : issuer.script;

const type = await ccc.Script.fromKnownScript(client, ccc.KnownScript.XUdt, issuer.script.hash());

const tx = ccc.Transaction.from({
  outputs: [{ lock: to, type }],
  outputsData: [ccc.numLeToBytes(amount, 16)],
});
await tx.addCellDepsOfKnownScripts(client, ccc.KnownScript.XUdt);
// Owner mode: an input locked by the issuer must be present; completeInputsByCapacity adds one.
await tx.completeInputsByCapacity(signer);
await tx.completeFeeBy(signer);
const hash = await signer.sendTransaction(tx);

const dep = (await client.getKnownScript(ccc.KnownScript.XUdt)).cellDeps[0].cellDep;
console.log(JSON.stringify({
  tx: hash,
  amountCents: amount.toString(),
  to: ccc.Address.fromScript(to, client).toString(),
  oUSD: { code_hash: type.codeHash, hash_type: type.hashType, args: type.args },
  cell_dep: { tx_hash: dep.outPoint.txHash, index: ccc.numToHex(dep.outPoint.index), dep_type: dep.depType },
}, null, 2));
process.exit(0);
