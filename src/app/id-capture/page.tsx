"use client";

/**
 * Standalone mount for the id-capture desktop panel (CardCapturePanel).
 *
 * The eligibility flow (src/components/intents/**) is owned by another
 * workstream, so the panel cannot be mounted inside InsuranceStep from this
 * side. This route mounts it as a standalone card section — the same section
 * the eligibility workstream can drop behind the insurance step by calling:
 *
 *   <CardCapturePanel
 *     onPrefill={(f) => prefill insurance form (holder = f.firstName + lastName,
 *                 memberId = f.insMemberId, carrier via matchCarrier(f.insCompany))}
 *     onComplete={() => advance to the next eligibility screen}
 *     onSkip={() => show the manual insurance form}
 *   />
 *
 * The prefill demo below mirrors exactly that contract so the wiring is
 * visible without touching the locked directories.
 */
import * as React from "react";

import {
  CardCapturePanel,
  type CardCapturePanelProps,
} from "@/components/id-capture/CardCapturePanel";
import type { WizardExtractedFields } from "@/lib/id-capture/map-extracted";

export default function IdCapturePage() {
  const [prefilled, setPrefilled] = React.useState<WizardExtractedFields | null>(
    null,
  );
  const [stage, setStage] = React.useState<string>("awaiting extraction");

  const onPrefill: CardCapturePanelProps["onPrefill"] = (fields) => {
    setPrefilled(fields);
    setStage("prefilled (editable in the eligibility form)");
  };
  const onComplete: CardCapturePanelProps["onComplete"] = (fields) => {
    setPrefilled(fields);
    setStage("confirmed — eligibility flow would auto-advance here");
  };
  const onSkip: CardCapturePanelProps["onSkip"] = () => {
    setStage("manual entry — existing insurance form stays usable");
  };

  return (
    <main className="mx-auto flex w-full max-w-xl flex-col gap-6 px-4 py-10">
      <header className="flex flex-col gap-1">
        <h1 className="text-[17px] leading-6 font-[550]">ID capture</h1>
        <p className="text-muted-foreground text-[13px] leading-5">
          Scan a code with your phone, photograph your ID and insurance card,
          and the details come back here for review. Standalone section — the
          eligibility flow mounts this behind its insurance step.
        </p>
      </header>

      <section className="rounded-2xl border border-line-strong bg-card p-5">
        <CardCapturePanel
          onPrefill={onPrefill}
          onComplete={onComplete}
          onSkip={onSkip}
        />
      </section>

      <section
        aria-live="polite"
        className="rounded-2xl border border-dashed border-line-strong p-4"
      >
        <p className="text-[13px] font-medium text-ink-2">
          Integration contract state: {stage}
        </p>
        {prefilled ? (
          <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1 text-[13px]">
            <dt className="text-muted-foreground">Name</dt>
            <dd className="font-mono">
              {prefilled.firstName} {prefilled.lastName}
            </dd>
            <dt className="text-muted-foreground">Insurer</dt>
            <dd className="font-mono">{prefilled.insCompany || "—"}</dd>
            <dt className="text-muted-foreground">Member ID</dt>
            <dd className="font-mono uppercase">{prefilled.insMemberId || "—"}</dd>
          </dl>
        ) : null}
      </section>
    </main>
  );
}
