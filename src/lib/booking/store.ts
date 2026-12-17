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
  return ["health questions for", ctx.test ? `a ${ctx.test.toLowerCase()}` : "a lab test", ctx.company && `at ${ctx.company}`, ctx.where && `near ${ctx.where}`]
    .filter(Boolean)
    .join(" ");
}

export function checkoutPhrase(ctx: BookingContext) {
  return ["checkout for", ctx.test ? `a ${ctx.test.toLowerCase()}` : "a lab test", ctx.company && `at ${ctx.company}`, ctx.where && `near ${ctx.where}`]
    .filter(Boolean)
    .join(" ");
}
