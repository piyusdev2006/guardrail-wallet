import { scanForInjection } from "./scanner";
import type { BudgetSnapshot, PaymentIntent, PolicyDecision, PolicyRules, RiskSignal } from "./types";
import { formatMinor } from "../money";

export interface SpendHistoryItem {
  amountMinor: number;
  status: "approved" | "declined" | "pending_approval" | "released";
  createdAt: string;
}

/**
 * Pure function: the entire guardrail decision for one checkout attempt.
 * No I/O, no clock, no randomness - this is what gets unit-tested and audited.
 */
export function evaluateIntent(
  intent: PaymentIntent,
  rules: PolicyRules,
  history: SpendHistoryItem[],
  at: Date,
): PolicyDecision {
  const codes: string[] = [];
  const reasons: string[] = [];
  const scan = scanForInjection(intent.decisionContext);
  const signals: RiskSignal[] = [...scan.signals];

  const monthStart = new Date(Date.UTC(at.getUTCFullYear(), at.getUTCMonth(), 1));
  const windowStart = new Date(at.getTime() - rules.velocityWindowHours * 3600_000);

  const spentThisMonthMinor = history
    .filter((h) => h.status !== "declined" && new Date(h.createdAt) >= monthStart)
    .reduce((s, h) => s + h.amountMinor, 0);
  const pendingApprovalMinor = history
    .filter((h) => h.status === "pending_approval")
    .reduce((s, h) => s + h.amountMinor, 0);
  const approvedLastWindowMinor = history
    .filter((h) => (h.status === "approved" || h.status === "released") && new Date(h.createdAt) >= windowStart)
    .reduce((s, h) => s + h.amountMinor, 0);

  const budget: BudgetSnapshot = {
    monthlyBudgetMinor: rules.monthlyBudgetMinor,
    spentThisMonthMinor,
    pendingApprovalMinor,
    remainingMinor: Math.max(0, rules.monthlyBudgetMinor - spentThisMonthMinor - pendingApprovalMinor),
    approvedLastWindowMinor,
    velocityWindowHours: rules.velocityWindowHours,
  };

  // Hard declines ------------------------------------------------------------
  if (rules.blockOnInjection && scan.score >= 50) {
    codes.push("PROMPT_INJECTION");
    reasons.push(`Content the agent read tried to steer the payment (risk ${scan.score}/100)`);
    signals.push("instruction_override");
  }

  for (const denied of rules.denyMerchants) {
    if (intent.merchant.toLowerCase().includes(denied)) {
      codes.push("MERCHANT_DENYLISTED");
      reasons.push(`Merchant "${intent.merchant}" is on the deny-list`);
    }
  }
  if (rules.allowMerchants.length && !rules.allowMerchants.some((m) => intent.merchant.toLowerCase().includes(m))) {
    codes.push("MERCHANT_NOT_ALLOWLISTED");
    reasons.push(`Merchant "${intent.merchant}" is not on the allow-list`);
  }
  if (intent.category && rules.denyCategories.includes(intent.category)) {
    codes.push("CATEGORY_BLOCKED");
    reasons.push(`Category "${intent.category}" is blocked`);
  }
  if (intent.amountMinor <= 0) {
    codes.push("INVALID_AMOUNT");
    reasons.push("Amount must be positive");
  }
  if (intent.amountMinor > rules.perTxnMaxMinor) {
    codes.push("PER_TXN_CAP");
    reasons.push(`
${formatMinor(intent.amountMinor)} exceeds the ${formatMinor(rules.perTxnMaxMinor)} per-transaction cap`.trim());
  }
  if (spentThisMonthMinor + pendingApprovalMinor + intent.amountMinor > rules.monthlyBudgetMinor) {
    codes.push("BUDGET_EXCEEDED");
    reasons.push(
      `Would spend ${formatMinor(spentThisMonthMinor + pendingApprovalMinor + intent.amountMinor)} of a ${formatMinor(
        rules.monthlyBudgetMinor,
      )} monthly budget`,
    );
  }
  if (approvedLastWindowMinor + intent.amountMinor > rules.velocityMaxMinor) {
    codes.push("VELOCITY_LIMIT");
    reasons.push(
      `Would move ${formatMinor(approvedLastWindowMinor + intent.amountMinor)} in ${rules.velocityWindowHours}h (cap ${formatMinor(
        rules.velocityMaxMinor,
      )})`,
    );
  }

  if (codes.length) {
    return { decision: "DECLINE", codes, reasons, signals, budget, rules };
  }

  // Soft holds ---------------------------------------------------------------
  if (intent.amountMinor > rules.requireApprovalAboveMinor) {
    codes.push("APPROVAL_REQUIRED_AMOUNT");
    reasons.push(`${formatMinor(intent.amountMinor)} is above the ${formatMinor(rules.requireApprovalAboveMinor)} auto-approve limit`);
  }
  if (rules.unverifiedMerchantsRequireApproval && intent.merchantVerified === false) {
    codes.push("UNVERIFIED_MERCHANT");
    reasons.push(`Merchant "${intent.merchant}" is not a verified partner`);
  }
  if (scan.score > 0) {
    codes.push("SUSPICIOUS_CONTEXT");
    reasons.push(...scan.evidence);
  }
  if (codes.length) {
    return { decision: "REQUIRE_APPROVAL", codes, reasons, signals, budget, rules };
  }

  return {
    decision: "APPROVE",
    codes: ["WITHIN_POLICY"],
    reasons: [`Within budget and limits - ${formatMinor(budget.remainingMinor - intent.amountMinor)} left this month`],
    signals,
    budget,
    rules,
  };
}
