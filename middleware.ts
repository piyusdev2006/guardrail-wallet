/**
 * Middleware for Next.js - protects routes with NextAuth.
 * Public routes: /auth/*, /api/auth/*, /api/paid/signals, /api/demo/402
 * Protected: everything else
 */

import { NextResponse } from "next/server";
import { getToken } from "next-auth/jwt";

export async function middleware(req: any) {
  const token = await getToken({ req, secret: process.env.NEXTAUTH_SECRET });
  const { pathname } = req.nextUrl;

  // Public routes - no auth required
  if (pathname.startsWith("/auth")) return NextResponse.next();
  if (pathname.startsWith("/api/auth")) return NextResponse.next();
  if (pathname === "/api/paid/signals") return NextResponse.next();
  if (pathname === "/api/demo/402") return NextResponse.next();
  if (pathname === "/api/webhooks/stripe") return NextResponse.next();
  if (pathname === "/" || pathname === "/favicon.ico") return NextResponse.next();

  // All API routes require auth
  if (pathname.startsWith("/api/")) {
    if (!token) {
      return NextResponse.json(
        { error: "Unauthorized - please sign in" },
        { status: 401 }
      );
    }
    return NextResponse.next();
  }

  // All page routes require auth
  if (!token) {
    const loginUrl = new URL("/auth/signin", req.nextUrl);
    loginUrl.searchParams.set("callbackUrl", pathname);
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.png$|.*\\.css$|.*\\.js$).*)"],
};
