"use client";

import { useId } from "react";
import { Checkbox } from "@/components/ui/checkbox";

/**
 * Opt-in shown before card or ID photos go to the extraction service (Anthropic's API).
 * Consent is about transparency: it does not replace the business associate agreements
 * HIPAA needs with each vendor that handles these images (Anthropic, Vercel Blob, Neon, Twilio).
 */
export const CARD_READ_NOTICE = {
  card: "Photos of your insurance card are sent securely to our AI service provider, Anthropic, to read your carrier, name and member ID and fill in the form. They're used only for this booking and aren't used to train AI models.",
  documents:
    "Photos of your driver's license and insurance card are sent securely to our AI service provider, Anthropic, to read your details and fill in the form. They're used only for this booking and aren't used to train AI models.",
} as const;

export function CardReadConsent({
  checked,
  onChange,
  kind = "card",
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  kind?: keyof typeof CARD_READ_NOTICE;
}) {
  const id = useId();
  return (
    <label className="border-border bg-secondary/40 text-ink-2 flex items-start gap-2.5 rounded-xl border p-3 text-[13px] leading-[18px]">
      <Checkbox className="mt-0.5" checked={checked} onCheckedChange={(v) => onChange(v === true)} aria-describedby={id} />
      <span className="flex flex-col gap-1">
        <span className="font-medium">Read my card automatically</span>
        <span id={id} className="text-muted-foreground">
          {CARD_READ_NOTICE[kind]} Prefer not to? Type your details instead.
        </span>
      </span>
    </label>
  );
}
