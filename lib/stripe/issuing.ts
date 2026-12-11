import { randomBytes } from "node:crypto";
import { stripeClient } from "./client";

export interface VirtualCard {
  mode: "live" | "simulated";
  cardholderId?: string;
  cardId?: string;
  last4: string;
}

/**
 * Provisions a dedicated virtual card per agent, so a breached agent can be
 * frozen at the rail level (card status = inactive) rather than relying only on
 * application logic. Sandbox also allows a spend-control limit on the card as
 * defence in depth.
 */
export async function provisionVirtualCard(agentName: string, monthlyLimitMinor: number): Promise<VirtualCard> {
  const stripe = stripeClient();
  if (!stripe) {
    return { mode: "simulated", last4: randomBytes(2).toString("hex").padEnd(4, "0").slice(0, 4) };
  }

  const cardholder = await stripe.issuing.cardholders.create({
    name: `${agentName} (AI agent)`,
    type: "company",
    status: "active",
    billing: {
      address: { line1: "354 Oyster Point Blvd", city: "South San Francisco", state: "CA", postal_code: "94080", country: "US" },
    },
    metadata: { owner: "guardrail-wallet", agent: agentName },
  });

  const card = await stripe.issuing.cards.create({
    cardholder: cardholder.id,
    currency: "usd",
    type: "virtual",
    status: "active",
    spending_controls: {
      spending_limits: [{ amount: Math.max(monthlyLimitMinor, 100), interval: "monthly" }],
      allowed_categories: [],
    },
    metadata: { owner: "guardrail-wallet", agent: agentName },
  });

  return { mode: "live", cardholderId: cardholder.id, cardId: card.id, last4: card.last4 };
}

/**
 * Simulates a merchant authorization against the agent's card.
 * Sandbox uses Stripe's test-helper endpoint, which emits the real
 * issuing_authorization.request webhook when real-time auths are enabled.
 */
export async function simulateAuthorization(args: {
  cardId?: string;
  amountMinor: number;
  merchant: string;
  description: string;
}): Promise<{ mode: "live" | "simulated"; authorizationId?: string }> {
  const stripe = stripeClient();
  if (!stripe || !args.cardId) return { mode: "simulated" };

  const auth = await stripe.rawRequest(
    "POST",
    "/v1/test_helpers/issuing/authorizations",
    {
      card: args.cardId,
      amount: args.amountMinor,
      currency: "usd",
      merchant_data: {
        name: args.merchant.slice(0, 24),
        category: "computer_software_stores",
        city: "San Francisco",
        country: "US",
      },
      metadata: { owner: "guardrail-wallet", description: args.description.slice(0, 200) },
    },
  ) as unknown as { id: string };
  return { mode: "live", authorizationId: auth.id };
}

/** Approve a pending authorization (real-time auth path). */
export async function approveAuthorization(authorizationId: string): Promise<void> {
  const stripe = stripeClient();
  if (!stripe) return;
  await stripe.rawRequest("POST", `/v1/issuing/authorizations/${authorizationId}/approve`);
}

/**
 * The hard freeze: a declined authorization is the real-world equivalent of the
 * dashboard turning red. Declining cannot be undone by the agent.
 */
export async function declineAuthorization(authorizationId: string, reason: string): Promise<void> {
  const stripe = stripeClient();
  if (!stripe) return;
  await stripe.rawRequest("POST", `/v1/issuing/authorizations/${authorizationId}/decline`, {
    decline_reason: "fraudulent",
    metadata: { guardrail_reason: reason.slice(0, 100) },
  });
}

export async function captureAuthorization(authorizationId: string): Promise<void> {
  const stripe = stripeClient();
  if (!stripe) return;
  await stripe.rawRequest("POST", `/v1/issuing/authorizations/${authorizationId}/capture`);
}

export async function freezeCard(cardId: string | undefined): Promise<void> {
  const stripe = stripeClient();
  if (!stripe || !cardId) return;
  await stripe.issuing.cards.update(cardId, { status: "inactive" });
}
