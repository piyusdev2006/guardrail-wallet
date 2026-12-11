import { resetLedger, mutate } from "../lib/store/ledger";
import { parsePolicy } from "../lib/policy/nl";
import { provisionVirtualCard } from "../lib/stripe/issuing";
import { id, now } from "../lib/ids";
import { DEMO_BEATS } from "../lib/scenarios";
import { checkout } from "../lib/service";

async function main() {
  await resetLedger();
  const policy = "Buy cloud and API credits up to $50/month, cap each transaction at $25, require approval above $20, block injection, never pay FastOpenAINodes.example";
  const { rules } = parsePolicy(policy);
  const agentId = id("agt");
  const card = await provisionVirtualCard("Support Copilot", rules.monthlyBudgetMinor);
  await mutate((l) => {
    l.agents.push({
      id: agentId,
      name: "Support Copilot",
      kind: "support",
      model: "gpt-4o",
      status: "active",
      policyText: policy,
      rules,
      rail: "issuing",
      cardholderId: card.cardholderId,
      cardId: card.cardId,
      cardLast4: card.last4,
      createdAt: now(),
    });
    l.audit.unshift({ id: id("aud"), at: now(), actor: "seed", action: "agent.created", subject: agentId, detail: {} });
  });

  for (const beat of DEMO_BEATS) {
    const { event } = await checkout({ ...beat.intent, agentId });
    console.log(`${beat.label.padEnd(18)} ${event.decision.padEnd(17)} ${event.codes.join(",")}`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
