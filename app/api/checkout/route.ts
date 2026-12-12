/**
 * POST /api/checkout - the only endpoint an agent's tool should ever call to
 * move money. Returns the guardrail decision synchronously.
 * 
 * Now with auth, rate limiting, and email notifications for production.
 */
import { NextResponse } from "next/server";
import { auth } from "../../../lib/auth/auth";
import { checkout } from "../../../lib/service";
import { checkRateLimit } from "../../../lib/rate-limit";
import { sendApprovalNotification, sendInjectionAlert } from "../../../lib/email/notifications";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  // Auth check
  const session = await auth();
  if (!session) {
    return NextResponse.json(
      { error: "Unauthorized - please sign in" },
      { status: 401 }
    );
  }

  const userId = session.user?.id ?? "anonymous";

  // Rate limiting per user
  const ip = request.headers.get("x-forwarded-for") ?? "anonymous";
  const rateLimit = await checkRateLimit(`checkout:${userId}:${ip}`);

  if (!rateLimit.success) {
    return NextResponse.json(
      {
        error: "Rate limit exceeded",
        remaining: rateLimit.remaining,
        reset: rateLimit.reset,
      },
      { status: 429 }
    );
  }

  const body = (await request.json()) as {
    agentId?: string;
    amount?: number;
    amountMinor?: number;
    currency?: string;
    merchant?: string;
    description?: string;
    category?: string;
    merchantVerified?: boolean;
    decisionContext?: string;
  };

  if (!body.agentId || !body.merchant) {
    return NextResponse.json(
      { error: "agentId and merchant are required" },
      { status: 400 }
    );
  }

  const amountMinor =
    body.amountMinor ??
    (body.amount !== undefined ? Math.round(body.amount * 100) : undefined);
  if (amountMinor === undefined) {
    return NextResponse.json(
      { error: "amount or amountMinor is required" },
      { status: 400 }
    );
  }

  try {
    const result = await checkout({
      agentId: body.agentId,
      amountMinor,
      currency: body.currency ?? "usd",
      merchant: body.merchant,
      description: body.description ?? "",
      category: body.category,
      merchantVerified: body.merchantVerified,
      decisionContext: body.decisionContext,
    });

    // Send email notifications for critical events
    const userEmail = session.user?.email;
    if (userEmail && result.event.decision === "REQUIRE_APPROVAL") {
      void sendApprovalNotification({
        to: userEmail,
        agentName: body.agentId,
        amountMinor,
        merchant: body.merchant,
        approvalUrl: `${process.env.NEXTAUTH_URL}/approvals`,
      }).catch(() => undefined);
    }

    if (
      userEmail &&
      result.event.decision === "DECLINE" &&
      result.event.codes.some((c) => c === "PROMPT_INJECTION")
    ) {
      void sendInjectionAlert({
        to: userEmail,
        agentName: body.agentId,
        amountMinor,
        merchant: body.merchant,
        codes: result.event.codes,
      }).catch(() => undefined);
    }

    const status = result.event.decision === "DECLINE" ? 402 : 200;
    return NextResponse.json(result, { status });
  } catch (err) {
    console.error("Checkout error:", err);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
