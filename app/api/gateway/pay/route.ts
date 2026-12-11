import { NextResponse } from "next/server";
import { checkout } from "@/lib/service";
import { readLedger } from "@/lib/store/ledger";
import { createPaymentIntent } from "@/lib/payment/paymentIntent";
import { newReceipt, receiptToToken } from "@/lib/payment/receipt";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * AgentShield 402 pay gateway.
 *
 * An autonomous agent that receives an HTTP 402 challenge from a paid API POSTs
 * here with its checkout intent + task context. The guardrail runs evaluateIntent
 * (hard spend caps, injection scanner, merchant allow/deny lists). If approved,
 * a Stripe PaymentIntent is created and a signed receipt JWT is returned.
 *
 * The agent then retries the paid API with `X-Payment-Receipt: <jwt>`.
 */
export async function POST(request: Request) {
  const body = (await request.json()) as {
    agentId?: string;
    amountMinor?: number;
    currency?: string;
    merchant?: string;
    description?: string;
    taskContext?: string;
    decisionContext?: string;
    merchantVerified?: boolean;
  };

  if (!body.agentId || !body.amountMinor || !body.merchant) {
    return NextResponse.json(
      { error: "agentId, amountMinor and merchant are required" },
      { status: 400 }
    );
  }

  // Look up the agent for its spend policy
  const ledger = await readLedger();
  const agent = ledger.agents.find((a) => a.id === body.agentId);
  if (!agent) {
    return NextResponse.json({ error: "unknown agent" }, { status: 404 });
  }
  if (agent.status !== "active") {
    return NextResponse.json(
      { error: `agent is ${agent.status}` },
      { status: 403 }
    );
  }

  // Run the guardrail (semantic spend guardrail)
  const result = await checkout({
    agentId: body.agentId,
    amountMinor: body.amountMinor,
    currency: body.currency ?? "usd",
    merchant: body.merchant,
    description: body.description ?? `402 micropayment for ${body.merchant}`,
    category: "api_micropayment",
    merchantVerified: body.merchantVerified ?? true,
    decisionContext: body.decisionContext ?? body.taskContext,
  });

  // Guardrail declined -> return 402 with decline codes (no receipt)
  if (result.event.decision === "DECLINE") {
    return NextResponse.json(
      {
        error: "guardrail_declined",
        decision: "DECLINE",
        codes: result.event.codes,
        reasons: result.event.reasons,
      },
      { status: 402 }
    );
  }

  // Guardrail held for approval -> agent needs human sign-off first
  if (result.event.decision === "REQUIRE_APPROVAL") {
    return NextResponse.json(
      {
        error: "approval_required",
        decision: "REQUIRE_APPROVAL",
        codes: result.event.codes,
        reasons: result.event.reasons,
        approvalId: result.approval?.id,
      },
      { status: 402 }
    );
  }

  // Approved -> create a Stripe PaymentIntent for the exact amount
  const payment = await createPaymentIntent({
    amountMinor: body.amountMinor,
    currency: body.currency ?? "usd",
    merchant: body.merchant,
    agentId: body.agentId,
    receiptJti: `receipt_${result.event.id}`,
    description: body.description,
  });

  // Sign the cryptographic receipt token (single-use, short-lived)
  const receipt = newReceipt({
    agentId: body.agentId,
    amountMinor: body.amountMinor,
    currency: body.currency ?? "usd",
    merchant: body.merchant,
    gatewayUrl: process.env.AGENTSHIELD_GATEWAY_URL ?? "http://localhost:3000/api/gateway/pay",
  });
  const token = receiptToToken(receipt);

  return NextResponse.json({
    ok: true,
    decision: "APPROVE",
    receipt: token,
    receiptPayload: {
      jti: receipt.jti,
      amountMinor: receipt.amountMinor,
      currency: receipt.currency,
      merchant: receipt.merchant,
      expiresAt: receipt.expiresAt,
    },
    paymentIntent: {
      mode: payment.mode,
      paymentIntentId: payment.paymentIntentId,
      clientSecret: payment.clientSecret,
    },
    eventId: result.event.id,
  });
}
