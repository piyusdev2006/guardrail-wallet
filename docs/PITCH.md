# Why Stripe should hire the person who built this

The pitch is not "an agent wallet". It is: **we used Stripe's newest primitives the way Stripe intends -
as a control plane, not a checkout button - and we understood their limits.**

## Five things this build demonstrates

1. **Depth on the newest surface.** Shared Payment Tokens are a public preview behind
   `Stripe-Version: 2026-09-30.preview`. We issue them with scoped `usage_limits` (currency, max amount,
   expiry) through the sandbox test helper and spend them with `payment_method_data.shared_payment_granted_token`
   on a confirmed PaymentIntent - the same object a real seller receives.
2. **Issuing as an enforcement layer.** Real-time authorization decisions (`issuing_authorization.request` ->
   approve/decline) plus card-level spending controls plus a card freeze on agent pause. Defence in depth,
   not one boolean.
3. **Correctness instincts.** Money in integer minor units. A pure decision function with no clock, no I/O,
   no randomness. 20+ tests including the injection, velocity, pending-budget and escrow paths.
4. **Security posture.** The guard cannot be prompt-injected because it contains no model. Injected content
   is detected before the decision, and tokens are single-use and scoped, so a replay is impossible.
5. **Product sense.** Approval fatigue is the real failure mode of human-in-the-loop; we hold only above a
   threshold and count holds against the budget. The UI shows the compiled rules next to the sentence, so
   finance and security can read the same policy.

## 30-second answer to "what did you learn?"

> Agentic commerce changed the unit of trust from "who holds the card" to "what is this spender allowed to
> do, for how long, at which merchant". SPTs encode intent; Issuing enforces it. The gap between them - policy,
> approvals, audit - is where a platform team earns trust with finance, and that is the layer we built.

## What we'd build next, with Stripe

- Ship as a Stripe App (dashboard embed) with Connect for agents-per-platform.
- Use Stripe Tax on agent purchases for VAT/GST on micro-services (relevant to the India track).
- Meter guardrail usage itself with Stripe Billing usage-based pricing (dogfooding).
- Feed declined dollars into Sigma for finance dashboards.

## Alternatives considered (asked in every hackathon review)

| Option | Why rejected |
| --- | --- |
| HTTP 402 MCP gateway | Elegant, but thin: the whole product is a 402 response + a token. Less Stripe surface. |
| Outcome-based billing proxy | Strong second idea; needs LLM quality evals to be credible, weaker deterministic demo. |
| India e-FIRA copilot | Huge TAM but regulatory surface we cannot validate in 36h, and Stripe India invite-only blocks the demo. |
| Chargeback compiler | Valuable but "format a PDF" feels small next to agentic spend governance. |
