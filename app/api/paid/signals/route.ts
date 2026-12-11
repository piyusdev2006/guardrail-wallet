import { NextResponse } from "next/server";
import { verifyReceipt, newReceipt, receiptToToken } from "@/lib/payment/receipt";
import { nonceStore } from "@/lib/payment/nonceStore";
import { createPaymentIntent } from "@/lib/payment/paymentIntent";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Paid API / MCP server endpoint.
 *
 * Returns HTTP 402 Payment Required when the caller presents no valid
 * X-Payment-Receipt JWT. When a valid, unexpired, single-use receipt is
 * presented, returns the premium response.
 *
 * Challenge headers:
 *   X-Payment-Amount:   <cents>
 *   X-Payment-Currency: usd
 *   X-Payment-Gateway:  <AgentShield pay URL>
 */
const PAYMENT_AMOUNT_MINOR = 500; // $5.00 per call
const CURRENCY = "usd";
const GATEWAY_URL =
  process.env.AGENTSHIELD_GATEWAY_URL ?? "http://localhost:3000/api/gateway/pay";

export async function GET(request: Request) {
  const receipt = request.headers.get("x-payment-receipt");

  // No receipt at all -> issue the 402 challenge
  if (!receipt) {
    return new NextResponse(
      JSON.stringify({
        error: "payment_required",
        message: "Present a signed X-Payment-Receipt JWT to unlock this endpoint.",
        amountMinor: PAYMENT_AMOUNT_MINOR,
        currency: CURRENCY,
        gateway: GATEWAY_URL,
      }),
      {
        status: 402,
        headers: {
          "content-type": "application/json",
          "X-Payment-Amount": String(PAYMENT_AMOUNT_MINOR),
          "X-Payment-Currency": CURRENCY,
          "X-Payment-Gateway": GATEWAY_URL,
        },
      }
    );
  }

  // Verify the receipt cryptographically
  const payload = verifyReceipt(receipt);
  if (!payload) {
    return new NextResponse(
      JSON.stringify({ error: "invalid_receipt", message: "Receipt signature or expiry is invalid." }),
      {
        status: 402,
        headers: {
          "content-type": "application/json",
          "X-Payment-Amount": String(PAYMENT_AMOUNT_MINOR),
          "X-Payment-Currency": CURRENCY,
          "X-Payment-Gateway": GATEWAY_URL,
        },
      }
    );
  }

  // Receipt must cover the required amount
  if (payload.amountMinor < PAYMENT_AMOUNT_MINOR) {
    return new NextResponse(
      JSON.stringify({
        error: "insufficient_amount",
        message: `Receipt covers ${(payload.amountMinor / 100).toFixed(2)} but ${(PAYMENT_AMOUNT_MINOR / 100).toFixed(2)} is required.`,
      }),
      {
        status: 402,
        headers: {
          "content-type": "application/json",
          "X-Payment-Amount": String(PAYMENT_AMOUNT_MINOR),
          "X-Payment-Currency": CURRENCY,
          "X-Payment-Gateway": GATEWAY_URL,
        },
      }
    );
  }

  // Single-use nonce redemption - replay prevention
  if (!nonceStore.markUsed(payload.jti)) {
    return new NextResponse(
      JSON.stringify({ error: "receipt_redeemed", message: "This receipt has already been consumed." }),
      { status: 402, headers: { "content-type": "application/json" } }
    );
  }

  // Premium response unlocked
  return NextResponse.json({
    ok: true,
    data: {
      signals: [
        { pair: "BTC/USD", price: 109342.5, ts: Date.now() },
        { pair: "ETH/USD", price: 3842.1, ts: Date.now() },
        { pair: "SOL/USD", price: 214.7, ts: Date.now() },
      ],
      source: "alpha-market-signals",
      unlockedBy: payload.agentId,
      receiptJti: payload.jti,
    },
  });
}
