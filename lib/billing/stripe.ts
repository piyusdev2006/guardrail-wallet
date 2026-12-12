/**
 * Stripe Billing for Guardrail Wallet service itself.
 * Handles subscription plans for multi-tenant users.
 */

import Stripe from "stripe";

export const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!, {
  apiVersion: "2025-02-24.acacia" as any,
});

export interface SubscriptionPlan {
  id: string;
  name: string;
  price: number;
  currency: string;
  interval: string;
  agentsLimit: number;
  monthlyTransactions: number;
  stripePriceId?: string;
  features: string[];
}

export const SUBSCRIPTION_PLANS: Record<string, SubscriptionPlan> = {
  free: {
    id: "free",
    name: "Free",
    price: 0,
    currency: "usd",
    interval: "month",
    agentsLimit: 1,
    monthlyTransactions: 100,
    features: [
      "1 agent",
      "100 transactions/month",
      "Basic guardrail rules",
      "Simulated Stripe mode",
    ],
  },
  starter: {
    id: "starter",
    name: "Starter",
    price: 2900, // $29/month
    currency: "usd",
    interval: "month",
    agentsLimit: 5,
    monthlyTransactions: 5000,
    stripePriceId: process.env.STRIPE_PRICE_STARTER,
    features: [
      "5 agents",
      "5,000 transactions/month",
      "Custom merchant allow/deny lists",
      "Human approval workflow",
      "Email notifications",
      "Live Stripe test mode",
    ],
  },
  pro: {
    id: "pro",
    name: "Pro",
    price: 9900, // $99/month
    currency: "usd",
    interval: "month",
    agentsLimit: 20,
    monthlyTransactions: 25000,
    stripePriceId: process.env.STRIPE_PRICE_PRO,
    features: [
      "20 agents",
      "25,000 transactions/month",
      "All starter features +",
      "API access (programmatic)",
      "PostgreSQL audit trail",
      "Priority support",
      "SOC2 compliance reporting",
    ],
  },
} as const;

export type PlanId = keyof typeof SUBSCRIPTION_PLANS;

export function getPlan(planId: string): SubscriptionPlan {
  return (SUBSCRIPTION_PLANS as Record<string, SubscriptionPlan>)[planId] || SUBSCRIPTION_PLANS.free;
}

export async function createCheckoutSession({
  userId,
  priceId,
  successUrl,
  cancelUrl,
}: {
  userId: string;
  priceId: string;
  successUrl: string;
  cancelUrl: string;
}) {
  return stripe.checkout.sessions.create({
    customer: userId,
    line_items: [{ price: priceId, quantity: 1 }],
    mode: "subscription",
    success_url: successUrl,
    cancel_url: cancelUrl,
    metadata: { userId },
    allow_promotion_codes: true,
  });
}

export async function createCustomerPortalSession({
  customerId,
  returnUrl,
}: {
  customerId: string;
  returnUrl: string;
}) {
  return stripe.billingPortal.sessions.create({
    customer: customerId,
    return_url: returnUrl,
  });
}

export async function verifySubscription(stripeCustomerId: string) {
  const customers = await stripe.customers.list({
    email: stripeCustomerId,
    limit: 1,
  });

  if (customers.data.length === 0) {
    return { active: false, plan: "free" };
  }

  const customer = customers.data[0];
  const subscriptions = await stripe.subscriptions.list({
    customer: customer.id,
    status: "active",
    limit: 1,
  });

  if (subscriptions.data.length === 0) {
    return { active: false, plan: "free" };
  }

  const subscription = subscriptions.data[0];
  const priceId = subscription.items.data[0]?.price.id;

  // Find plan by stripe price id
  for (const [key, plan] of Object.entries(SUBSCRIPTION_PLANS)) {
    if (plan.stripePriceId === priceId) {
      return { active: true, plan: key as PlanId, subscriptionId: subscription.id };
    }
  }

  return { active: true, plan: "free" };
}
