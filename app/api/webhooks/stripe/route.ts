import { NextResponse } from "next/server";
import type Stripe from "stripe";
import { stripeClient } from "../../../../lib/stripe/client";
import { evaluateIntent } from "../../../../lib/policy/evaluator";
import { mutate, readLedger } from "../../../../lib/store/ledger";
import { declineAuthorization } from "../../../../lib/stripe/issuing";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Real-time Issuing authorization endpoint in production. Sandbox enables it in
 * Dashboard > Issuing > Settings and forwards events with `stripe listen`.
 *
 * We answer synchronously in the webhook body: { approved: boolean }.
 */
export async function POST(request: Request) {
  const raw = await request.text();
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  const stripe = stripeClient();

  let event: Stripe.Event;
  try {
    event = stripe && secret ? stripe.webhooks.constructEvent(raw, request.headers.get("stripe-signature") ?? "", secret) : (JSON.parse(raw) as Stripe.Event);
  } catch (err) {
    return NextResponse.json({ error: `invalid signature: ${(err as Error).message}` }, { status: 400 });
  }

  if (event.type === "issuing_authorization.request") {
    const auth = event.data.object as Stripe.Issuing.Authorization;
    const ledger = await readLedger();
    const agent = ledger.agents.find((a) => a.cardId === auth.card.id || a.cardholderId === auth.card.cardholder?.id);
    if (!agent) {
      await declineAuthorization(auth.id, "card not owned by a governed agent");
      return NextResponse.json({ approved: false });
    }
    const history = ledger.events
      .filter((e) => e.agentId === agent.id)
      .map((e) => ({ amountMinor: e.amountMinor, status: e.status, createdAt: e.createdAt }));
    const decision = evaluateIntent(
      {
        agentId: agent.id,
        amountMinor: auth.amount,
        currency: auth.currency,
        merchant: auth.merchant_data.name ?? "unknown",
        description: `card authorization ${auth.id}`,
      },
      agent.rules,
      history,
      new Date(),
    );
    const approved = decision.decision === "APPROVE";
    if (!approved) await declineAuthorization(auth.id, decision.reasons.join("; "));
    await mutate((l) => {
      l.audit.unshift({
        id: `aud_${Date.now()}`,
        at: new Date().toISOString(),
        actor: "stripe-webhook",
        action: approved ? "auth.approved" : "auth.declined",
        subject: agent.id,
        detail: { amountMinor: auth.amount, merchant: auth.merchant_data.name, codes: decision.codes },
      });
    });
    return NextResponse.json({ approved });
  }

  const et = (event as { type: string }).type;
  if (et === "shared_payment.granted_token.deactivated") {
    const token = (event as unknown as { data: { id: string } }).data;
    await mutate((l) => {
      const spt = l.spts.find((s) => s.stripeTokenId === token.id);
      if (spt && spt.status === "issued") spt.status = "revoked";
    });
  }

  return NextResponse.json({ received: true });
}
