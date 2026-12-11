import { stripeClient, stripeMode } from "../stripe/client";

/**
 * Creates a Stripe PaymentIntent for an HTTP 402 micropayment.
 *
 * Simulated mode returns a fake payment intent id so the full 402 loop works
 * without a Stripe key. Live mode creates a real test-mode PaymentIntent.
 */
export async function createPaymentIntent(args: {
  amountMinor: number;
  currency: string;
  merchant: string;
  agentId: string;
  receiptJti: string;
  description?: string;
}): Promise<{
  mode: "live" | "simulated";
  paymentIntentId: string;
  clientSecret?: string;
}> {
  const stripe = stripeClient();
  if (!stripe) {
    return {
      mode: "simulated",
      paymentIntentId: `pi_402_sim_${Date.now()}`,
    };
  }

  const pi = await stripe.paymentIntents.create({
    amount: args.amountMinor,
    currency: args.currency,
    automatic_payment_methods: { enabled: true },
    metadata: {
      agent: args.agentId,
      receipt_jti: args.receiptJti,
      merchant: args.merchant.slice(0, 100),
      purpose: "agent_402_micropayment",
      ...(args.description ? { description: args.description.slice(0, 200) } : {}),
    },
  });

  return {
    mode: "live",
    paymentIntentId: pi.id,
    clientSecret: pi.client_secret ?? undefined,
  };
}

export function paymentIntentMode(): "live" | "simulated" {
  return stripeMode();
}
