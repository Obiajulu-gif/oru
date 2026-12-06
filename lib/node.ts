import type { AgencyNode } from "@/lib/agency-node";
import { FakeAgencyNode } from "@/lib/fake-agency-node";

let override: AgencyNode | undefined;
let fake: FakeAgencyNode | undefined;

export function setAgencyNodeForTests(node: AgencyNode | undefined) {
  override = node;
}

export function getAgencyNode(): AgencyNode {
  if (override) return override;
  if (process.env.ORU_FAKE_NODE === "1") return (fake ??= new FakeAgencyNode({ autoPayAfterMs: 2000 }));
  throw new Error("Agency node not configured"); // real fnn adapter plugs in here
}
