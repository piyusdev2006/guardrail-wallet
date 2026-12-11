"use client";

import { formatMinor } from "../../lib/money";

export function Pill({ tone, children }: { tone: "ok" | "warn" | "bad" | "accent" | "muted"; children: React.ReactNode }) {
  return <span className={`pill ${tone === "muted" ? "" : tone}`}>{children}</span>;
}

export function decisionTone(decision: string): "ok" | "warn" | "bad" {
  if (decision === "APPROVE") return "ok";
  if (decision === "REQUIRE_APPROVAL") return "warn";
  return "bad";
}

export function decisionLabel(decision: string): string {
  if (decision === "APPROVE") return "Approved";
  if (decision === "REQUIRE_APPROVAL") return "Held for approval";
  return "Blocked";
}

export function BudgetMeter({ spent, pending, budget }: { spent: number; pending: number; budget: number }) {
  const pct = Math.min(100, budget ? ((spent + pending) / budget) * 100 : 0);
  const tone = pct >= 90 ? "bad" : pct >= 70 ? "warn" : "";
  return (
    <div>
      <div className={`bar ${tone}`}>
        <i style={{ width: `${pct}%` }} />
      </div>
      <div className="kpi-sub">
        {formatMinor(spent)} spent{pending ? ` · ${formatMinor(pending)} held` : ""} of {formatMinor(budget)}
      </div>
    </div>
  );
}

export function CodePill({ code }: { code: string }) {
  const tone = code === "WITHIN_POLICY" || code === "HUMAN_APPROVED" ? "ok" : code.startsWith("APPROVAL") || code === "UNVERIFIED_MERCHANT" || code === "SUSPICIOUS_CONTEXT" ? "warn" : "bad";
  return <Pill tone={tone}>{code.replaceAll("_", " ").toLowerCase()}</Pill>;
}
