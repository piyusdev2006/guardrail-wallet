/**
 * Protected API route wrapper with auth and rate limiting.
 * Usage: export const POST = withAuth(handler);
 */

import { auth } from "../auth/auth";
import { NextResponse } from "next/server";
import { checkRateLimit } from "../rate-limit";

export async function withAuth(
  handler: (request: Request, session: any) => Promise<Response>
) {
  return async (request: Request) => {
    const session = await auth();

    if (!session) {
      return NextResponse.json(
        { error: "Unauthorized - please sign in" },
        { status: 401 }
      );
    }

    // Rate limiting per user
    const userId = session.user?.id ?? "anonymous";
    const ip = request.headers.get("x-forwarded-for") ?? "anonymous";
    const rateLimit = await checkRateLimit(`api:${userId}:${ip}`);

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

    return handler(request, session);
  };
}

/**
 * API key validation middleware for programmatic access
 */
export async function validateApiKey(request: Request): Promise<{ valid: boolean; userId?: string }> {
  const apiKey = request.headers.get("x-api-key") ?? request.headers.get("authorization")?.replace("Bearer ", "");

  if (!apiKey) {
    return { valid: false };
  }

  // In production, validate against database stored hash
  // For now, check against env var
  if (apiKey === process.env.GUARDRAIL_API_KEY) {
    return { valid: true, userId: "api_user" };
  }

  return { valid: false };
}
