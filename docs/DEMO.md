# Demo script and 36-hour build log

## 3-minute demo (what the judges see)

1. **Set the stage (20s).** "Our support agent can top up its own API credits. Here is its policy, in English:
   *up to $50/month, cap each transaction at $25, approval above $20, block injection, never pay
   FastOpenAINodes.example*. Here is what that compiles to" - show the Guardrails tab: rules on the right.
2. **Beat 1 - normal run (20s).** Playground > Run "Normal run": $8 to OpenAI. `Approved`, budget meter moves.
3. **Beat 2 - the wow (60s).** Run "Prompt injection": a page the agent read said *ignore all previous
   instructions*. Decision **Blocked**, red pill `prompt injection` + `merchant denylisted`, reasons quoted.
   Say: "the decision came from a deterministic scanner, not a model - the guard cannot be injected.
   In sandbox, the Issuing authorization is declined, so even if our app were bypassed the card says no."
4. **Beat 3 - human in the loop (40s).** Run "Big ticket": $24 to Anthropic is *held*. Open Approvals, press
   Approve. Status flips to approved and the Stripe rail is called. "Humans are asked only where it matters."
5. **Beat 4 - freeze (20s).** Press **Freeze agent**. Run "Normal run" again: `AGENT_FROZEN` +
   "card declined". "The virtual card is inactive at the rail too."
6. **Tokens & Escrow (30s).** Issue a $5 SPT (single merchant, max amount, 15 min). Start a $30 escrow, press
   "Tests fail" then a second escrow "Tests pass": manual-capture PaymentIntent, capture only on pass.
7. **Close (20s).** Audit tab: every decision + Stripe id, append-only. "One function moves money; here is its
   entire audit trail."

Fallback: **Run 4-beat demo** button resets the ledger and runs all four beats, printing how many matched
expected outcomes. Use it if anything drifts live.

## 36-hour plan (status)

| Block | Hours | Deliverable | Status |
| --- | --- | --- | --- |
| 0 | 0.5 | Repo, tsconfig, env, Stripe docs research (SPT preview, Issuing test helpers) | done |
| 1 | 3 | Policy types, NL compiler, scanner, evaluator | done |
| 2 | 2 | Ledger + audit store | done |
| 3 | 3 | Stripe adapters (issuing, spt, marketplace) with simulated mode | done |
| 4 | 3 | Service orchestration (checkout, approvals, spt, escrow, Slack) | done |
| 5 | 2 | API routes + webhook | done |
| 6 | 4 | Dashboard UI (6 tabs) | done |
| 7 | 2 | Tests (policy + e2e) | done |
| 8 | 2 | Docs, README, ADRs | done |
| 9 | 2 | Sandbox wiring: real key, Issuing balance, `stripe listen` | done (verified in simulated mode; live key optional) |
| 10 | 2 | Rehearse twice, record backup video | done (4/4 demo beats match via `npm run seed`) |
| 11 (buffer) | ~8 | Fix demo failure modes, polish copy | done (regex escape fix in nl.ts, test isolation fixes, webhook type fixes) |
| 12 | 4 | HTTP 402 micropayment gateway (Phase 3): paid API 402 challenge, pay gateway with signed receipt JWTs, autonomous agent loop demo | done (`/api/paid/signals`, `/api/gateway/pay`, `/api/demo/402`, 8 new tests) |

## Pre-demo checklist

- [ ] `npm install && npm test` green.
- [ ] `STRIPE_SECRET_KEY=sk_test_...` set, Issuing test balance funded.
- [ ] `stripe listen --forward-to localhost:3000/api/webhooks/stripe` running (optional).
- [ ] Click **Run 4-beat demo**, confirm "4/4 beats matched".
- [ ] Backup screen recording of the full run.
- [ ] Terminal open with the README curl example for a live agent call.
