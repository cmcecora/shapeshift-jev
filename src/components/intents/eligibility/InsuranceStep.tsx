"use client";

import { AnimatePresence, motion, useReducedMotion, type Variants } from "motion/react";
import { useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { CardCapturePanel } from "@/components/id-capture/CardCapturePanel";
import { Input } from "@/components/ui/input";
import type { WizardExtractedFields } from "@/lib/id-capture/map-extracted";
import { CARRIER_TILES, matchCarrier, type Carrier } from "@/lib/carriers";
import type { EligibilityStatus } from "@/lib/eligibility";
import type { EligibilityData } from "@/lib/parse/eligibility";
import { CARRIERS } from "@/lib/parse/insurance";
import { ContinueButton, FlowItem, FlowScreen, useSeeded } from "../shared";
import { UploadSlot } from "../UploadSlot";
import { CarrierTile } from "./CarrierTile";
import { SimpleManualView, UploadImagesView } from "./UpdatedViews";
import { canContinueManual, moveTile } from "./flow";

const LF = "#4a2d9c";
/** Spec section 2: the carrier tiles cascade in 30 ms apart (20 of them, so not the 90 ms screen stagger). */
const TILE_STAGGER = 0.03;
const tileGrid: Variants = { hidden: {}, show: { transition: { staggerChildren: TILE_STAGGER } } };

/** capture (phone/QR, default) → upload (the original two-photo layout) → manual (carrier grid). */
export type View = "capture" | "upload" | "manual";
export type InsuranceError = Exclude<EligibilityStatus, "active">;

/**
 * The step's field state. It lives in the card, not the step, so a failed check that sends the
 * patient back here finds their carrier, name and ID still filled in. Carrier, ID and holder
 * pre-fill from the typed text; the group number is not used by the check.
 */
export function useInsuranceForm(data: EligibilityData) {
  const [view, setView] = useSeeded<View>(data.memberId ? "manual" : "capture");
  const [carrier, setCarrier] = useSeeded<Carrier | null>(data.carrier);
  const [holder, setHolder] = useSeeded(data.holder ?? "");
  const [memberId, setMemberId] = useSeeded(data.memberId ?? "");
  const [other, setOther] = useSeeded(data.otherCarrier ?? "");
  const [group, setGroup] = useState("");
  // Typed on the phone/QR screen; the new checkout reuses it for the account's mobile number.
  const [phone, setPhone] = useState("");
  // The person's opt-in to the AI reading their card/ID photos (new version only), shared by the
  // phone/QR screen and the upload screen so it's asked once.
  const [readConsent, setReadConsent] = useState(false);
  return { view, setView, carrier, setCarrier, other, setOther, holder, setHolder, memberId, setMemberId, group, setGroup, phone, setPhone, readConsent, setReadConsent };
}
export type InsuranceForm = ReturnType<typeof useInsuranceForm>;

const LEAD: Record<InsuranceError, string> = {
  not_found: "We couldn't find an active plan for this member ID.",
  inactive: "This plan isn't active.",
};

const title = "text-[17px] leading-6 font-[550]";
const linkButton =
  "rounded-md text-[14px] font-medium underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

/** Step 1: upload the card (default) or enter it by hand. The two views swap with the fade-through. */
export function InsuranceStep({
  form,
  error,
  onSelfPay,
  onContinue,
  updated = false,
}: {
  form: InsuranceForm;
  error: InsuranceError | null;
  onSelfPay: () => void;
  onContinue: () => void;
  /** "New + insurance" version: upload images with extraction, and the simpler manual form. */
  updated?: boolean;
}) {
  if (updated) {
    return (
      <AnimatePresence mode="wait" propagate>
        {form.view === "capture" ? (
          <CaptureView key="capture" form={form} skipLabel="Upload images manually" />
        ) : form.view === "upload" ? (
          <UploadImagesView key="upload" form={form} error={error} onSelfPay={onSelfPay} onManual={() => form.setView("manual")} onContinue={onContinue} />
        ) : (
          <SimpleManualView key="manual" form={form} error={error} onSelfPay={onSelfPay} onUpload={() => form.setView("upload")} onContinue={onContinue} />
        )}
      </AnimatePresence>
    );
  }
  return (
    // propagate: when the whole step leaves (Continue), the visible view plays its exit too.
    <AnimatePresence mode="wait" propagate>
      {form.view === "capture" ? (
        <CaptureView key="capture" form={form} />
      ) : form.view === "upload" ? (
        <UploadView key="upload" onManual={() => form.setView("manual")} onContinue={onContinue} />
      ) : (
        <ManualView key="manual" form={form} error={error} onSelfPay={onSelfPay} onContinue={onContinue} />
      )}
    </AnimatePresence>
  );
}

/**
 * Step 1, default view: the QR → phone upload → AI extraction flow.
 * Extraction prefills the manual form; after the user confirms the review they
 * land on that form, prefilled and editable, and press Continue as usual.
 * The panel's own "Enter insurance info manually" link (which also cancels any live session) and a
 * dead session both lead to the original photo-upload layout, whose own link leads to the carrier grid.
 */
function CaptureView({ form, skipLabel }: { form: InsuranceForm; skipLabel?: string }) {
  const apply = (f: WizardExtractedFields) => {
    const carrier = f.insCompany ? matchCarrier(f.insCompany) : null;
    if (carrier) {
      form.setCarrier(carrier);
      form.setOther("");
    } else if (f.insCompany) {
      form.setCarrier(null);
      form.setOther(f.insCompany);
    }
    form.setHolder([f.firstName, f.lastName].filter(Boolean).join(" ").trim());
    form.setMemberId(f.insMemberId);
    form.setGroup(f.insGroupNumber);
  };

  return (
    <FlowScreen className="flex flex-col gap-4">
      <CardCapturePanel
        onPrefill={apply}
        onComplete={(f) => {
          apply(f);
          form.setView("manual");
        }}
        onSkip={() => form.setView("upload")}
        skipLabel={skipLabel}
        onPhoneChange={form.setPhone}
        consent={skipLabel !== undefined ? { checked: form.readConsent, onChange: form.setReadConsent } : undefined}
      />
    </FlowScreen>
  );
}

function UploadView({ onManual, onContinue }: { onManual: () => void; onContinue: () => void }) {
  // Per view on purpose: the slots forget their photos when the view swaps away, and so does this.
  const [front, setFront] = useState(false);
  const [back, setBack] = useState(false);
  return (
    <FlowScreen className="flex flex-col gap-4">
      <FlowItem>
        <h2 className={title}>Upload your insurance card</h2>
      </FlowItem>
      <FlowItem className="grid grid-cols-2 items-start gap-3">
        <UploadSlot label="Front of card" prompt="Tap to add the front" info="The side with your name and member ID." onChange={setFront} />
        <UploadSlot
          label="Back of card"
          prompt="Tap to add the back"
          info="The side with claims addresses and phone numbers."
          onChange={setBack}
        />
      </FlowItem>
      <FlowItem className="flex justify-center">
        <button type="button" onClick={onManual} className={linkButton} style={{ color: LF }}>
          Enter insurance info manually
        </button>
      </FlowItem>
      <FlowItem>
        <ContinueButton disabled={!(front && back)} onClick={onContinue} hint="Add both sides of your card to continue" />
      </FlowItem>
    </FlowScreen>
  );
}

function ManualView({
  form,
  error,
  onSelfPay,
  onContinue,
}: {
  form: InsuranceForm;
  error: InsuranceError | null;
  onSelfPay: () => void;
  onContinue: () => void;
}) {
  const reduce = useReducedMotion();
  const grid = useRef<HTMLDivElement>(null);
  const listId = useId();

  // One tab stop: the selected tile, or the first when none is.
  const tabStop = Math.max(
    CARRIER_TILES.findIndex((c) => c.id === form.carrier?.id),
    0,
  );

  const pick = (c: Carrier) => {
    form.setCarrier(c);
    form.setOther("");
  };

  // Arrow keys move focus and selection together, like any radio group.
  const onTileKey = (e: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const el = grid.current;
    if (!el || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    // The column count is whatever the responsive grid currently resolves to.
    const cols = getComputedStyle(el).gridTemplateColumns.split(" ").length;
    const next = moveTile(e.key, index, CARRIER_TILES.length, cols);
    if (next === null) return;
    e.preventDefault();
    pick(CARRIER_TILES[next]);
    el.querySelectorAll<HTMLElement>('[role="radio"]')[next]?.focus();
  };

  return (
    <FlowScreen className="flex flex-col gap-4">
      <FlowItem>
        <h2 className={title}>Enter your insurance info</h2>
      </FlowItem>

      <motion.div
        ref={grid}
        role="radiogroup"
        aria-label="Insurance carrier"
        variants={reduce ? undefined : tileGrid}
        className="grid grid-cols-3 gap-2 sm:grid-cols-4"
      >
        {CARRIER_TILES.map((c, i) => (
          <FlowItem key={c.id} className="min-w-0 *:size-full">
            <CarrierTile
              carrier={c}
              selected={c.id === form.carrier?.id}
              onSelect={() => pick(c)}
              tabIndex={i === tabStop ? 0 : -1}
              onKeyDown={(e) => onTileKey(e, i)}
            />
          </FlowItem>
        ))}
      </motion.div>

      <FlowItem>
        <Labeled text="Other insurer">
          <Input
            value={form.other}
            onChange={(e) => {
              form.setOther(e.target.value);
              if (e.target.value) form.setCarrier(null);
            }}
            list={listId}
            placeholder="Not listed? Type your insurer"
            autoComplete="off"
          />
          <datalist id={listId}>
            {CARRIERS.map(([, name]) => (
              <option key={name} value={name} />
            ))}
          </datalist>
        </Labeled>
      </FlowItem>

      <FlowItem className="flex flex-col gap-3">
        <Labeled text="Card holder name">
          <Input
            value={form.holder}
            onChange={(e) => form.setHolder(e.target.value)}
            placeholder="As shown on your card"
            autoComplete="off"
          />
        </Labeled>
        <div className="grid grid-cols-[3fr_2fr] gap-3">
          <Labeled text="Member ID">
            <Input
              value={form.memberId}
              onChange={(e) => form.setMemberId(e.target.value)}
              placeholder="On the front of your card"
              autoComplete="off"
              spellCheck={false}
              className="font-mono uppercase"
            />
          </Labeled>
          <Labeled text="Group number" optional>
            <Input
              value={form.group}
              onChange={(e) => form.setGroup(e.target.value)}
              placeholder="If listed"
              autoComplete="off"
              spellCheck={false}
              className="font-mono uppercase"
            />
          </Labeled>
        </div>
        <p className="text-muted-foreground text-[12px] leading-4">Demo: a member ID containing INACTIVE or NOTFOUND shows that result.</p>
      </FlowItem>

      {error && (
        <FlowItem>
          <p role="alert" className="text-destructive text-[13px] leading-5">
            {LEAD[error]} Check the ID, or{" "}
            <button type="button" onClick={onSelfPay} className="font-medium underline underline-offset-2">
              see self-pay prices
            </button>
            .
          </p>
        </FlowItem>
      )}

      <FlowItem className="flex justify-center">
        <button type="button" onClick={() => form.setView("upload")} className={linkButton} style={{ color: LF }}>
          Upload a photo of your card instead
        </button>
      </FlowItem>
      <FlowItem>
        <ContinueButton
          dark
          disabled={!canContinueManual(form)}
          onClick={onContinue}
          hint="Choose your insurer and add your name and member ID"
        />
      </FlowItem>
    </FlowScreen>
  );
}

function Labeled({ text, optional, children }: { text: string; optional?: boolean; children: ReactNode }) {
  return (
    <label className="text-ink-2 flex min-w-0 flex-col gap-1.5 text-[13px]">
      <span>
        {text} {optional && <span className="text-muted-foreground">(optional)</span>}
      </span>
      {children}
    </label>
  );
}
