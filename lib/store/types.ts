import type { PolicyDecision, PolicyRules, PaymentIntent } from "../policy/types";

export type AgentKind = "support" | "research" | "procurement" | "ops";

export interface Agent {
  id: string;
  name: string;
  kind: AgentKind;
  model: string;
  status: "active" | "paused" | "revoked";
  policyText: string;
  rules: PolicyRules;
  /** How spend is executed. */
  rail: "issuing" | "shared_payment_token" | "direct_charge";
  cardholderId?: string;
  cardId?: string;
  cardLast4?: string;
  createdAt: string;
}

export interface Approval {
  id: string;
  agentId: string;
  intent: PaymentIntent;
  decisionCodes: string[];
  channel: "dashboard" | "slack";
  status: "open" | "approved" | "rejected" | "expired";
  requestedAt: string;
  resolvedAt?: string;
  resolvedBy?: string;
  note?: string;
}

export type SpendEventStatus = "approved" | "declined" | "pending_approval" | "released";

export interface SpendEvent {
  id: string;
  agentId: string;
  intent: PaymentIntent;
  decision: PolicyDecision["decision"];
  codes: string[];
  reasons: string[];
  signals: PolicyDecision["signals"];
  amountMinor: number;
  currency: string;
  merchant: string;
  status: SpendEventStatus;
  stripe?: {
    mode: "live" | "simulated";
    authorizationId?: string;
    paymentIntentId?: string;
    cardLast4?: string;
    declineCode?: string;
  };
  createdAt: string;
}

export interface SptRecord {
  id: string;
  agentId: string;
  stripeTokenId: string;
  mode: "live" | "simulated";
  amountMinor: number;
  merchant: string;
  merchantDomain: string;
  maxAmountMinor: number;
  currency: string;
  expiresAt: string;
  status: "issued" | "consumed" | "revoked" | "expired";
  paymentIntentId?: string;
  createdAt: string;
}

export interface EscrowRecord {
  id: string;
  agentId: string;
  task: string;
  amountMinor: number;
  merchant: string;
  paymentIntentId: string;
  mode: "live" | "simulated";
  status: "authorized" | "captured" | "canceled";
  testsPassed?: boolean;
  createdAt: string;
  resolvedAt?: string;
}

export interface AuditEntry {
  id: string;
  at: string;
  actor: string;
  action: string;
  subject: string;
  detail: Record<string, unknown>;
}

export interface Ledger {
  version: 1;
  agents: Agent[];
  events: SpendEvent[];
  approvals: Approval[];
  spts: SptRecord[];
  escrows: EscrowRecord[];
  audit: AuditEntry[];
}
