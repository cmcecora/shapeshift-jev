"use client";

import { LoaderCircle, ShieldCheck } from "lucide-react";
import { useId, useState, type ReactNode } from "react";
import { Input } from "@/components/ui/input";
import { matchCarrier } from "@/lib/carriers";
import { CARRIERS } from "@/lib/parse/insurance";
import { ContinueButton, FlowItem, FlowScreen } from "../shared";
import { UploadSlot } from "../UploadSlot";
import { CardReadConsent } from "./CardReadConsent";
import { canContinueManual } from "./flow";
import type { InsuranceError, InsuranceForm } from "./InsuranceStep";

/**
 * The eligibility card's step-1 views in the "New + insurance" version:
 * - UploadImagesView: front and back photos; each is read by the extraction service and
 *   the carrier, card holder name and member ID show (editable) under the thumbnails.
 * - SimpleManualView: the Insurance info layout (live card preview, carrier, member ID,
 *   card holder name) in place of the carrier-tile grid.
 * Both write into the card's shared form, so Continue runs the same eligibility check.
 */

const LF = "#4a2d9c";
const title = "text-[17px] leading-6 font-[550]";
const linkButton =
  "rounded-md text-[14px] font-medium underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

const LEAD: Record<InsuranceError, string> = {
  not_found: "We couldn't find an active plan for this member ID.",
  inactive: "This plan isn't active.",
};

/** Carrier as typed: a known tile name or free text, both go through the form's "other" field. */
const carrierText = (form: InsuranceForm) => form.carrier?.name ?? form.other;
function setCarrierText(form: InsuranceForm, value: string) {
  form.setCarrier(null);
  form.setOther(value);
}

type Scan = { status: "reading" | "done" | "error"; message?: string };
export type ExtractedCard = { carrier: string; holder: string; memberId: string; group: string };

/** Sends one card photo to the existing one-shot extraction route. */
export async function extractCard(file: File): Promise<ExtractedCard> {
  const fd = new FormData();
  fd.append("card", file);
  const res = await fetch("/api/extract-insurance-card", { method: "POST", body: fd });
  const d = await res.json().catch(() => null);
  if (!d?.ok) {
    throw new Error(
      d?.error?.code === "DOC_TYPE_REJECTED"
        ? "That doesn't look like an insurance card. Try a clearer photo."
        : (d?.error?.message ?? "Couldn't read the card. Type the details below."),
    );
  }
  const x = d.data;
  return {
    carrier: x.insCompany ?? "",
    holder: [x.holderFirstName, x.holderLastName].filter(Boolean).join(" ").trim(),
    memberId: (x.insMemberId ?? "").toUpperCase(),
    group: (x.insGroupNumber ?? "").toUpperCase(),
  };
}

