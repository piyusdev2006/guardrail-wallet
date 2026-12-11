import { parseMoney } from "../money";
import type { PolicyRules } from "./types";
import { DEFAULT_RULES } from "./types";

export interface ParsedPolicy {
  rules: PolicyRules;
  changes: { field: keyof PolicyRules; from: unknown; to: unknown }[];
  notes: string[];
}

/**
 * Deterministic natural-language policy compiler.
 *
 * Example inputs it understands:
 *  "Buy cloud credits up to $50/month, require Slack approval above $20"
 *  "Cap each transaction at $10, never pay gambling sites, block injection"
 *  "Never buy from shadytools.com"
 *
 * The point of the demo is that the policy is *readable and diffable*: every
 * sentence maps to a typed rule the reviewer can inspect.
 */
export function parsePolicy(text: string, base: PolicyRules = DEFAULT_RULES): ParsedPolicy {
  const rules: PolicyRules = JSON.parse(JSON.stringify(base));
  const notes: string[] = [];

  const budget = text.match(
    /(up to|max(?:imum)?(?: of)?|at most|budget(?: of)?|cap(?:ped)? (?:at|to))\s*(?:of\s*)?(\$?\s*\d+(?:[.,]\d{1,2})?)\s*(?:\/?\s*)(month|mo|monthly)/i,
  );
  if (budget && budget[2]) {
    const amount = parseMoney(budget[2]);
    if (amount) {
      rules.monthlyBudgetMinor = amount.amountMinor;
      notes.push(`Monthly budget set to ${budget[2]}`);
    }
  }

  const perTxn = text.match(
    /(?:each|per|every)\s+(?:transaction|purchase|order|payment)\s*(?:up to|max(?:imum)?|at most|of)?\s*(\$?\s*\d+(?:[.,]\d{1,2})?)/i,
  );
  if (perTxn && perTxn[1]) {
    const amount = parseMoney(perTxn[1]);
    if (amount) {
      rules.perTxnMaxMinor = amount.amountMinor;
      notes.push(`Per-transaction cap set to ${perTxn[1]}`);
    }
  }

  const approval = text.match(
    /(?:require|need|ask for|hold for|get)?\s*(?:human |slack |manager |team )?approval\s*(?:if|when|above|over|for purchases over|for purchases above)?\s*(\$?\s*\d+(?:[.,]\d{1,2})?)/i,
  );
  if (approval && approval[1]) {
    const amount = parseMoney(approval[1]);
    if (amount) {
      rules.requireApprovalAboveMinor = amount.amountMinor;
      notes.push(`Purchases above ${approval[1]} will wait for human approval`);
    }
  }

  if (/block (?:prompt )?injection|refuse injection|stop injection/i.test(text)) {
    rules.blockOnInjection = true;
    notes.push("Prompt-injection attempts will be blocked");
  }

  const neverPays = text.matchAll(
    /never (?:pay|buy from|use|trust|allow)\s+([a-z0-9.-]+\.[a-z]{2,}|[A-Z][\w &-]{2,30})/gi,
  );
  for (const m of neverPays) {
    if (m[1]) {
      rules.denyMerchants = [...new Set([...rules.denyMerchants, m[1].trim().toLowerCase()])];
      notes.push(`Deny-listed merchant: ${m[1]}`);
    }
  }

  const onlyFrom = text.match(/only (?:buy|shop) from ([^.\n]+)/i);
  if (onlyFrom && onlyFrom[1]) {
    rules.allowMerchants = onlyFrom[1]
      .split(/,|\band\b/i)
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
    notes.push(`Merchant allow-list: ${rules.allowMerchants.join(", ")}`);
  }

  const denyrCat = text.match(/(?:no|never|don't|do not|block)\s+(gambling|crypto|gaming|adult|cash ?advance)/i);
  if (denyrCat && denyrCat[1]) {
    const cat = denyrCat[1].toLowerCase().replace(/\s+/g, "_");
    rules.denyCategories = [...new Set([...rules.denyCategories, cat])];
    notes.push(`Category blocked: ${cat}`);
  }

  const velocity = text.match(/at most \$?(\d+(?:[.,]\d{1,2})?) per (hour|day)/i);
  if (velocity && velocity[1] && velocity[2]) {
    const amount = parseMoney("$" + velocity[1]);
    if (amount) {
      rules.velocityMaxMinor = amount.amountMinor;
      rules.velocityWindowHours = velocity[2].toLowerCase() === "day" ? 24 : 1;
      notes.push(`Velocity cap ${velocity[1]} per ${velocity[2]}`);
    }
  }

  if (notes.length === 0) {
    notes.push("No rules recognised - falling back to default guardrails");
  }

  const changes = (Object.keys(rules) as (keyof PolicyRules)[])
    .filter((k) => JSON.stringify(rules[k]) !== JSON.stringify(base[k]))
    .map((k) => ({ field: k, from: base[k], to: rules[k] }));

  return { rules, changes, notes };
}

export function describeRules(rules: PolicyRules): string[] {
  const lines = [
    `Spend at most $${(rules.monthlyBudgetMinor / 100).toFixed(2)} per month`,
    `Single purchase cap $${(rules.perTxnMaxMinor / 100).toFixed(2)}`,
    `Human approval above $${(rules.requireApprovalAboveMinor / 100).toFixed(2)}`,
    `${rules.velocityMaxMinor ? `Velocity cap $${(rules.velocityMaxMinor / 100).toFixed(2)} per ${rules.velocityWindowHours}h` : "No velocity cap"}`,
  ];
  if (rules.blockOnInjection) lines.push("Block suspected prompt-injection purchases");
  if (rules.denyMerchants.length) lines.push(`Never pay: ${rules.denyMerchants.join(", ")}`);
  if (rules.allowMerchants.length) lines.push(`Only pay: ${rules.allowMerchants.join(", ")}`);
  if (rules.denyCategories.length) lines.push(`Blocked categories: ${rules.denyCategories.join(", ")}`);
  return lines;
}
