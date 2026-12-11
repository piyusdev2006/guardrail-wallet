import { id, now } from "./ids";
import { evaluateIntent } from "./policy/evaluator";
import { parsePolicy } from "./policy/nl";
import type { PaymentIntent } from "./policy/types";
import { audit, mutate, readLedger } from "./store/ledger";
import type { Agent, Approval, EscrowRecord, SpendEvent, SptRecord } from "./store/types";
import { provisionVirtualCard, simulateAuthorization } from "./stripe/issuing";
import { createEscrow, settleEscrow } from "./stripe/marketplace";
import { issueSharedPaymentToken, payWithSharedPaymentToken } from "./stripe/spt";
import { stripeMode } from "./stripe/client";

export interface CheckoutRequest extends PaymentIntent {}

export interface CheckoutResult {
  event: SpendEvent;
  approval?: Approval;
}

export async function createAgent(input: {
  name: string;
  kind: Agent["kind"];
  model: string;
  policyText: string;
  rail?: Agent["rail"];
}): Promise<Agent> {
  const { rules, notes } = parsePolicy(input.policyText);
  const rail = input.rail ?? "issuing";
  const card = rail === "issuing" ? await provisionVirtualCard(input.name, rules.monthlyBudgetMinor) : null;

  const agent: Agent = {
    id: id("agt"),
    name: input.name,
    kind: input.kind,
    model: input.model,
    status: "active",
    policyText: input.policyText,
    rules,
    rail,
    cardholderId: card?.cardholderId,
    cardId: card?.cardId,
    cardLast4: card?.last4,
    createdAt: now(),
  };

  await mutate((l) => {
    l.agents.unshift(agent);
    audit(l, "founder", "agent.created", agent.id, { policyText: input.policyText, notes });
  });
  return agent;
}

export async function updatePolicy(agentId: string, policyText: string): Promise<Agent> {
  const { rules, notes, changes } = parsePolicy(policyText);
  let updated: Agent | undefined;
  await mutate((l) => {
    const agent = l.agents.find((a) => a.id === agentId);
    if (!agent) return;
    agent.policyText = policyText;
    agent.rules = rules;
    updated = agent;
    audit(l, "founder", "policy.updated", agentId, { changes, notes });
  });
  if (!updated) throw new Error(`agent ${agentId} not found`);
  return updated;
}

/**
 * The single entry point every agent tool call must pass through: evaluate,
 * then execute on a Stripe rail only if allowed. Nothing outside this function
 * is permitted to move money.
 */
export async function checkout(req: CheckoutRequest, at = new Date()): Promise<CheckoutResult> {
  const ledger = await readLedger();
  const agent = ledger.agents.find((a) => a.id === req.agentId);
  if (!agent) throw new Error(`unknown agent ${req.agentId}`);
  if (agent.status !== "active") {
    return recordDecline(agent, req, at, ["AGENT_FROZEN"], [`Agent is ${agent.status}`]);
  }

  const history = ledger.events
    .filter((e) => e.agentId === agent.id)
    .map((e) => ({ amountMinor: e.amountMinor, status: e.status, createdAt: e.createdAt }));

  const decision = evaluateIntent(req, agent.rules, history, at);

  if (decision.decision === "DECLINE") {
    const rail = await simulateAuthorization({
      cardId: agent.cardId,
      amountMinor: req.amountMinor,
      merchant: req.merchant,
      description: req.description,
    });
    return recordDecline(agent, req, at, decision.codes, decision.reasons, rail);
  }

  const event: SpendEvent = {
    id: id("evt"),
    agentId: agent.id,
    intent: req,
    decision: decision.decision,
    codes: decision.codes,
    reasons: decision.reasons,
    signals: decision.signals,
    amountMinor: req.amountMinor,
    currency: req.currency,
    merchant: req.merchant,
    status: decision.decision === "APPROVE" ? "approved" : "pending_approval",
    createdAt: at.toISOString(),
  };

  let approval: Approval | undefined;
  if (decision.decision === "APPROVE") {
    event.stripe = await executePayment(agent, req);
  } else {
    approval = {
      id: id("apr"),
      agentId: agent.id,
      intent: req,
      decisionCodes: decision.codes,
      channel: "dashboard",
      status: "open",
      requestedAt: event.createdAt,
    };
  }

  await mutate((l) => {
    l.events.unshift(event);
    if (approval) l.approvals.unshift(approval);
    audit(l, agent.id, `checkout.${decision.decision.toLowerCase()}`, event.id, {
      amountMinor: req.amountMinor,
      merchant: req.merchant,
      codes: decision.codes,
      reasons: decision.reasons,
      stripe: event.stripe,
    });
  });

  if (approval) void notifySlack({ approval, agent }).catch(() => undefined);
  return { event, approval };
}

