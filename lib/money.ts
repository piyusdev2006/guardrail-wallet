/**
 * Money is always stored and compared in integer minor units (cents).
 * Never do arithmetic on floats for balances.
 */

export type Currency = "usd" | "eur" | "inr" | "gbp";

export const ZERO_DECIMAL_CURRENCIES = new Set(["jpy", "krw"]);

export function toMinor(amount: number, currency: string = "usd"): number {
  if (!Number.isFinite(amount)) throw new Error(`invalid amount: ${amount}`);
  if (ZERO_DECIMAL_CURRENCIES.has(currency.toLowerCase())) return Math.round(amount);
  // Round half-up without float drift on values like 10.005
  return Math.round((amount + Number.EPSILON) * 100);
}

export function toMajor(amountMinor: number, currency: string = "usd"): number {
  if (ZERO_DECIMAL_CURRENCIES.has(currency.toLowerCase())) return amountMinor;
  return amountMinor / 100;
}

export function parseMoney(text: string): { amountMinor: number; currency: Currency } | null {
  const m = text
    .trim()
    .toLowerCase()
    .match(/(?:\$|usd\s*)(\d+(?:[.,]\d{1,2})?)|(\d+(?:[.,]\d{1,2})?)\s*(?:usd|dollars?)/);
  if (!m) return null;
  const raw = (m[1] ?? m[2]).replace(",", ".");
  if (raw === undefined) return null;
  return { amountMinor: toMinor(parseFloat(raw), "usd"), currency: "usd" };
}

export function formatMinor(amountMinor: number, currency: string = "usd"): string {
  const major = toMajor(amountMinor, currency);
  const symbols: Record<string, string> = { usd: "$", eur: "€", inr: "₹", gbp: "£" };
  const symbol = symbols[currency.toLowerCase()] ?? currency.toUpperCase() + " ";
  return `${symbol}${major.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}
