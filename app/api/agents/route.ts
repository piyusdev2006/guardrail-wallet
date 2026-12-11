import { NextResponse } from "next/server";
import { readLedger } from "../../../lib/store/ledger";
import { createAgent } from "../../../lib/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const ledger = await readLedger();
  return NextResponse.json({ agents: ledger.agents });
}

export async function POST(request: Request) {
  const body = (await request.json()) as {
    name?: string;
    kind?: "support" | "research" | "procurement" | "ops";
    model?: string;
    policyText?: string;
    rail?: "issuing" | "shared_payment_token" | "direct_charge";
  };
  if (!body.name || !body.policyText) {
    return NextResponse.json({ error: "name and policyText are required" }, { status: 400 });
  }
  const agent = await createAgent({
    name: body.name,
    kind: body.kind ?? "support",
    model: body.model ?? "gpt-4o",
    policyText: body.policyText,
    rail: body.rail,
  });
  return NextResponse.json({ agent }, { status: 201 });
}
