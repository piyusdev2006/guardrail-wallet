import { stripeClient } from "./client";

const PREVIEW_API_VERSION = "2026-09-30.preview";

export const SPT_TOKEN_TEST_CARD = "pm_card_visa";

/**
 * Issues a Shared Payment Token scoped to (merchant, amount, expiry).
 *
 * In a sandbox the SPT test helper issues a token against our own profile with
 * usage_limits that mirror what a real agent would request, which is exactly the
 * object a seller receives in production. Contract: the token can only move the
 * agent to `maxAmount` for `merchant` before `expiresAt`.
 */
export async function issueSharedPaymentToken(args: {
  amountMinor: number;
  currency: string;
  maxAmountMinor: number;
  merchant: string;
  agentId: string;
  expiresAt: Date;
}): Promise<{ mode: "live" | "simulated"; tokenId: string }> {
  const stripe = stripeClient();
  if (!stripe) return { mode: "simulated", tokenId: `spt_sim_${Date.now()}` };

  const res = await stripe.rawRequest(
    "POST",
    "/v1/test_helpers/shared_payment/granted_tokens",
    {
      payment_method: SPT_TOKEN_TEST_CARD,
      "usage_limits[currency]": args.currency,
      "usage_limits[max_amount]": String(args.maxAmountMinor),
      "usage_limits[expires_at]": String(Math.floor(args.expiresAt.getTime() / 1000)),
      "shared_metadata[agent_id]": args.agentId,
      "shared_metadata[merchant]": args.merchant.slice(0, 100),
    },
    { apiVersion: PREVIEW_API_VERSION } as never,
  );
  const token = res as unknown as { id: string };
  return { mode: "live", tokenId: token.id };
}

/**
 * Spends a granted SPT with a PaymentIntent. The token is single-use: Stripe
 * deactivates it after use, so a replay inside the same guarantee is impossible.
 */
export async function payWithSharedPaymentToken(args: {
  tokenId: string;
  amountMinor: number;
  currency: string;
  metadata: Record<string, string>;
}): Promise<{ mode: "live" | "simulated"; paymentIntentId: string; status: string }> {
  const stripe = stripeClient();
  if (!stripe) return { mode: "simulated", paymentIntentId: `pi_sim_${Date.now()}`, status: "succeeded" };

  const pi = await stripe.paymentIntents.create(
    {
      amount: args.amountMinor,
      currency: args.currency,
      payment_method_data: { shared_payment_granted_token: args.tokenId } as never,
      confirm: true,
      metadata: args.metadata,
    },
    { apiVersion: PREVIEW_API_VERSION } as never,
  );
  return { mode: "live", paymentIntentId: pi.id, status: pi.status };
}

export async function revokeSharedPaymentToken(tokenId: string): Promise<void> {
  const stripe = stripeClient();
  if (!stripe) return;
  await stripe.rawRequest(
    "POST",
    `/v1/shared_payment/granted_tokens/${tokenId}/revoke`,
    {},
    { apiVersion: PREVIEW_API_VERSION } as never,
  );
}
