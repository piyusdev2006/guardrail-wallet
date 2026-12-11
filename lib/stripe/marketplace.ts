import { stripeClient } from "./client";

/**
 * "Verify-before-capture" escrow: authorise now with manual capture, run the
 * judge, then capture (pay seller) or cancel (release hold). Taken straight from
 * the Escrow-for-Agents track and exposed as a tool the guardrail wallet calls.
 */
export async function createEscrow(args: {
  amountMinor: number;
  currency: string;
  merchant: string;
  task: string;
  agentId: string;
}): Promise<{ mode: "live" | "simulated"; paymentIntentId: string }> {
  const stripe = stripeClient();
  if (!stripe) return { mode: "simulated", paymentIntentId: `pi_escrow_sim_${Date.now()}` };

  const pi = await stripe.paymentIntents.create({
    amount: args.amountMinor,
    currency: args.currency,
    capture_method: "manual",
    payment_method: "pm_card_visa",
    confirm: true,
    metadata: { agent: args.agentId, merchant: args.merchant, task: args.task.slice(0, 200) },
  });
  return { mode: "live", paymentIntentId: pi.id };
}

export async function settleEscrow(paymentIntentId: string, capture: boolean): Promise<void> {
  const stripe = stripeClient();
  if (!stripe || paymentIntentId.includes("_sim_")) return;
  if (capture) await stripe.paymentIntents.capture(paymentIntentId);
  else await stripe.paymentIntents.cancel(paymentIntentId, { cancellation_reason: "fraudulent" });
}
