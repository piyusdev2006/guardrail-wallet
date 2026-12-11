# Problem statement: the Runaway Agent Wallet

## Source itch

From the Stripe ecosystem track "Hackathon Projects (Stripe APIs & AI Agents)":

> Giving an autonomous LLM agent a raw credit card or unrestricted API key risks hallucinated overspending
> or prompt-injection theft. Users need to set natural-language budget rules, intercept checkout intents,
> mint single-use virtual cards or scoped tokens, and enforce hard velocity and merchant limits.
>
> Severity: High. TAM: enterprise agent deployments. Whitespace: High.

We chose this one because it is the only track where the Stripe primitives (Issuing real-time
authorizations, Shared Payment Tokens, manual capture) *are* the product, not decoration. It shows the most
Stripe depth per hour of build, and every decision is observable in a live demo.

## Why the obvious answers fail

| Workaround | Where it breaks |
| --- | --- |
| Give the agent a corporate card | No per-agent limit, no merchant categories, no audit trail, one injection away from a maxed card |
| Give it a full API key | Same, plus no spend visibility until the invoice |
| Human approves everything | Approval fatigue: people approve by reflex in a week, or the agent is useless at night |
| One shared pool budget | A noisy agent starves the good one; no attribution |
| Post-hoc alerts | You already paid |

## Who buys it, and why now

1. **Teams shipping agent products** (support copilots, research agents, coding agents) that need to buy/
   top-up third-party tools at runtime. Today they hard-code a single key and hope.
2. **Platforms that run agents for customers** and must prove bounded spend to procurement (SOC2: least
   privilege; finance: budget guards).
3. **Marketplaces paying autonomous sellers** that need verify-before-capture rather than trust.

Why now: agentic purchasing crossed from demo to production in 2026 (Agentic Commerce Protocol, Shared
Payment Tokens, Link Agent Wallet). Card networks now issue *agentic tokens*. The missing layer is not a
payment method for agents, it is **governance** for that payment method - exactly where an Issuing-native
control plane sits.

## Success metrics for the product (beyond the hack)

- Blocked-spend dollars per account per month (the headline value number).
- Injection attempts intercepted vs. total declined attempts (precision of the guard).
- Approval latency median (target < 4 min) and approval rate (target 60-90%: too low means thresholds are wrong).
- False-decline rate for legitimate purchases (target < 1%).

## What we deliberately did not build in 36 hours

- Stripe App Marketplace listing (requires platform review; the UI mirrors the dashboard so it is drop-in).
- SSO, org hierarchy, multi-tenant billing for the guardrail product itself.
- A learned risk model (deterministic rules win for auditability; see Architecture ADR-2).
