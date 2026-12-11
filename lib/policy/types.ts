export type AgentStatus = "active" | "paused" | "revoked";

export type RiskSignal =
  | "instruction_override"
  | "exfiltration_attempt"
  | "urgency_pressure"
  | "hidden_content"
  | "merchant_mismatch";

export interface PolicyRules {
  monthlyBudgetMinor: number;
  perTxnMaxMinor: number;
  /** Above this amount, hold the intent for human approval instead of auto-approving. */
  requireApprovalAboveMinor: number;
  /** Human verification required when the intent looks like prompt injection. */
  blockOnInjection: boolean;
  /** Merchants the agent may never pay (case-insensitive substring match). */
  denyMerchants: string[];
  allowMerchants: string[];
  allowedCategories: string[];
  denyCategories: string[];
  /** Hard cap on approved spend within the velocity window. */
  velocityWindowHours: number;
  velocityMaxMinor: number;
  /** Merchant names whose products are free / unverified downloads - common malware vector. */
  unverifiedMerchantsRequireApproval: boolean;
}

export const DEFAULT_RULES: PolicyRules = {
  monthlyBudgetMinor: 5000,
  perTxnMaxMinor: 2500,
  requireApprovalAboveMinor: 2000,
  blockOnInjection: true,
  denyMerchants: [],
  allowMerchants: [],
  allowedCategories: [],
  denyCategories: ["gambling", "crypto_exchange"],
  velocityWindowHours: 1,
  velocityMaxMinor: 10000,
  unverifiedMerchantsRequireApproval: true,
};

export interface PaymentIntent {
  agentId: string;
  amountMinor: number;
  currency: string;
  merchant: string;
  description: string;
  category?: string;
  /** The full text an agent "saw" before deciding to buy - inspected for injections. */
  decisionContext?: string;
  /** True when the merchant is a known, allow-listed partner of the tenant. */
  merchantVerified?: boolean;
}

export type Decision = "APPROVE" | "DECLINE" | "REQUIRE_APPROVAL";

export interface PolicyDecision {
  decision: Decision;
  /** Machine-stable codes, e.g. BUDGET_EXCEEDED. Shown on the dashboard. */
  codes: string[];
  reasons: string[];
  signals: RiskSignal[];
  /** Derived spend state after this attempt is assumed, for UI meters. */
  budget: BudgetSnapshot;
  rules: PolicyRules;
}

export interface BudgetSnapshot {
  monthlyBudgetMinor: number;
  spentThisMonthMinor: number;
  pendingApprovalMinor: number;
  remainingMinor: number;
  approvedLastWindowMinor: number;
  velocityWindowHours: number;
}

export interface SpendEntry {
  id: string;
  agentId: string;
  amountMinor: number;
  currency: string;
  merchant: string;
  status: "approved" | "declined" | "pending_approval" | "released";
  createdAt: string;
  code?: string;
}
