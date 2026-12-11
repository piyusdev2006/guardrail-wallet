import { NextResponse } from "next/server";
import { resolveApproval } from "../../../../lib/service";

type Ctx = { params: Promise<{ id: string }> };

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request, { params }: Ctx) {
  const { id } = await params;
  const body = (await request.json()) as { action?: "approve" | "reject"; note?: string; resolvedBy?: string };
  if (body.action !== "approve" && body.action !== "reject") {
    return NextResponse.json({ error: "action must be approve or reject" }, { status: 400 });
  }
  try {
    const result = await resolveApproval(id, body.action, body.resolvedBy ?? "founder", body.note);
    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json({ error: (err as Error).message }, { status: 409 });
  }
}
