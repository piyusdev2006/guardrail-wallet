import { NextResponse } from "next/server";
import { readLedger } from "../../../lib/store/ledger";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const status = new URL(request.url).searchParams.get("status");
  const ledger = await readLedger();
  const approvals = status ? ledger.approvals.filter((a) => a.status === status) : ledger.approvals;
  return NextResponse.json({ approvals });
}
