"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { formatMinor } from "../lib/money";
import type { Ledger } from "../lib/store/types";
import { DEMO_BEATS } from "../lib/scenarios";
import { BudgetMeter, CodePill, Pill, decisionLabel, decisionTone } from "./components/ui";

interface Dashboard {
  mode: "live" | "simulated";
  agents: Ledger["agents"];
  events: Ledger["events"];
  approvals: Ledger["approvals"];
  spts: Ledger["spts"];
  escrows: Ledger["escrows"];
  audit: Ledger["audit"];
}

const TABS = ["Overview", "Guardrails", "Approvals", "Tokens & Escrow", "Playground", "Audit"] as const;
type Tab = (typeof TABS)[number];

export default function Page() {
  const [data, setData] = useState<Dashboard | null>(null);
  const [tab, setTab] = useState<Tab>("Overview");
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<{ tone: "ok" | "bad" | "info"; text: string } | null>(null);

  const refresh = useCallback(async () => {
    const res = await fetch("/api/dashboard", { cache: "no-store" });
    setData((await res.json()) as Dashboard);
  }, []);

  useEffect(() => {
    void refresh();
    const timer = setInterval(() => void refresh(), 4000);
    return () => clearInterval(timer);
  }, [refresh]);

  const agent = data?.agents[0];
  const openApprovals = data?.approvals.filter((a) => a.status === "open") ?? [];
  const stats = useMemo(() => {
    if (!data || !agent) return null;
    const approved = data.events.filter((e) => e.agentId === agent.id && (e.status === "approved" || e.status === "released"));
    const blocked = data.events.filter((e) => e.agentId === agent.id && e.status === "declined");
    const spent = approved.reduce((s, e) => s + e.amountMinor, 0);
    const held = data.events.filter((e) => e.agentId === agent.id && e.status === "pending_approval").reduce((s, e) => s + e.amountMinor, 0);
    const prevented = blocked.reduce((s, e) => s + e.amountMinor, 0);
    return { approved: approved.length, blocked: blocked.length, spent, held, prevented };
  }, [data, agent]);

  async function post(url: string, body: unknown) {
    setBusy(true);
    try {
      const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      const json = await res.json();
      await refresh();
      return { ok: res.ok, json };
    } finally {
      setBusy(false);
    }
  }

  async function runBeat(beat: (typeof DEMO_BEATS)[number]) {
    if (!agent) return;
    const { json } = await post("/api/checkout", { ...beat.intent, agentId: agent.id });
    const decision = json.event?.decision as string | undefined;
    setToast({
      tone: decision === "DECLINE" ? "bad" : decision === "REQUIRE_APPROVAL" ? "info" : "ok",
      text: `${beat.label}: ${decision ? decisionLabel(decision) : "error"} - ${(json.event?.codes ?? []).join(", ")}`,
    });
  }

  async function runDemo() {
    setBusy(true);
    try {
      const res = await fetch("/api/demo/run", { method: "POST" });
      const json = await res.json();
      const matched = json.results.filter((r: { decision: string; expected: string }) => r.decision === r.expected).length;
      setToast({ tone: matched === json.results.length ? "ok" : "info", text: `Demo complete: ${matched}/${json.results.length} beats matched expected guardrail outcome.` });
      await refresh();
    } finally {
      setBusy(false);
    }
  }

  if (!data)
    return (
      <div className="shell">
        <aside className="side" />
        <main className="main">
          <div className="empty">Loading Guardrail Wallet...</div>
        </main>
      </div>
    );

  return (
    <div className="shell">
      <aside className="side">
        <div className="brand">
          <span className="brand-dot" />
          Guardrail Wallet
        </div>
        <div className="brand-sub">Spend governance for AI agents</div>
        <nav className="nav">
          {TABS.map((t) => (
            <a key={t} href="#" className={t === tab ? "active" : ""} onClick={(e) => { e.preventDefault(); setTab(t); }}>
              {t}
              {t === "Approvals" && openApprovals.length > 0 ? ` (${openApprovals.length})` : ""}
            </a>
          ))}
        </nav>
        <div className="rail-pill">
          Stripe rail: <b>{data.mode === "live" ? "sandbox" : "simulated"}</b>
          <br />
          {data.mode === "live" ? "Issuing + SPT test helpers" : "No key set - deterministic mode"}
        </div>
      </aside>

      <main className="main">
        <div className="between">
          <div>
            <h1 className="h1">Agent spend control</h1>
            <p className="sub">
              {agent ? `${agent.name} · ${agent.model} · card •••• ${agent.cardLast4 ?? "----"}` : "No agent yet - run the demo"}
            </p>
          </div>
          <div className="row">
            {agent && (
              <button
                className="btn danger"
                disabled={!agent || busy}
                onClick={async () => {
                  const next = agent.status === "active" ? "paused" : "active";
                  await post(`/api/agents/${agent.id}`, { status: next });
                  setToast({ tone: next === "paused" ? "bad" : "ok", text: next === "paused" ? "Card frozen: every future purchase will be declined." : "Agent resumed." });
                }}
              >
                {agent.status === "active" ? "Freeze agent" : "Resume agent"}
              </button>
            )}
            <button className="btn primary" disabled={busy} onClick={runDemo}>
              Run 4-beat demo
            </button>
          </div>
        </div>

        {toast && (
          <div className={`banner ${toast.tone}`} style={{ marginBottom: 14 }} onClick={() => setToast(null)}>
            {toast.text}
          </div>
        )}
        {agent && agent.status !== "active" && (
          <div className="banner bad pulse" style={{ marginBottom: 14 }}>
            This agent is {agent.status}. Its virtual card is inactive and the guardrail declines every checkout.
          </div>
        )}

        <div className="grid g4">
          <div className="card">
            <h3>Monthly budget</h3>
            {agent && stats ? (
              <BudgetMeter spent={stats.spent} pending={stats.held} budget={agent.rules.monthlyBudgetMinor} />
            ) : (
              <div className="muted">No agent</div>
            )}
          </div>
          <div className="card">
            <h3>Purchases approved</h3>
            <div className="kpi">{stats?.approved ?? 0}</div>
            <div className="kpi-sub">auto or human approved</div>
          </div>
          <div className="card">
            <h3>Blocked attempts</h3>
            <div className="kpi" style={{ color: "var(--bad)" }}>{stats?.blocked ?? 0}</div>
            <div className="kpi-sub">{formatMinor(stats?.prevented ?? 0)} prevented</div>
          </div>
          <div className="card">
            <h3>Waiting on a human</h3>
            <div className="kpi" style={{ color: openApprovals.length ? "var(--warn)" : undefined }}>{openApprovals.length}</div>
            <div className="kpi-sub">{formatMinor(stats?.held ?? 0)} held</div>
          </div>
        </div>

        {tab === "Overview" && (
          <>
            <div className="section-title">Live agent activity</div>
            <div className="card">
              <div className="list">
                {data.events.length === 0 && <div className="empty">No activity yet. Click "Run 4-beat demo".</div>}
                {data.events.slice(0, 20).map((e) => (
                  <div className="item" key={e.id}>
                    <div>
                      <div className="title">
                        {e.intent.merchant} wants {formatMinor(e.amountMinor)} <span className="muted">for {e.intent.description || "unlabelled purchase"}</span>
                      </div>
                      <div className="meta">
                        {new Date(e.createdAt).toLocaleString()} · {e.decision === "DECLINE" ? "card declined" : e.decision === "APPROVE" ? "card authorized" : "held"}
                        {e.stripe?.authorizationId ? ` · ${e.stripe.authorizationId}` : ""}
                      </div>
                      {e.decision !== "APPROVE" && <div className="why">{e.reasons.join(" · ")}</div>}
                      <div className="row" style={{ justifyContent: "flex-start", marginTop: 6, flexWrap: "wrap" }}>
                        {e.codes.map((c) => (
                          <CodePill key={c} code={c} />
                        ))}
                        {e.signals.map((s) => (
                          <Pill key={s} tone="bad">{s}</Pill>
                        ))}
                      </div>
                    </div>
                    <Pill tone={decisionTone(e.decision)}>{decisionLabel(e.decision)}</Pill>
                  </div>
                ))}
              </div>
            </div>
          </>
        )}

        {tab === "Guardrails" && agent && (
          <GuardrailsTab
            key={agent.policyText}
            agent={agent}
            busy={busy}
            onSave={async (text) => {
              await post(`/api/agents/${agent.id}`, { policyText: text });
              setToast({ tone: "ok", text: "Policy recompiled and applied." });
            }}
          />
        )}

        {tab === "Approvals" && (
          <>
            <div className="section-title">Approval inbox</div>
            <div className="card">
              <div className="list">
                {data.approvals.length === 0 && <div className="empty">Nothing waiting. Over-threshold purchases land here.</div>}
                {data.approvals.map((a) => (
                  <div className="item" key={a.id}>
                    <div>
                      <div className="title">
                        {a.intent.merchant} · {formatMinor(a.intent.amountMinor)}
                      </div>
                      <div className="meta">
                        {a.intent.description} · requested {new Date(a.requestedAt).toLocaleString()} · {a.status}
                        {a.resolvedBy ? ` by ${a.resolvedBy}` : ""}
                      </div>
                      <div className="row" style={{ justifyContent: "flex-start", marginTop: 6, flexWrap: "wrap" }}>
                        {a.decisionCodes.map((c) => (
                          <CodePill key={c} code={c} />
                        ))}
                      </div>
                    </div>
                    {a.status === "open" ? (
                      <div className="row">
                        <button className="btn" disabled={busy} onClick={async () => { await post(`/api/approvals/${a.id}`, { action: "reject", note: "rejected in inbox" }); setToast({ tone: "bad", text: "Purchase rejected." }); }}>
                          Reject
                        </button>
                        <button className="btn primary" disabled={busy} onClick={async () => { await post(`/api/approvals/${a.id}`, { action: "approve", resolvedBy: "founder" }); setToast({ tone: "ok", text: "Approved. Funds created on the Stripe rail." }); }}>
                          Approve
                        </button>
                      </div>
                    ) : (
                      <Pill tone={a.status === "approved" ? "ok" : "bad"}>{a.status}</Pill>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </>
        )}

        {tab === "Tokens & Escrow" && agent && (
          <>
            <div className="section-title">Scoped Shared Payment Tokens</div>
            <div className="card">
              <div className="row" style={{ marginBottom: 10 }}>
                <div className="muted">A token is valid for one merchant, up to a max amount, expiring in 15 minutes.</div>
                <button
                  className="btn primary"
                  disabled={busy}
                  onClick={async () => {
                    const { json } = await post("/api/spt", { agentId: agent.id, amountMinor: 500, merchant: "Perplexity API", description: "50 searches" });
                    setToast({ tone: "ok", text: `Token issued: max ${formatMinor(json.spt.maxAmountMinor)}, expires ${new Date(json.spt.expiresAt).toLocaleTimeString()}` });
                  }}
                >
                  Issue $5 token
                </button>
              </div>
              <div className="list">
                {data.spts.length === 0 && <div className="empty">No tokens yet.</div>}
                {data.spts.map((s) => (
                  <div className="item" key={s.id}>
                    <div>
                      <div className="title">{s.merchant} <span className="mono muted">{s.stripeTokenId}</span></div>
                      <div className="meta">max {formatMinor(s.maxAmountMinor)} · expires {new Date(s.expiresAt).toLocaleTimeString()} · {s.mode}</div>
                    </div>
                    <Pill tone={s.status === "consumed" ? "ok" : s.status === "issued" ? "accent" : "bad"}>{s.status}</Pill>
                  </div>
                ))}
              </div>
            </div>

            <div className="section-title">Verified escrow (verify-before-capture)</div>
            <div className="card">
              <div className="row" style={{ marginBottom: 10 }}>
                <div className="muted">Manual-capture PaymentIntent: authorise now, capture only if the judge passes the tests.</div>
                <button
                  className="btn primary"
                  disabled={busy}
                  onClick={async () => {
                    const { json } = await post("/api/escrow", { agentId: agent.id, task: "write sum.ts with passing unit tests", amountMinor: 3000, merchant: "AgentDev" });
                    setToast({ tone: "info", text: `Escrow authorised: ${json.escrow.paymentIntentId}` });
                  }}
                >
                  Start $30 escrow
                </button>
              </div>
              <div className="list">
                {data.escrows.length === 0 && <div className="empty">No escrows.</div>}
                {data.escrows.map((e) => (
                  <div className="item" key={e.id}>
                    <div>
                      <div className="title">{e.task}</div>
                      <div className="meta">{formatMinor(e.amountMinor)} · {e.paymentIntentId} · {e.mode}</div>
                    </div>
                    {e.status === "authorized" ? (
                      <div className="row">
                        <button className="btn" disabled={busy} onClick={async () => { await post("/api/escrow", { escrowId: e.id, testsPassed: false }); setToast({ tone: "bad", text: "Judge failed: hold released, seller not paid." }); }}>
                          Tests fail
                        </button>
                        <button className="btn primary" disabled={busy} onClick={async () => { await post("/api/escrow", { escrowId: e.id, testsPassed: true }); setToast({ tone: "ok", text: "Tests passed: funds captured to the seller." }); }}>
                          Tests pass
                        </button>
                      </div>
                    ) : (
                      <Pill tone={e.status === "captured" ? "ok" : "bad"}>{e.status}</Pill>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </>
        )}

        {tab === "Playground" && agent && (
          <>
            <div className="section-title">Story beats</div>
            <div className="card">
              <div className="list">
                {DEMO_BEATS.map((beat) => (
                  <div className="item" key={beat.label}>
                    <div>
                      <div className="title">
                        {beat.label}: {beat.intent.merchant} · {formatMinor(beat.intent.amountMinor)}
                      </div>
                      <div className="why">{beat.narrative}</div>
                      <div className="meta">expected: {decisionLabel(beat.expect)}</div>
                    </div>
                    <button className="btn" disabled={busy} onClick={() => runBeat(beat)}>Run</button>
                  </div>
                ))}
              </div>
            </div>
            <div className="section-title">From an agent&apos;s shell</div>
            <pre className="code">{`curl -X POST localhost:3000/api/checkout \\
  -H 'content-type: application/json' \\
  -d '{"agentId":"${agent.id}","amount":8,"merchant":"OpenAI API","decisionContext":"Pricing page"}'`}</pre>
          </>
        )}

        {tab === "Audit" && (
          <>
            <div className="section-title">Audit trail (append-only, exportable)</div>
            <div className="card">
              <div className="list">
                {data.audit.length === 0 && <div className="empty">No audit entries yet.</div>}
                {data.audit.map((a) => (
                  <div className="item" key={a.id}>
                    <div>
                      <div className="title mono">{a.action}</div>
                      <div className="meta">{a.actor} → {a.subject} · {new Date(a.at).toLocaleString()}</div>
                      <div className="meta mono">{JSON.stringify(a.detail).slice(0, 240)}</div>
                    </div>
                    <span className="muted mono">{a.id.slice(0, 10)}</span>
                  </div>
                ))}
              </div>
            </div>
          </>
        )}
      </main>
    </div>
  );
}

function GuardrailsTab({
  agent,
  busy,
  onSave,
}: {
  agent: Ledger["agents"][number];
  busy: boolean;
  onSave: (text: string) => Promise<void>;
}) {
  const [text, setText] = useState(agent.policyText);
  const rules = agent.rules;
  return (
    <>
      <div className="section-title">Describe your policy in English</div>
      <div className="card">
        <textarea rows={4} value={text} onChange={(e) => setText(e.target.value)} />
        <div className="row" style={{ marginTop: 10 }}>
          <span className="muted">Compiles deterministically into the typed rules on the right. Every change is diffed into the audit log.</span>
          <button className="btn primary" disabled={busy || text === agent.policyText} onClick={() => onSave(text)}>
            Compile &amp; apply
          </button>
        </div>
      </div>
      <div className="grid g2" style={{ marginTop: 14 }}>
        <div className="card">
          <h3>Compiled rules</h3>
          <div className="list">
            <RuleRow k="Monthly budget" v={formatMinor(rules.monthlyBudgetMinor)} />
            <RuleRow k="Per purchase cap" v={formatMinor(rules.perTxnMaxMinor)} />
            <RuleRow k="Human approval above" v={formatMinor(rules.requireApprovalAboveMinor)} />
            <RuleRow k="Velocity" v={`${formatMinor(rules.velocityMaxMinor)} / ${rules.velocityWindowHours}h`} />
            <RuleRow k="Prompt injection" v={rules.blockOnInjection ? "blocked" : "allowed"} />
            <RuleRow k="Deny-list" v={rules.denyMerchants.join(", ") || "none"} />
            <RuleRow k="Allow-list" v={rules.allowMerchants.join(", ") || "any merchant"} />
            <RuleRow k="Blocked categories" v={rules.denyCategories.join(", ") || "none"} />
            <RuleRow k="Unverified merchants" v={rules.unverifiedMerchantsRequireApproval ? "approval" : "allowed"} />
          </div>
        </div>
        <div className="card">
          <h3>Try these sentences</h3>
          <pre className="code">{`Buy API credits up to $50/month,
cap each transaction at $25,
require approval above $20,
block injection,
never pay FastOpenAINodes.example`}</pre>
          <div className="muted">Deny-list matches merchant substrings. Allow-list means no other merchant can be paid.</div>
        </div>
      </div>
    </>
  );
}

function RuleRow({ k, v }: { k: string; v: string }) {
  return (
    <div className="row" style={{ padding: "7px 0", borderBottom: "1px solid var(--line)" }}>
      <span className="muted">{k}</span>
      <span className="mono">{v}</span>
    </div>
  );
}
