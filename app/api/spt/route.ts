import { NextResponse } from "next/server";
import { readLedger } from "../../../lib/store/ledger";
import { issueSpt } from "../../../lib/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Pre-authorise one scoped spend: the agent gets a token, never the card. */
export async function POST(request: Request) {
  const body = (await request.json()) as {
    agentId?: string;
    amountMinor?: number;
    merchant?: string;
    description?: string;
  };
  if (!body.agentId || !body.amountMinor || !body.merchant) {
    return NextResponse.json({ error: "agentId, amountMinor and merchant are required" }, { status: 400 });
  }
  const ledger = await readLedger();
  const agent = ledger.agents.find((a) => a.id === body.agentId);
  if (!agent) return NextResponse.json({ error: "agent not found" }, { status: 404 });
  const spt = await issueSpt(agent, {
    agentId: agent.id,
    amountMinor: body.amountMinor,
    currency: "usd",
    merchant: body.merchant,
    description: body.description ?? "",
  });
  return NextResponse.json({ spt }, { status: 201 });
}
