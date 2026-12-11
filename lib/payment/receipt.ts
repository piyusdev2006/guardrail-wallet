import { createHmac, timingSafeEqual, randomBytes } from "node:crypto";

const RECEIPT_SECRET = process.env.AGENTSHIELD_RECEIPT_SECRET ?? "dev-secret-change-in-production";
const RECEIPT_TTL_MS = 15 * 60 * 1000; // 15 minutes

export interface ReceiptPayload {
  jti: string;              // single-use nonce
  agentId: string;
  amountMinor: number;
  currency: string;
  merchant: string;
  gatewayUrl: string;
  issuedAt: number;
  expiresAt: number;
}

function b64url(obj: unknown): string {
  return Buffer.from(JSON.stringify(obj)).toString("base64url");
}

function unb64url(str: string): unknown {
  return JSON.parse(Buffer.from(str, "base64url").toString("utf8"));
}

/**
 * Signs a payment receipt JWT. The receipt is the cryptographic proof an agent
 * presents to a paid API to unlock an HTTP 402 challenge. It is single-use
 * (jti nonce) and short-lived.
 */
export function signReceipt(payload: ReceiptPayload): string {
  const header = b64url({ alg: "HS256", typ: "JWT" });
  const body = b64url(payload);
  const signature = createHmac("sha256", RECEIPT_SECRET)
    .update(`${header}.${body}`)
    .digest("base64url");
  return `${header}.${body}.${signature}`;
}

/**
 * Verifies a receipt JWT signature and expiry. Returns null on any failure.
 */
export function verifyReceipt(token: string): ReceiptPayload | null {
  try {
    const parts = token.split(".");
    if (parts.length !== 3) return null;
    const [headerB64, bodyB64, sigB64] = parts;
    const expectedSig = createHmac("sha256", RECEIPT_SECRET)
      .update(`${headerB64}.${bodyB64}`)
      .digest("base64url");
    if (!timingSafeEqual(Buffer.from(sigB64, "base64url"), Buffer.from(expectedSig, "base64url"))) {
      return null;
    }
    const payload = unb64url(bodyB64) as ReceiptPayload;
    if (!payload || typeof payload.expiresAt !== "number") return null;
    if (Date.now() > payload.expiresAt) return null;
    return payload;
  } catch {
    return null;
  }
}

export function newJti(): string {
  return randomBytes(16).toString("hex");
}

export function newReceipt(overrides: {
  agentId: string;
  amountMinor: number;
  currency: string;
  merchant: string;
  gatewayUrl: string;
}): ReceiptPayload {
  const now = Date.now();
  return {
    jti: newJti(),
    agentId: overrides.agentId,
    amountMinor: overrides.amountMinor,
    currency: overrides.currency,
    merchant: overrides.merchant,
    gatewayUrl: overrides.gatewayUrl,
    issuedAt: now,
    expiresAt: now + RECEIPT_TTL_MS,
  };
}

export function receiptToToken(receipt: ReceiptPayload): string {
  return signReceipt(receipt);
}
