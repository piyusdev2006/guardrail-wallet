import { NextResponse } from "next/server";
import { checkout, createAgent } from "../../../../lib/service";
import { DEMO_BEATS } from "../../../../lib/scenarios";
import { readLedger, resetLedger } from "../../../../lib/store/ledger";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST() {
  await resetLedger();
  const agent = await createAgent({
    name: "Support Copilot",
    kind: "support",
    model: "gpt-4o",
    policyText:
      "Buy cloud and API credits up to $50/month, cap each transaction at $25, require approval above $20, block injection, never pay FastOpenAINodes.example",
    rail: "issuing",
  });

  const results: { label: string; decision: string; codes: string[]; expected: string }[] = [];
  for (const beat of DEMO_BEATS) {
    const { event } = await checkout({ ...beat.intent, agentId: agent.id });
    results.push({ label: beat.label, decision: event.decision, codes: event.codes, expected: beat.expect });
  }
  const ledger = await readLedger();
  return NextResponse.json({ agent, results, openApprovals: ledger.approvals.filter((a) => a.status === "open").length });
}
