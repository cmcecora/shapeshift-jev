import type { Answers } from "./questions";

/**
 * What a booking carries from card to card in the new flow. Each card hands off by
 * replacing the input text, so the context is keyed by that text: if the person types
 * something else, the context no longer applies and the card falls back to parsing.
 */
export type BookingContext = {
  test: string | null;
  company: string | null;
  where: string | null;
  answers?: Answers;
  /** Symptoms named in the original search, pre-ticked on the health questions. */
  searched?: string[];
  /** From the eligibility check, when the booking came through it. */
  insurance?: { carrier: string; memberId: string; holder: string };
  /** Checkout sent the person to the eligibility check (Insurance + Continue); come back to it after. */
  fromCheckout?: boolean;
  /** Phone typed on the eligibility screen, prefilled into the checkout account. */
  phone?: string;
};

const byText = new Map<string, BookingContext>();

export const booking = {
  set(text: string, ctx: BookingContext) {
    byText.set(text.trim(), ctx);
  },
  get(text: string | undefined): BookingContext | null {
    return text ? (byText.get(text.trim()) ?? null) : null;
  },
};

/** The handoff phrases, kept in one place so the cards and tests agree. */
export function questionnairePhrase(ctx: BookingContext) {
  return [
    "health questions for",
    ctx.test ? `a ${ctx.test.toLowerCase()}` : "a lab test",
    ctx.company && `at ${ctx.company}`,
    ctx.where && `near ${ctx.where}`,
  ]
    .filter(Boolean)
    .join(" ");
}

/** Checkout's Insurance choice runs the eligibility card for the same test. No ZIP: it could read as a member ID. */
export function eligibilityPhrase(ctx: BookingContext) {
  return ["insurance eligibility for", ctx.test ? `a ${ctx.test.toLowerCase()}` : "a lab test"].join(" ");
}

export function checkoutPhrase(ctx: BookingContext) {
  return [
    "checkout for",
    ctx.test ? `a ${ctx.test.toLowerCase()}` : "a lab test",
    ctx.company && `at ${ctx.company}`,
    ctx.where && `near ${ctx.where}`,
    // Reads as the insurance plan in the payment parser.
    ctx.insurance && "paying with my insurance",
  ]
    .filter(Boolean)
    .join(" ");
}
