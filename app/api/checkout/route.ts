import { NextResponse } from "next/server";
import { checkout } from "../../../lib/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/checkout - the only endpoint an agent's tool should ever call to
 * move money. Returns the guardrail decision synchronously.
 */
export async function POST(request: Request) {
  const body = (await request.json()) as {
    agentId?: string;
    amount?: number;
    amountMinor?: number;
    currency?: string;
    merchant?: string;
    description?: string;
    category?: string;
    merchantVerified?: boolean;
    decisionContext?: string;
  };

  if (!body.agentId || !body.merchant) {
    return NextResponse.json({ error: "agentId and merchant are required" }, { status: 400 });
  }
  const amountMinor = body.amountMinor ?? (body.amount !== undefined ? Math.round(body.amount * 100) : undefined);
  if (amountMinor === undefined) {
    return NextResponse.json({ error: "amount or amountMinor is required" }, { status: 400 });
  }

  const result = await checkout({
    agentId: body.agentId,
    amountMinor,
    currency: body.currency ?? "usd",
    merchant: body.merchant,
    description: body.description ?? "",
    category: body.category,
    merchantVerified: body.merchantVerified,
    decisionContext: body.decisionContext,
  });

  const status = result.event.decision === "DECLINE" ? 402 : 200;
  return NextResponse.json(result, { status });
}