async function executePayment(
  agent: Agent,
  req: PaymentIntent,
): Promise<SpendEvent["stripe"]> {
  if (agent.rail === "shared_payment_token") {
    const spt = await issueSpt(agent, req);
    const pay = await payWithSharedPaymentToken({
      tokenId: spt.stripeTokenId,
      amountMinor: req.amountMinor,
      currency: req.currency,
      metadata: { agent: agent.id, merchant: req.merchant.slice(0, 100) },
    });
    await mutate((l) => {
      const rec = l.spts.find((s) => s.id === spt.id);
      if (rec) {
        rec.status = "consumed";
        rec.paymentIntentId = pay.paymentIntentId;
      }
    });
    return { mode: pay.mode, paymentIntentId: pay.paymentIntentId, cardLast4: undefined };
  }
  if (agent.rail === "issuing") {
    const auth = await simulateAuthorization({
      cardId: agent.cardId,
      amountMinor: req.amountMinor,
      merchant: req.merchant,
      description: req.description,
    });
    return { mode: auth.mode, authorizationId: auth.authorizationId, cardLast4: agent.cardLast4 };
  }
  return { mode: stripeMode() };
}

async function recordDecline(
  agent: Agent,
  req: PaymentIntent,
  at: Date,
  codes: string[],
  reasons: string[],
  rail?: { mode: "live" | "simulated"; authorizationId?: string },
): Promise<CheckoutResult> {
  const event: SpendEvent = {
    id: id("evt"),
    agentId: agent.id,
    intent: req,
    decision: "DECLINE",
    codes,
    reasons,
    signals: [],
    amountMinor: req.amountMinor,
    currency: req.currency,
    merchant: req.merchant,
    status: "declined",
    stripe: rail ? { mode: rail.mode, authorizationId: rail.authorizationId, declineCode: "fraudulent" } : undefined,
    createdAt: at.toISOString(),
  };
  await mutate((l) => {
    l.events.unshift(event);
    audit(l, agent.id, "checkout.decline", event.id, {
      amountMinor: req.amountMinor,
      merchant: req.merchant,
      codes,
      reasons,
    });
  });
  return { event };
}

export async function resolveApproval(
  approvalId: string,
  action: "approve" | "reject",
  resolvedBy = "founder",
  note?: string,
): Promise<{ approval: Approval; event: SpendEvent }> {
  const ledger = await readLedger();
  const approval = ledger.approvals.find((a) => a.id === approvalId);
  if (!approval) throw new Error(`approval ${approvalId} not found`);
  if (approval.status !== "open") throw new Error(`approval already ${approval.status}`);
  const agent = ledger.agents.find((a) => a.id === approval.agentId);
  const event = ledger.events.find((e) => e.agentId === approval.agentId && e.status === "pending_approval" && e.intent.description === approval.intent.description && e.amountMinor === approval.intent.amountMinor);
  if (!agent || !event) throw new Error("approval is orphaned");

  const stripe = action === "approve" ? await executePayment(agent, approval.intent) : undefined;
  let resolved: Approval | undefined;
  let resolvedEvent: SpendEvent | undefined;

  await mutate((l) => {
    const a = l.approvals.find((x) => x.id === approvalId)!;
    const e = l.events.find((x) => x.id === event.id)!;
    a.status = action === "approve" ? "approved" : "rejected";
    a.resolvedAt = now();
    a.resolvedBy = resolvedBy;
    a.note = note;
    e.status = action === "approve" ? "approved" : "declined";
    e.codes = action === "approve" ? ["HUMAN_APPROVED"] : ["HUMAN_REJECTED"];
    if (stripe) e.stripe = stripe;
    audit(l, resolvedBy, `approval.${action}`, approvalId, { amountMinor: a.intent.amountMinor });
    resolved = a;
    resolvedEvent = e;
  });
  return { approval: resolved!, event: resolvedEvent! };
}

