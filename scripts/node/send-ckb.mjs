// Send testnet CKB from a key to an address (e.g. agency treasury tops up a worker's channel reserve).
// Usage: ORU_SENDER_KEY=<hex privkey> node scripts/node/send-ckb.mjs <toAddress> <ckb>
import { ccc } from "@ckb-ccc/core";

const key = process.env.ORU_SENDER_KEY;
if (!key) throw new Error("ORU_SENDER_KEY not set");
const [to, amount] = process.argv.slice(2);
if (!to || !amount) throw new Error("usage: send-ckb.mjs <toAddress> <ckb>");

const client = new ccc.ClientPublicTestnet();
const signer = new ccc.SignerCkbPrivateKey(client, key.startsWith("0x") ? key : `0x${key}`);
const lock = (await ccc.Address.fromString(to, client)).script;
const tx = ccc.Transaction.from({ outputs: [{ lock, capacity: ccc.fixedPointFrom(amount) }] });
await tx.completeInputsByCapacity(signer);
await tx.completeFeeBy(signer);
console.log(await signer.sendTransaction(tx));
process.exit(0);
