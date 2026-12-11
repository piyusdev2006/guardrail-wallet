import { NextResponse } from "next/server";
import { readLedger } from "../../../lib/store/ledger";
import { stripeMode } from "../../../lib/stripe/client";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const l = await readLedger();
  return NextResponse.json({
    mode: stripeMode(),
    agents: l.agents,
    events: l.events.slice(0, 100),
    approvals: l.approvals.slice(0, 50),
    spts: l.spts.slice(0, 50),
    escrows: l.escrows.slice(0, 50),
    audit: l.audit.slice(0, 50),
  });
}
