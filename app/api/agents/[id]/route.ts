import { NextResponse } from "next/server";
import { mutate, readLedger } from "../../../../lib/store/ledger";
import { updatePolicy } from "../../../../lib/service";
import { freezeCard } from "../../../../lib/stripe/issuing";

type Ctx = { params: Promise<{ id: string }> };

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: Ctx) {
  const { id } = await params;
  const ledger = await readLedger();
  const agent = ledger.agents.find((a) => a.id === id);
  if (!agent) return NextResponse.json({ error: "not found" }, { status: 404 });
  return NextResponse.json({ agent });
}

export async function PATCH(request: Request, { params }: Ctx) {
  const { id } = await params;
  const body = (await request.json()) as { policyText?: string; status?: "active" | "paused" | "revoked" };

  if (body.policyText) {
    const agent = await updatePolicy(id, body.policyText);
    return NextResponse.json({ agent });
  }

  if (body.status) {
    const ledger = await readLedger();
    const current = ledger.agents.find((a) => a.id === id);
    if (!current) return NextResponse.json({ error: "not found" }, { status: 404 });
    if (body.status !== "active") await freezeCard(current.cardId);
    await mutate((l) => {
      const a = l.agents.find((x) => x.id === id);
      if (!a) return;
      a.status = body.status!;
      l.audit.unshift({
        id: `aud_${Date.now()}`,
        at: new Date().toISOString(),
        actor: "founder",
        action: `agent.${body.status}`,
        subject: id,
        detail: { cardFrozen: Boolean(current.cardId) },
      });
    });
    const updated = (await readLedger()).agents.find((a) => a.id === id)!;
    return NextResponse.json({ agent: updated });
  }

  return NextResponse.json({ error: "policyText or status required" }, { status: 400 });
}
