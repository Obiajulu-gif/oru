import type { AgencyNode } from "@/lib/agency-node";
import { FakeAgencyNode } from "@/lib/fake-agency-node";
import { createFnnAgencyNode } from "@/lib/fnn-agency-node";
import { db } from "@/db/client";
import { getNodeHost } from "@/lib/node-host";

let override: AgencyNode | undefined;
let fake: FakeAgencyNode | undefined;
let real: AgencyNode | undefined;

export function setAgencyNodeForTests(node: AgencyNode | undefined) {
  override = node;
}

export function getAgencyNode(): AgencyNode {
  if (override) return override;
  if (process.env.ORU_FAKE_NODE === "1") return (fake ??= new FakeAgencyNode({ autoPayAfterMs: 2000 }));
  const { FNN_RPC_URL, ORU_UDT_CODE_HASH, ORU_UDT_ARGS, ORU_UDT_UNITS_PER_CENT, FNN_RPC_TOKEN } = process.env;
  if (FNN_RPC_URL) {
    if (!ORU_UDT_CODE_HASH || !ORU_UDT_ARGS) throw new Error("ORU_UDT_CODE_HASH and ORU_UDT_ARGS are required with FNN_RPC_URL");
    const units = ORU_UDT_UNITS_PER_CENT ?? "1";
    if (!/^[1-9]\d*$/.test(units)) throw new Error("ORU_UDT_UNITS_PER_CENT must be a positive integer");
    return (real ??= createFnnAgencyNode({
      // "gateway": the node sits behind a tunnel whose host it registers at runtime (see scripts/node/gateway.mjs).
      rpcUrl:
        FNN_RPC_URL === "gateway"
          ? async () => {
              const host = await getNodeHost(db);
              if (!host) throw new Error("agency node offline");
              return `https://${host}/rpc`;
            }
          : FNN_RPC_URL,
      udtTypeScript: { code_hash: ORU_UDT_CODE_HASH, hash_type: "type", args: ORU_UDT_ARGS },
      unitsPerCent: BigInt(units),
      rpcToken: FNN_RPC_TOKEN,
    }));
  }
  throw new Error("Agency node not configured");
}
