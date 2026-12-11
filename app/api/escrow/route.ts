import { NextResponse } from "next/server";
import { finishEscrow, startEscrow } from "../../../lib/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const body = (await request.json()) as { agentId?: string; task?: string; amountMinor?: number; merchant?: string; escrowId?: string; testsPassed?: boolean };
  if (body.escrowId) {
    try {
      const escrow = await finishEscrow(body.escrowId, Boolean(body.testsPassed));
      return NextResponse.json({ escrow });
    } catch (err) {
      return NextResponse.json({ error: (err as Error).message }, { status: 409 });
    }
  }
  if (!body.agentId || !body.task || !body.amountMinor || !body.merchant) {
    return NextResponse.json({ error: "agentId, task, amountMinor and merchant are required" }, { status: 400 });
  }
  const escrow = await startEscrow(body.agentId, {
    task: body.task,
    amountMinor: body.amountMinor,
    merchant: body.merchant,
  });
  return NextResponse.json({ escrow }, { status: 201 });
}
