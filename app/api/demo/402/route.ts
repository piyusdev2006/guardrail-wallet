import { NextResponse } from "next/server";
import { createAgent } from "@/lib/service";
import { resetLedger } from "@/lib/store/ledger";
import { verifyReceipt } from "@/lib/payment/receipt";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Demonstrates the complete HTTP 402 autonomous agent loop:
 *
 *   1. Agent calls paid API without a receipt -> receives HTTP 402 challenge
 *   2. Agent parses the challenge, POSTs intent to /api/gateway/pay
 *   3. Guardrail evaluates, Stripe PaymentIntent is created, receipt JWT is signed
 *   4. Agent retries paid API with X-Payment-Receipt -> receives premium data
 */
export async function POST() {
  await resetLedger();

  const agent = await createAgent({
    name: "Autonomous Research Agent",
    kind: "research",
    model: "gpt-4o",
    policyText:
      "Buy API credits up to $50/month, cap each transaction at $25, require approval above $20, block injection",
    rail: "issuing",
  });

  const baseUrl = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";

  // --- Step 1: call paid API without a receipt -> expect 402 ---
  const step1 = await fetch(`${baseUrl}/api/paid/signals`, {
    headers: { accept: "application/json" },
  });
  const step1Body = await step1.text();
  let step1Json: any = null;
  try { step1Json = JSON.parse(step1Body); } catch {}

  // --- Step 2: call AgentShield pay gateway -> expect signed receipt ---
  const amountMinor = 500; // $5.00 from the 402 challenge
  const step2 = await fetch(`${baseUrl}/api/gateway/pay`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      agentId: agent.id,
      amountMinor,
      currency: "usd",
      merchant: "Alpha Market Signals",
      description: "Premium market signals API call",
      decisionContext: "Pricing page: $5 per signals feed",
      merchantVerified: true,
    }),
  });
  const step2Json: any = await step2.json();

  // --- Step 3: retry paid API with the signed receipt -> expect 200 + data ---
  let step3: any = null;
  let step3Status = 0;
  if (step2Json.ok && step2Json.receipt) {
    const step3Resp = await fetch(`${baseUrl}/api/paid/signals`, {
      headers: {
        accept: "application/json",
        "x-payment-receipt": step2Json.receipt,
      },
    });
    step3Status = step3Resp.status;
    step3 = await step3Resp.json();
  }

  // Verify the receipt cryptographically one more time (defense in depth)
  let receiptVerified = false;
  if (step2Json.receipt) {
    const payload = verifyReceipt(step2Json.receipt);
    receiptVerified = !!payload && payload.jti === step2Json.receiptPayload?.jti;
  }

  return NextResponse.json({
    agent: { id: agent.id, name: agent.name, policy: agent.policyText },
    step1_no_receipt: {
      status: step1.status,
      headers: {
        "X-Payment-Amount": step1.headers.get("X-Payment-Amount"),
        "X-Payment-Currency": step1.headers.get("X-Payment-Currency"),
        "X-Payment-Gateway": step1.headers.get("X-Payment-Gateway"),
      },
      body: step1Json,
    },
    step2_gateway_pay: {
      status: step2.status,
      decision: step2Json.decision,
      receiptIssued: !!step2Json.receipt,
      paymentIntentId: step2Json.paymentIntent?.paymentIntentId,
      mode: step2Json.paymentIntent?.mode,
    },
    step3_retry_with_receipt: {
      status: step3Status,
      data: step3,
    },
    receiptCryptographicVerify: receiptVerified,
    loopComplete:
      step1.status === 402 &&
      step2.status === 200 &&
      step3Status === 200 &&
      receiptVerified,
  });
}
