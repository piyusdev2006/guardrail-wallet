import assert from "node:assert/strict";
import { describe, it, before } from "node:test";
import {
  signReceipt,
  verifyReceipt,
  newReceipt,
  receiptToToken,
  newJti,
} from "../lib/payment/receipt";
import { nonceStore } from "../lib/payment/nonceStore";

describe("receipt JWT", () => {
  it("signs and verifies a valid receipt", () => {
    const receipt = newReceipt({
      agentId: "agt_123",
      amountMinor: 500,
      currency: "usd",
      merchant: "Alpha API",
      gatewayUrl: "http://localhost:3000/api/gateway/pay",
    });
    const token = receiptToToken(receipt);
    const payload = verifyReceipt(token);
    assert.ok(payload, "receipt should verify");
    assert.equal(payload!.jti, receipt.jti);
    assert.equal(payload!.agentId, "agt_123");
    assert.equal(payload!.amountMinor, 500);
  });

  it("rejects a tampered receipt", () => {
    const receipt = newReceipt({
      agentId: "agt_123",
      amountMinor: 500,
      currency: "usd",
      merchant: "Alpha API",
      gatewayUrl: "http://localhost:3000/api/gateway/pay",
    });
    const token = receiptToToken(receipt);
    const parts = token.split(".");
    // Re-encode the body with a different amount but keep the original signature
    const tamperedBody = Buffer.from(
      JSON.stringify({ ...JSON.parse(Buffer.from(parts[1], "base64url").toString()), amountMinor: 999999 })
    ).toString("base64url");
    const tampered = `${parts[0]}.${tamperedBody}.${parts[2]}`;
    assert.equal(verifyReceipt(tampered), null, "tampered receipt should not verify");
  });

  it("rejects an expired receipt", () => {
    const receipt = newReceipt({
      agentId: "agt_123",
      amountMinor: 500,
      currency: "usd",
      merchant: "Alpha API",
      gatewayUrl: "http://localhost:3000/api/gateway/pay",
    });
    // Force expiry to the past
    receipt.expiresAt = Date.now() - 1000;
    const token = receiptToToken(receipt);
    assert.equal(verifyReceipt(token), null, "expired receipt should not verify");
  });

  it("rejects a malformed token", () => {
    assert.equal(verifyReceipt("not-a-jwt"), null);
    assert.equal(verifyReceipt("a.b"), null);
    assert.equal(verifyReceipt(""), null);
  });

  it("generates unique JTI nonces", () => {
    const a = newJti();
    const b = newJti();
    assert.notEqual(a, b);
    assert.match(a, /^[0-9a-f]{32}$/);
  });
});

describe("nonce store (single-use)", () => {
  before(() => {
    nonceStore.clear();
  });

  it("marks a nonce as used on first call", () => {
    nonceStore.clear();
    assert.equal(nonceStore.markUsed("jti_abc"), true);
    assert.equal(nonceStore.isUsed("jti_abc"), true);
  });

  it("rejects replay of the same nonce", () => {
    assert.equal(nonceStore.markUsed("jti_abc"), false, "replay should be rejected");
  });

  it("allows a different nonce", () => {
    assert.equal(nonceStore.markUsed("jti_def"), true);
  });
});
