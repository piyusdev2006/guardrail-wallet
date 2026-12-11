import Stripe from "stripe";

let cached: Stripe | null = null;

/**
 * Returns a Stripe client, or null when no test key is configured.
 * Every calling adapter treats null as "run in simulated mode", so the whole
 * product works offline for judges without a Stripe account.
 */
export function stripeClient(): Stripe | null {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key || !key.startsWith("sk_test_")) return null;
  if (!cached) cached = new Stripe(key, { appInfo: { name: "guardrail-wallet", version: "0.1.0" } });
  return cached;
}

export function stripeMode(): "live" | "simulated" {
  return process.env.LIVE_STRIPE === "true" && stripeClient() !== null ? "live" : "simulated";
}
