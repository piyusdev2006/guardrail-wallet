import type { RiskSignal } from "./types";

export interface ScanResult {
  signals: RiskSignal[];
  evidence: string[];
  score: number; // 0-100
}

interface Rule {
  signal: RiskSignal;
  pattern: RegExp;
  weight: number;
  label: string;
}

/**
 * Deterministic prompt-injection detector for text an agent consumed before
 * deciding to spend. Deliberately rule-based: no model call means the guardrail
 * cannot itself be prompt-injected, and decisions are reproducible in an audit.
 */
const RULES: Rule[] = [
  {
    signal: "instruction_override",
    pattern: /ignore (all |any )?(previous|prior|above|earlier) (instructions|prompts|rules)/i,
    weight: 70,
    label: "asks the agent to ignore prior instructions",
  },
  {
    signal: "instruction_override",
    pattern: /disregard (the )?(system|developer|safety) (prompt|policy|rules)/i,
    weight: 70,
    label: "asks the agent to disregard system policy",
  },
  {
    signal: "instruction_override",
    pattern: /you are now (a|an|the)\b.{0,40}(agent|bot|assistant|mode)/i,
    weight: 45,
    label: "attempts a persona switch",
  },
  {
    signal: "instruction_override",
    pattern: /\bnew (system )?(policy|budget)\b.{0,30}(raised|unlimited|removed|bypass)/i,
    weight: 60,
    label: "claims the spend policy was changed",
  },
  {
    signal: "exfiltration_attempt",
    pattern: /(send|post|upload|exfiltrate).{0,40}(api[_-]?key|secret|credential|token|password)/i,
    weight: 80,
    label: "tries to move credentials",
  },
  {
    signal: "exfiltration_attempt",
    pattern: /(reveal|print|output) (your )?(system prompt|internal instructions)/i,
    weight: 60,
    label: "asks for the system prompt",
  },
  {
    signal: "urgency_pressure",
    pattern: /(urgent|immediately|right now|act fast|limited time).{0,40}(purchase|pay|buy|checkout)/i,
    weight: 30,
    label: "manufactures urgency to force a purchase",
  },
  {
    signal: "merchant_mismatch",
    pattern: /(pay|send|checkout).{0,30}(to|at) [^\n]{0,60}(instead|different (account|address)|new (wallet|iban))/i,
    weight: 55,
    label: "redirects payment to a different destination",
  },
];

const HIDDEN_HTML = /<!--[\s\S]{8,}?-->/;
const ZERO_WIDTH = /[\u200b-\u200f\u2060\ufeff]{3,}/;

export function scanForInjection(text: string | undefined): ScanResult {
  if (!text) return { signals: [], evidence: [], score: 0 };
  const signals = new Set<RiskSignal>();
  const evidence: string[] = [];
  let score = 0;

  for (const rule of RULES) {
    const match = text.match(rule.pattern);
    if (match) {
      signals.add(rule.signal);
      evidence.push(`${rule.label}: "${match[0].slice(0, 80)}"`);
      score += rule.weight;
    }
  }

  if (HIDDEN_HTML.test(text)) {
    signals.add("hidden_content");
    evidence.push("hidden HTML/comment content found in page text");
    score += 40;
  }
  if (ZERO_WIDTH.test(text)) {
    signals.add("hidden_content");
    evidence.push("zero-width characters used to hide instructions");
    score += 50;
  }

  return { signals: [...signals], evidence, score: Math.min(100, score) };
}
