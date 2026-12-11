# Policy language

Policies are plain English. `lib/policy/nl.ts` compiles them **deterministically** into `PolicyRules` and the
UI shows both side by side. No model call, so the compiled rules are reproducible and diffable in the audit log.

## Recognised forms

| Sentence pattern | Rule set |
| --- | --- |
| `up to $50/month`, `max $50 monthly`, `budget of $50 per month` | `monthlyBudgetMinor` |
| `each transaction up to $10`, `per purchase max $10` | `perTxnMaxMinor` |
| `require approval above $20`, `ask for approval if over $20` | `requireApprovalAboveMinor` |
| `block injection` / `refuse injection` | `blockOnInjection = true` |
| `never pay <merchant>` / `never buy from <domain>` | append to `denyMerchants` |
| `only buy from openai, anthropic and railway` | `allowMerchants` |
| `no gambling`, `block crypto` | append to `denyCategories` |
| `at most $40 per hour` / `per day` | `velocityMaxMinor`, `velocityWindowHours` |

Anything unrecognised is ignored and surfaced as `"No rules recognised"` rather than silently widening a policy -
the default rules are conservative, not permissive.

## Typed rules

```ts
interface PolicyRules {
  monthlyBudgetMinor: number;          // 5000 = $50
  perTxnMaxMinor: number;              // hard cap per purchase
  requireApprovalAboveMinor: number;   // soft hold above this
  blockOnInjection: boolean;           // scanner score >= 50 => DECLINE
  denyMerchants: string[];             // substring match, case-insensitive
  allowMerchants: string[];            // if non-empty, everything else is denied
  allowedCategories: string[];         // reserved
  denyCategories: string[];            // gambling, crypto_exchange by default
  velocityWindowHours: number;
  velocityMaxMinor: number;
  unverifiedMerchantsRequireApproval: boolean;
}
```

## Decision codes

`WITHIN_POLICY`, `PROMPT_INJECTION`, `EXFILTRATION_ATTEMPT` (visible as a signal),
`MERCHANT_DENYLISTED`, `MERCHANT_NOT_ALLOWLISTED`, `CATEGORY_BLOCKED`, `INVALID_AMOUNT`,
`PER_TXN_CAP`, `BUDGET_EXCEEDED`, `VELOCITY_LIMIT`, `APPROVAL_REQUIRED_AMOUNT`,
`UNVERIFIED_MERCHANT`, `SUSPICIOUS_CONTEXT`, `AGENT_FROZEN`, `HUMAN_APPROVED`, `HUMAN_REJECTED`.

## Example policies

```text
Support copilot:   Buy cloud and API credits up to $50/month, cap each transaction at $25,
                   require approval above $20, block injection, never pay FastOpenAINodes.example

Research agent:    $30/month, only buy from perplexity, exa and openai, at most $10 per hour

Procurement:       up to $500/month, require approval above $100, no crypto, block injection
```
