# Architecture

## One line

Every agent spends through one function (`checkout`), which decides with a pure policy engine and only then
moves money on a Stripe rail. Nothing else in the codebase can move money.

## Request flow

```text
 Agent (LLM + tools)
   |  POST /api/checkout  { amount, merchant, decisionContext, ... }
   v
+-------------------+     history (spend, pending, velocity)
| evaluateIntent    |<------------------------------------ ledger.json
| (pure, no I/O)    |
+-------------------+
   |  DECLINE                | REQUIRE_APPROVAL         | APPROVE
   v                         v                          v
 decline authorization   approval inbox            executePayment(agent, intent)
 (Issuing, real)         (dashboard + Slack)            |
                              | approve                +--> rail=issuing  : test-helper auth on agent card
                              +------------------------+--> rail=spt      : issue SPT -> PaymentIntent
                                                          +--> rail=direct   : (bookkeeping only)
   |                         |                          |
   +--------> ledger (append-only) <-------------------+---> audit entry
```

## Modules

| Path | Role |
| --- | --- |
| `lib/policy/types.ts` | `PolicyRules`, `PaymentIntent`, `PolicyDecision`, `BudgetSnapshot` |
| `lib/policy/nl.ts` | Deterministic NL -> `PolicyRules` compiler + human summary |
| `lib/policy/scanner.ts` | Prompt-injection / exfiltration / urgency detector (regex + heuristics) |
| `lib/policy/evaluator.ts` | `evaluateIntent` - pure decision function |
| `lib/service.ts` | Orchestration: create agent, checkout, approvals, SPT, escrow, Slack notify |
| `lib/stripe/*` | Thin adapters; each returns `mode: "live" | "simulated"` |
| `lib/store/*` | JSON ledger with serialised atomic writes + audit log |
| `app/api/*` | HTTP surface (agents, checkout, approvals, spt, escrow, webhook, demo) |
| `app/page.tsx` | Operator console (6 tabs, polls `/api/dashboard`) |
| `tests/*` | 20+ unit and end-to-end tests via `node --test` + `tsx` (zero test framework deps) |

## Decision precedence

Hard declines first (never overridable by a human):

1. `AGENT_FROZEN` - agent paused/revoked.
2. `PROMPT_INJECTION` - scanner score >= 50 on `decisionContext`.
3. `MERCHANT_DENYLISTED` / `MERCHANT_NOT_ALLOWLISTED` / `CATEGORY_BLOCKED`.
4. `INVALID_AMOUNT`, `PER_TXN_CAP`, `BUDGET_EXCEEDED`, `VELOCITY_LIMIT`.

Soft holds (human can approve): `APPROVAL_REQUIRED_AMOUNT`, `UNVERIFIED_MERCHANT`, `SUSPICIOUS_CONTEXT`
(non-zero but sub-threshold scanner score). Everything else: `APPROVE`.

Pending approvals **count against the budget** so parallel agents cannot double-spend the remainder.

## Stripe surfaces used

| API | Use | Notes |
| --- | --- | --- |
| `issuing.cardholders.create` | one per agent | `type: company` |
| `issuing.cards.create` | virtual card, `spending_controls.spending_limits` monthly | defence in depth |
| `test_helpers.issuing.authorizations.create` | simulate merchant auth in sandbox | emits `issuing_authorization.request` when real-time auths on |
| `issuing.authorizations/:id/decline` | the enforcement action | `decline_reason: fraudulent` + metadata |
| `issuing.cards.update` `status: inactive` | freeze on pause | rail-level kill switch |
| `test_helpers.shared_payment.granted_tokens` | issue SPT with `usage_limits` | `Stripe-Version: 2026-09-30.preview` |
| `paymentIntents.create` with `payment_method_data.shared_payment_granted_token` | spend SPT | single-use |
| `paymentIntents.create` `capture_method: manual` + `.capture` / `.cancel` | escrow | verify-before-capture |
| `webhooks` `constructEvent` | signed ingress for real-time auth | also SPT `granted_token.deactivated` |

## ADRs

**ADR-1 - Integer minor units for money.** Stored and summed as integer cents; formatting only at the UI edge.
Float drift in a budget guard is a correctness bug, not a cosmetic one.

**ADR-2 - No LLM in the decision path.** The guardrail must not be steerable by the content it inspects.
The NL layer is a deterministic compiler, and the demo shows the compiled rules next to the sentence, so
auditors can diff intent vs. code. An optional LLM paraphrasing layer is a future add-on *upstream* of the
compiler, never inside `evaluateIntent`.

**ADR-3 - Enumeration of decline reasons rather than scores.** Codes (`BUDGET_EXCEEDED`) drive UI, alerts
and tests; free text is for humans. Stable codes mean dashboards and alerts survive wording changes.

**ADR-4 - Simulated rail as a first-class mode.** The Stripe adapter returns a mode tag; the service and
tests never branch on it. This makes CI deterministic and makes the demo survive a missing key.

**ADR-5 - JSON ledger + file lock.** For a 36h build a database is overhead; writes are serialised
through a promise chain and written via `write -> rename`, which is crash-safe on POSIX and Windows.
A Postgres adapter swaps in behind `lib/store` without touching the service.

## Failure modes and handling

| Failure | Handling |
| --- | --- |
| Stripe API down / 5xx during checkout | checkout throws -> 500; no ledger entry is written, so budget is never over-counted |
| Webhook delivery missed | polling `/api/dashboard` for the UI; `stripe listen` replays in dev |
| Ledger corrupt | load falls back to an empty ledger; the previous file is intact on disk for recovery |
| Duplicate approval click | `resolveApproval` rejects non-`open` approvals with 409 |
| Agent loops purchases | `VELOCITY_LIMIT` per window |

## Scaling path (what changes at 10k agents)

1. Move ledger to Postgres + Redis counters for velocity (single `INCRBY` per window key).
2. Real-time authorization endpoint becomes the primary path: Stripe calls us, we respond `{approved}` in < 2s,
so keep the decision function allocation-light; cache rules per cardholder in memory, invalidate on write.
3. Approval inbox -> Slack interactive components + email fallback, with auto-expiry (funds released after N hours).
4. Per-tenant isolation and a Sigma/BigQuery export of declined dollars for finance reporting.
