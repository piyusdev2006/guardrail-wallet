/**
 * Single-use nonce store for HTTP 402 receipt JTI redemption.
 *
 * In simulated/demo mode this is an in-memory Set. In production this swaps
 * behind Redis (SETNX + EXPIRE) so the same receipt cannot be presented twice.
 */
export class NonceStore {
  private used = new Set<string>();

  /** Returns true if the nonce was freshly marked (first use), false if already consumed. */
  markUsed(jti: string): boolean {
    if (this.used.has(jti)) return false;
    this.used.add(jti);
    return true;
  }

  isUsed(jti: string): boolean {
    return this.used.has(jti);
  }

  size(): number {
    return this.used.size;
  }

  clear(): void {
    this.used.clear();
  }
}

export const nonceStore = new NonceStore();