/** Pre-authorised spending: an SPT scoped to one merchant and amount. */
export async function issueSpt(agent: Agent, req: PaymentIntent): Promise<SptRecord> {
  const expiresAt = new Date(Date.now() + 15 * 60 * 1000);
  const maxAmountMinor = Math.min(req.amountMinor, agent.rules.perTxnMaxMinor);
  const token = await issueSharedPaymentToken({
    amountMinor: req.amountMinor,
    maxAmountMinor,
    currency: req.currency,
    merchant: req.merchant,
    agentId: agent.id,
    expiresAt,
  });
  const record: SptRecord = {
    id: id("sptrec"),
    agentId: agent.id,
    stripeTokenId: token.tokenId,
    mode: token.mode,
    amountMinor: req.amountMinor,
    merchant: req.merchant,
    merchantDomain: new URL(`https://${req.merchant.toLowerCase().replace(/[^a-z0-9.]+/g, "")}`).hostname,
    maxAmountMinor,
    currency: req.currency,
    expiresAt: expiresAt.toISOString(),
    status: "issued",
    createdAt: now(),
  };
  await mutate((l) => {
    l.spts.unshift(record);
    audit(l, agent.id, "spt.issued", record.id, { maxAmountMinor, merchant: req.merchant });
  });
  return record;
}

export async function startEscrow(
  agentId: string,
  input: { task: string; amountMinor: number; merchant: string },
): Promise<EscrowRecord> {
  const pi = await createEscrow({ ...input, currency: "usd", agentId });
  const escrow: EscrowRecord = {
    id: id("esc"),
    agentId,
    task: input.task,
    amountMinor: input.amountMinor,
    merchant: input.merchant,
    paymentIntentId: pi.paymentIntentId,
    mode: pi.mode,
    status: "authorized",
    createdAt: now(),
  };
  await mutate((l) => {
    l.escrows.unshift(escrow);
    audit(l, agentId, "escrow.authorized", escrow.id, { amountMinor: input.amountMinor });
  });
  return escrow;
}

export async function finishEscrow(escrowId: string, testsPassed: boolean): Promise<EscrowRecord> {
  const ledger = await readLedger();
  const escrow = ledger.escrows.find((e) => e.id === escrowId);
  if (!escrow) throw new Error(`escrow ${escrowId} not found`);
  if (escrow.status !== "authorized") throw new Error(`escrow already ${escrow.status}`);
  await settleEscrow(escrow.paymentIntentId, testsPassed);
  let out: EscrowRecord | undefined;
  await mutate((l) => {
    const e = l.escrows.find((x) => x.id === escrowId)!;
    e.status = testsPassed ? "captured" : "canceled";
    e.testsPassed = testsPassed;
    e.resolvedAt = now();
    audit(l, "judge", testsPassed ? "escrow.captured" : "escrow.canceled", escrowId, { testsPassed });
    out = e;
  });
  return out!;
}

async function notifySlack(args: { approval: Approval; agent: Agent }): Promise<void> {
  const url = process.env.SLACK_WEBHOOK_URL;
  if (!url) return;
  await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      text: `Guardrail hold: *${args.agent.name}* wants $${(args.approval.intent.amountMinor / 100).toFixed(2)} at ${args.approval.intent.merchant} (${args.approval.decisionCodes.join(", ")}). Approve in the Guardrail Wallet dashboard.`,
    }),
  });
}