export function UploadImagesView({ form, error, onSelfPay, onManual, onContinue }: ViewProps & { onManual: () => void }) {
  const [front, setFront] = useState(false);
  const [back, setBack] = useState(false);
  const [scans, setScans] = useState<Record<"front" | "back", Scan | null>>({ front: null, back: null });

  // Fill only what the photo had, and never overwrite what the person typed.
  const apply = (x: ExtractedCard) => {
    const known = matchCarrier(x.carrier);
    if (x.carrier && !carrierText(form)) {
      if (known) {
        form.setCarrier(known);
        form.setOther("");
      } else setCarrierText(form, x.carrier);
    }
    if (x.holder && !form.holder.trim()) form.setHolder(x.holder);
    if (x.memberId && !form.memberId.trim()) form.setMemberId(x.memberId);
    if (x.group && !form.group.trim()) form.setGroup(x.group);
  };

  // Photos go to the extraction service only after the person opts in. Until then they're kept
  // here, so ticking the box later reads the ones already added.
  const consent = form.readConsent;
  const [files, setFiles] = useState<Record<"front" | "back", File | null>>({ front: null, back: null });

  const read = async (side: "front" | "back", file: File) => {
    setScans((s) => ({ ...s, [side]: { status: "reading" } }));
    try {
      apply(await extractCard(file));
      setScans((s) => ({ ...s, [side]: { status: "done" } }));
    } catch (e) {
      setScans((s) => ({ ...s, [side]: { status: "error", message: e instanceof Error ? e.message : String(e) } }));
    }
  };
  const scan = (side: "front" | "back") => (file: File) => {
    setFiles((f) => ({ ...f, [side]: file }));
    if (consent) void read(side, file);
    else setScans((s) => ({ ...s, [side]: null }));
  };
  const changeConsent = (v: boolean) => {
    form.setReadConsent(v);
    if (!v) return;
    for (const side of ["front", "back"] as const) {
      const file = files[side];
      if (file && !scans[side]) void read(side, file);
    }
  };

  const reading = scans.front?.status === "reading" || scans.back?.status === "reading";
  const anyPhoto = front || back;
  // The back of a card rarely has the name or member ID, so its read failing is normal. Show an
  // error only when no side was read and the fields are still empty.
  const anyRead = scans.front?.status === "done" || scans.back?.status === "done";
  const failed = anyRead || canContinueManual(form) ? undefined : [scans.front, scans.back].find((s) => s?.status === "error");

  return (
    <FlowScreen className="flex flex-col gap-4">
      <FlowItem>
        <h2 className={title}>Upload your insurance card</h2>
      </FlowItem>
      <FlowItem className="grid grid-cols-2 items-start gap-3">
        <UploadSlot label="Front of card" prompt="Tap to add the front" info="The side with your name and member ID." onChange={setFront} onFile={scan("front")} />
        <UploadSlot label="Back of card" prompt="Tap to add the back" info="The side with claims addresses and phone numbers." onChange={setBack} onFile={scan("back")} />
      </FlowItem>

      <FlowItem>
        <CardReadConsent checked={consent} onChange={changeConsent} />
      </FlowItem>

      {anyPhoto && (
        <FlowItem className="border-border bg-secondary/50 flex flex-col gap-3 rounded-xl border p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[14px] font-semibold" style={{ color: LF }}>
              From your card
            </span>
            {reading ? (
              <span className="text-muted-foreground inline-flex items-center gap-1.5 text-[12px]" role="status">
                <LoaderCircle className="size-3.5 motion-safe:animate-spin" aria-hidden /> Reading your card…
              </span>
            ) : (
              !failed && (
                <span className="text-muted-foreground text-[12px]">
                  {consent ? "Check these against your card" : "Type these from your card"}
                </span>
              )
            )}
          </div>
          {failed && (
            <p role="alert" className="text-destructive text-[12px] leading-4">
              {failed.message}
            </p>
          )}
          <Fields form={form} />
        </FlowItem>
      )}

      {error && <ErrorLine error={error} onSelfPay={onSelfPay} />}

      <FlowItem className="flex justify-center">
        <button type="button" onClick={onManual} className={linkButton} style={{ color: LF }}>
          Enter insurance info manually
        </button>
      </FlowItem>
      <FlowItem>
        <ContinueButton
          disabled={!(front && back) || reading || !canContinueManual(form)}
          onClick={onContinue}
          hint={!(front && back) ? "Add both sides of your card to continue" : reading ? "Reading your card…" : "Add the carrier, card holder name and member ID"}
        />
      </FlowItem>
    </FlowScreen>
  );
}

type ViewProps = { form: InsuranceForm; error: InsuranceError | null; onSelfPay: () => void; onContinue: () => void };

