import { TESTS } from "./appointment";

export type PaymentData = {
  mode: "self_pay" | "insurance" | null;
  /** Dollars, from "$95" in the text. */
  amount: number | null;
  test: string | null;
};

export const SELF_PAY_RE = /\b(self[- ]?pay(ing|ment)?|out of pocket|without insurance|no insurance|cash)\b/;
export const INSURANCE_PAY_RE = /\bpay(ing)?\s+(with|by|using|through|via)\s+(my\s+)?insurance\b|\b(bill|use)\s+(my\s+)?insurance\b/;

export function parsePayment(text: string): PaymentData {
  const t = text.toLowerCase();
  const mode = SELF_PAY_RE.test(t) ? "self_pay" : INSURANCE_PAY_RE.test(t) ? "insurance" : null;
  const m = t.match(/\$\s?(\d[\d,]*(?:\.\d{1,2})?)|(\d[\d,]*(?:\.\d{1,2})?)\s?(dollars|usd)\b/);
  const amount = m ? Number((m[1] ?? m[2]).replace(/,/g, "")) : null;
  const test = TESTS.find((d) => d.re.test(t))?.name ?? null;
  return { mode, amount, test };
}

export function completePayment(d: PaymentData) {
  return (d.mode ? 0.7 : 0) + (d.amount !== null ? 0.15 : 0) + (d.test ? 0.15 : 0);
}

export type CardBrand = "visa" | "mastercard" | "amex" | "discover" | null;

export function cardBrand(digits: string): CardBrand {
  if (/^4/.test(digits)) return "visa";
  if (/^(5[1-5]|2[2-7])/.test(digits)) return "mastercard";
  if (/^3[47]/.test(digits)) return "amex";
  if (/^6(011|5|4[4-9])/.test(digits)) return "discover";
  return null;
}

/** "4242424242424242" → "4242 4242 4242 4242"; Amex groups 4-6-5. */
export function formatCardNumber(raw: string) {
  const d = raw.replace(/\D/g, "");
  const amex = cardBrand(d) === "amex";
  const max = amex ? 15 : 16;
  const groups = amex ? [4, 6, 5] : [4, 4, 4, 4];
  const out: string[] = [];
  let i = 0;
  for (const g of groups) {
    if (i >= Math.min(d.length, max)) break;
    out.push(d.slice(i, i + g));
    i += g;
  }
  return out.join(" ");
}

export function luhn(digits: string) {
  let sum = 0;
  for (let i = 0; i < digits.length; i++) {
    let n = Number(digits[digits.length - 1 - i]);
    if (i % 2) n = n * 2 > 9 ? n * 2 - 9 : n * 2;
    sum += n;
  }
  return digits.length >= 13 && sum % 10 === 0;
}

/** "1228" → "12 / 28" */
export function formatExpiry(raw: string) {
  const d = raw.replace(/\D/g, "").slice(0, 4);
  return d.length > 2 ? `${d.slice(0, 2)} / ${d.slice(2)}` : d;
}

export function expiryValid(formatted: string, now = new Date()) {
  const m = formatted.match(/^(\d{2}) \/ (\d{2})$/);
  if (!m) return false;
  const month = Number(m[1]);
  const year = 2000 + Number(m[2]);
  if (month < 1 || month > 12) return false;
  return year > now.getFullYear() || (year === now.getFullYear() && month >= now.getMonth() + 1);
}