export function SimpleManualView({ form, error, onSelfPay, onUpload, onContinue }: ViewProps & { onUpload: () => void }) {
  const carrier = carrierText(form);
  return (
    <FlowScreen className="flex flex-col gap-4">
      <FlowItem>
        <h2 className={title}>Enter your insurance info</h2>
      </FlowItem>
      {/* Live preview of the member card, so people can check it against the one in their wallet. */}
      <FlowItem>
        <div
          className="relative flex aspect-[1.75] max-h-44 w-full flex-col justify-between overflow-hidden rounded-xl p-4 text-white shadow-sm"
          style={{ background: `linear-gradient(135deg, ${LF}, #7b5ce0)` }}
          aria-label="Insurance card preview"
        >
          <div className="flex items-start justify-between gap-2">
            <span className="text-[16px] leading-5 font-semibold">{carrier || "Insurance carrier"}</span>
            <ShieldCheck className="size-5 opacity-80" aria-hidden />
          </div>
          <div className="flex flex-col">
            <span className="text-[10px] tracking-wider uppercase opacity-70">Member ID</span>
            <span className="font-mono text-[18px] tracking-wider">{form.memberId || "XXXXXXXXX"}</span>
          </div>
          <div className="flex justify-between gap-3 text-[12px]">
            <Preview label="Card holder">{form.holder || "Your name"}</Preview>
            <Preview label="Group">{form.group || "—"}</Preview>
          </div>
        </div>
      </FlowItem>
      <FlowItem>
        <Fields form={form} withGroup />
      </FlowItem>
      <FlowItem>
        <p className="text-muted-foreground text-[12px] leading-4">Demo: a member ID containing INACTIVE or NOTFOUND shows that result.</p>
      </FlowItem>

      {error && <ErrorLine error={error} onSelfPay={onSelfPay} />}

      <FlowItem className="flex justify-center">
        <button type="button" onClick={onUpload} className={linkButton} style={{ color: LF }}>
          Upload images of your card instead
        </button>
      </FlowItem>
      <FlowItem>
        <ContinueButton disabled={!canContinueManual(form)} onClick={onContinue} hint="Add the carrier, card holder name and member ID" />
      </FlowItem>
    </FlowScreen>
  );
}

/** Insurance carrier, card holder name and member ID (and group, optional). */
function Fields({ form, withGroup }: { form: InsuranceForm; withGroup?: boolean }) {
  const listId = useId();
  return (
    <div className="flex flex-col gap-3">
      <Labeled text="Insurance carrier">
        <Input
          value={carrierText(form)}
          onChange={(e) => setCarrierText(form, e.target.value)}
          list={listId}
          placeholder="e.g. Aetna, Cigna, Medicare"
          autoComplete="off"
        />
        <datalist id={listId}>
          {CARRIERS.map(([, name]) => (
            <option key={name} value={name} />
          ))}
        </datalist>
      </Labeled>
      <Labeled text="Card holder name">
        <Input value={form.holder} onChange={(e) => form.setHolder(e.target.value)} placeholder="As shown on your card" autoComplete="off" />
      </Labeled>
      <div className={withGroup ? "grid grid-cols-[3fr_2fr] gap-3" : "flex flex-col"}>
        <Labeled text="Member ID">
          <Input
            value={form.memberId}
            onChange={(e) => form.setMemberId(e.target.value.toUpperCase())}
            placeholder="On the front of your card"
            autoComplete="off"
            spellCheck={false}
            className="font-mono"
          />
        </Labeled>
        {withGroup && (
          <Labeled text="Group number" optional>
            <Input value={form.group} onChange={(e) => form.setGroup(e.target.value.toUpperCase())} placeholder="If listed" autoComplete="off" spellCheck={false} className="font-mono" />
          </Labeled>
        )}
      </div>
    </div>
  );
}

function ErrorLine({ error, onSelfPay }: { error: InsuranceError; onSelfPay: () => void }) {
  return (
    <FlowItem>
      <p role="alert" className="text-destructive text-[13px] leading-5">
        {LEAD[error]} Check the ID, or{" "}
        <button type="button" onClick={onSelfPay} className="font-medium underline underline-offset-2">
          see self-pay prices
        </button>
        .
      </p>
    </FlowItem>
  );
}

function Preview({ label, children }: { label: string; children: ReactNode }) {
  return (
    <span className="flex min-w-0 flex-col">
      <span className="text-[10px] tracking-wider uppercase opacity-70">{label}</span>
      <span className="truncate font-medium">{children}</span>
    </span>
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
