"use client";

import { ChevronLeft, CircleCheck, CreditCard, Landmark, Lock, ShieldCheck } from "lucide-react";
import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { Checkbox } from "@/components/ui/checkbox";
import { notify } from "@/lib/notify";
import { cardBrand, expiryValid, formatCardNumber, formatExpiry, luhn, type PaymentData } from "@/lib/parse/payment";
import { cn } from "@/lib/utils";
import { Field } from "./shared";
import type { CardProps } from "./types";

/**
 * A look-alike of LabFinder's MinuteMed checkout (Stripe Payment Element). UI only:
 * nothing is sent anywhere, card details live in component state and are dropped
 * when the card closes.
 */

// LabFinder's purple, and Stripe's own blue and Link green.
const LF = "#4a2d9c";
const STRIPE = "#0570de";
const DEFAULT_FEE = 95;

const BRAND_LABEL = { visa: "VISA", mastercard: "MC", amex: "AMEX", discover: "DISC" } as const;

const stripeInput =
  "h-11 w-full rounded-md bg-secondary px-3 text-[15px] text-foreground outline-none placeholder:text-muted-foreground/80 focus-visible:ring-2 focus-visible:ring-[#0570de]/40 aria-invalid:ring-2 aria-invalid:ring-destructive/40 disabled:opacity-60";

export function PaymentCard({ data, interactive }: CardProps<PaymentData>) {
  const [mode, setMode] = useState<"self_pay" | "insurance" | null>(null);
  const [prevMode, setPrevMode] = useState(data.mode);
  if (prevMode !== data.mode) {
    setPrevMode(data.mode);
    setMode(null);
  }
  const plan = mode ?? data.mode ?? "self_pay";
  const fee = data.amount ?? DEFAULT_FEE;
  const feeText = `$${fee.toFixed(2)}`;

  const [tabn, setTabn] = useState(false);
  const [terms, setTerms] = useState(false);
  const [method, setMethod] = useState<"card" | "bank">("card");
  const [promoOpen, setPromoOpen] = useState(false);
  const [number, setNumber] = useState("");
  const [expiry, setExpiry] = useState("");
  const [cvc, setCvc] = useState("");
  const [country, setCountry] = useState("US");
  const [zip, setZip] = useState("");
  const [signed, setSigned] = useState(false);
  const [booked, setBooked] = useState(false);
  const [step, setStep] = useState<1 | 2 | 3>(1);

  const digits = number.replace(/\D/g, "");
  const brand = cardBrand(digits);
  const numberOk = luhn(digits);
  const expiryOk = expiryValid(expiry);
  const cvcOk = cvc.length === (brand === "amex" ? 4 : 3);
  const zipOk = country !== "US" || /^\d{5}$/.test(zip);
  const paymentOk = method === "bank" || (numberOk && expiryOk && cvcOk && zipOk);
  const ready = tabn && (plan === "insurance" || terms) && paymentOk && signed;

  if (booked) {
    return (
      <Field index={0} className="flex flex-col items-center gap-2 py-6 text-center">
        <CircleCheck className="text-positive size-10" aria-hidden />
        <h2 className="text-[17px] leading-6 font-[550]">Booked</h2>
        <p className="text-muted-foreground max-w-72 text-[14px]">This is a demo checkout. No card was charged and nothing was sent.</p>
      </Field>
    );
  }

  return (
    <fieldset disabled={!interactive} className="flex min-w-0 flex-col gap-4">
      <Steps step={step} onBack={step > 1 ? () => setStep((s) => (s - 1) as 1 | 2) : null} />

      {step === 1 && (
        <>
          <Field index={0} className="flex flex-col gap-2">
            {data.test && <span className="text-muted-foreground text-[13px] font-medium">For {data.test}</span>}
            <div role="radiogroup" aria-label="How you'll pay" className="flex flex-col gap-2">
              <PlanTile
                selected={plan === "self_pay"}
                onSelect={() => setMode("self_pay")}
                title="Self Pay"
                sub="Skips insurance, simple and instant"
                price={`$${fee % 1 ? fee.toFixed(2) : fee}`}
              />
              <PlanTile
                selected={plan === "insurance"}
                onSelect={() => setMode("insurance")}
                title="Insurance"
                sub="Insurance first, we keep you in-network"
                price={null}
              />
            </div>
          </Field>

          <Field index={1} className="border-border bg-secondary/60 flex flex-col gap-2 rounded-lg border p-4">
            <h3 className="text-[16px] leading-6 font-semibold">Telehealth Advance Beneficiary Notice (TABN)</h3>
            <p className="text-ink-2 text-[13px] leading-5">
              Medicare and some insurance plans may not cover this service. By continuing, you agree you may be responsible for the{" "}
              {feeText} <strong className="font-semibold">MinuteMed telehealth appointment fee</strong> if your insurance does not cover it.
              The TABN includes our <Ref>Refund Policy</Ref>. Get your <Ref>Good Faith Estimate</Ref> here.
            </p>
            <Check checked={tabn} onChange={setTabn}>
              I understand and agree to the <Ref>TABN</Ref>.
            </Check>
          </Field>
          <NextButton disabled={!tabn} onClick={() => setStep(2)} hint="Agree to the TABN to continue" />
        </>
      )}

      {step === 2 && (
        <>
          <Field index={2} className="flex flex-col gap-3">
            <div className="flex items-baseline justify-between">
              <h3 className="text-[15px] font-semibold">Payment Info</h3>
              <button
                type="button"
                onClick={() => setPromoOpen((o) => !o)}
                className="text-[13px] font-medium underline underline-offset-2"
                style={{ color: LF }}
              >
                Have a Promo Code?
              </button>
            </div>
            {promoOpen && (
              <div className="flex gap-2">
                <input aria-label="Promo code" placeholder="Promo code" className={stripeInput} autoComplete="off" />
                <button
                  type="button"
                  onClick={() => notify("Promo codes aren't connected in this demo.")}
                  className="border-border h-11 shrink-0 rounded-md border px-4 text-[14px] font-medium"
                >
                  Apply
                </button>
              </div>
            )}

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => notify("Express checkout isn't connected in this demo.")}
                className="h-11 rounded-md bg-black text-[16px] font-medium text-white"
              >
                G Pay
              </button>
              <button
                type="button"
                onClick={() => notify("Express checkout isn't connected in this demo.")}
                className="h-11 rounded-md bg-[#00d66f] text-[15px] font-medium text-black"
              >
                Pay with <span className="font-bold">link</span>
              </button>
            </div>

            <div className="border-border overflow-hidden rounded-lg border">
              <button
                type="button"
                aria-expanded={method === "card"}
                onClick={() => setMethod("card")}
                className={cn(
                  "flex w-full items-center gap-3 px-4 py-3 text-[14px] font-medium",
                  method === "card" ? "text-[#0570de]" : "text-ink-2",
                )}
              >
                <CreditCard className="size-4" aria-hidden /> Card
              </button>
              {method === "card" && (
                <div className="flex flex-col gap-3 px-4 pb-4">
                  <span className="flex items-center gap-1.5 text-[13px] font-medium text-[#00a35c]">
                    <Lock className="size-3.5" aria-hidden /> Secure, fast checkout with Link
                  </span>
                  <Label text="Card number">
                    <div className="relative">
                      <input
                        inputMode="numeric"
                        autoComplete="off"
                        placeholder="1234 1234 1234 1234"
                        value={number}
                        onChange={(e) => setNumber(formatCardNumber(e.target.value))}
                        aria-invalid={digits.length >= 15 && !numberOk}
                        className={cn(stripeInput, "pe-16 tabular-nums")}
                      />
                      {brand && (
                        <span
                          className="absolute end-3 top-1/2 -translate-y-1/2 rounded-sm px-1.5 py-0.5 text-[10px] font-bold text-white"
                          style={{ background: STRIPE }}
                        >
                          {BRAND_LABEL[brand]}
                        </span>
                      )}
                    </div>
                  </Label>
                  <div className="grid grid-cols-2 gap-3">
                    <Label text="Expiration date">
                      <input
                        inputMode="numeric"
                        autoComplete="off"
                        placeholder="MM / YY"
                        value={expiry}
                        onChange={(e) => setExpiry(formatExpiry(e.target.value))}
                        aria-invalid={expiry.length === 7 && !expiryOk}
                        className={cn(stripeInput, "tabular-nums")}
                      />
                    </Label>
                    <Label text="Security code">
                      <input
                        inputMode="numeric"
                        autoComplete="off"
                        placeholder="CVC"
                        value={cvc}
                        onChange={(e) => setCvc(e.target.value.replace(/\D/g, "").slice(0, 4))}
                        className={cn(stripeInput, "tabular-nums")}
                      />
                    </Label>
                  </div>
                  <Label text="Country">
                    <select value={country} onChange={(e) => setCountry(e.target.value)} className={stripeInput}>
                      <option value="US">United States</option>
                      <option value="CA">Canada</option>
                      <option value="GB">United Kingdom</option>
                      <option value="other">Other</option>
                    </select>
                  </Label>
                  {country === "US" && (
                    <Label text="ZIP code">
                      <input
                        inputMode="numeric"
                        autoComplete="off"
                        placeholder="12345"
                        value={zip}
                        onChange={(e) => setZip(e.target.value.replace(/\D/g, "").slice(0, 5))}
                        className={stripeInput}
                      />
                    </Label>
                  )}
                  <p className="text-muted-foreground text-[13px] leading-5">
                    By providing your card information, you allow MinuteMed to charge your card for future payments in accordance with their
                    terms.
                  </p>
                </div>
              )}
              <button
                type="button"
                aria-expanded={method === "bank"}
                onClick={() => setMethod("bank")}
                className={cn(
                  "border-border flex w-full items-center gap-3 border-t px-4 py-3 text-start text-[14px]",
                  method === "bank" ? "font-medium text-[#0570de]" : "text-ink-2",
                )}
              >
                <Landmark className="size-4" aria-hidden />
                <span className="flex flex-col leading-5">
                  Bank <span className="text-muted-foreground text-[12px]">$5 back</span>
                </span>
              </button>
              {method === "bank" && (
                <p className="text-muted-foreground px-4 pb-4 text-[13px]">You&apos;d connect your bank in a secure Stripe window here.</p>
              )}
            </div>
          </Field>
          <NextButton disabled={!paymentOk} onClick={() => setStep(3)} hint="Enter your card details to continue" />
        </>
      )}

      {step === 3 && (
        <>
          <Field index={0} className="flex flex-col gap-4">
            <SignaturePad onChange={setSigned} />
            {plan === "self_pay" && (
              <Check checked={terms} onChange={setTerms}>
                I acknowledge and accept the <Ref>Self-Pay Terms</Ref>.
              </Check>
            )}
          </Field>

          <Field index={1} className="flex flex-col gap-3">
            <button
              type="button"
              disabled={!ready}
              onClick={() => {
                setBooked(true);
                notify("Demo checkout. No card was charged.", { lead: "Booked" });
              }}
              className="h-12 rounded-full text-[16px] font-medium text-white transition-opacity disabled:opacity-50"
              style={{ background: LF }}
            >
              Confirm and book
            </button>
            <p className="text-muted-foreground text-[12px] leading-[18px]">
              By clicking “Confirm and book”, you agree to the TABN. The Minutemed fee is for doctors oversight and does not cover the cost
              of the test. Please note this fee is non-refundable, once submitted.
            </p>
            <div className="text-ink-2 flex flex-wrap items-center gap-1.5 text-[11px] font-bold">
              {["VISA", "Mastercard", "AMEX", "DISCOVER"].map((c) => (
                <span key={c} className="border-border rounded border px-1.5 py-0.5">
                  {c}
                </span>
              ))}
              <span className="text-muted-foreground ms-auto flex items-center gap-1 font-medium">
                <ShieldCheck className="size-3.5" aria-hidden /> HIPAA compliant · Secure checkout
              </span>
            </div>
          </Field>
        </>
      )}
    </fieldset>
  );
}

function PlanTile({
  selected,
  onSelect,
  title,
  sub,
  price,
}: {
  selected: boolean;
  onSelect: () => void;
  title: string;
  sub: string;
  price: string | null;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      onClick={onSelect}
      className={cn(
        "flex items-start justify-between rounded-lg border-2 px-4 py-3 text-start transition-colors",
        selected ? "bg-card" : "border-border bg-transparent opacity-70",
      )}
      style={selected ? { borderColor: LF } : undefined}
    >
      <span className="flex flex-col">
        <span className="text-[15px] font-semibold">{title}</span>
        <span className="text-muted-foreground text-[12px]">{sub}</span>
      </span>
      {price && (
        <span className="text-[16px] font-semibold" style={{ color: LF }}>
          {price}
        </span>
      )}
    </button>
  );
}

function Check({ checked, onChange, children }: { checked: boolean; onChange: (v: boolean) => void; children: ReactNode }) {
  return (
    <label className="text-ink-2 flex items-center gap-2.5 text-[14px]">
      <Checkbox checked={checked} onCheckedChange={(v) => onChange(v === true)} />
      <span>{children}</span>
    </label>
  );
}

function Label({ text, children }: { text: string; children: ReactNode }) {
  return (
    <label className="text-ink-2 flex flex-col gap-1.5 text-[13px]">
      {text}
      {children}
    </label>
  );
}

/** Link-styled policy name. The real pages live on labfinder.com, so this stays plain text here. */
function Ref({ children }: { children: ReactNode }) {
  return <span style={{ color: STRIPE }}>{children}</span>;
}

function SignaturePad({ onChange }: { onChange: (signed: boolean) => void }) {
  const [tab, setTab] = useState<"draw" | "type">("draw");
  const [typed, setTyped] = useState("");
  const [drawn, setDrawn] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);

  useEffect(() => onChange(tab === "draw" ? drawn : typed.trim().length > 1), [tab, drawn, typed, onChange]);

  useEffect(() => {
    const c = canvas.current;
    if (!c || tab !== "draw") return;
    const dpr = window.devicePixelRatio || 1;
    c.width = c.offsetWidth * dpr;
    c.height = c.offsetHeight * dpr;
    const ctx = c.getContext("2d")!;
    ctx.scale(dpr, dpr);
    ctx.lineWidth = 2;
    ctx.lineCap = "round";
    ctx.strokeStyle = getComputedStyle(c).color;
    setDrawn(false);
  }, [tab]);

  const point = (e: PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top] as const;
  };

  return (
    <div className="border-border bg-secondary/60 flex flex-col gap-3 rounded-lg border p-4">
      <span className="text-[15px] font-semibold" style={{ color: LF }}>
        Signature*
      </span>
      <div className="border-border bg-card relative h-28 rounded-md border">
        {tab === "draw" ? (
          <>
            <canvas
              ref={canvas}
              aria-label="Signature pad. Draw your signature"
              className="text-foreground absolute inset-0 size-full touch-none"
              onPointerDown={(e) => {
                drawing.current = true;
                e.currentTarget.setPointerCapture(e.pointerId);
                const ctx = e.currentTarget.getContext("2d")!;
                ctx.beginPath();
                ctx.moveTo(...point(e));
              }}
              onPointerMove={(e) => {
                if (!drawing.current) return;
                const ctx = e.currentTarget.getContext("2d")!;
                ctx.lineTo(...point(e));
                ctx.stroke();
                setDrawn(true);
              }}
              onPointerUp={() => (drawing.current = false)}
            />
            {!drawn && (
              <span className="text-muted-foreground pointer-events-none absolute inset-0 grid place-items-center text-[13px]">
                Click here to sign
              </span>
            )}
          </>
        ) : (
          <input
            aria-label="Type your full name"
            placeholder="Type your full name"
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            className="size-full bg-transparent px-4 text-center text-[28px] outline-none placeholder:font-sans placeholder:text-[13px]"
            style={{ fontFamily: "'Brush Script MT', 'Segoe Script', 'Snell Roundhand', cursive" }}
          />
        )}
      </div>
      <div role="tablist" className="border-border bg-card grid grid-cols-2 rounded-md border p-0.5 text-[12px] font-semibold">
        {(["draw", "type"] as const).map((t) => (
          <button
            key={t}
            type="button"
            role="tab"
            aria-selected={tab === t}
            onClick={() => setTab(t)}
            className={cn("h-8 rounded-[5px]", tab === t ? "bg-secondary text-foreground" : "text-muted-foreground")}
          >
            {t === "draw" ? "Draw Signature" : "Type Signature"}
          </button>
        ))}
      </div>
      <p className="text-muted-foreground text-[10px] leading-[14px]">
        I agree that the signature and initials will be the electronic representation of my signature and initials for all purposes when I
        (or my agent) use them on documents, including legally binding contracts - just the same as a pen-and-paper signature or initial.
      </p>
    </div>
  );
}

const STEP_NAMES = ["Plan", "Payment info", "Sign and confirm"] as const;

/** Three-step progress, styled like LabFinder's checkout tabs. */
function Steps({ step, onBack }: { step: 1 | 2 | 3; onBack: (() => void) | null }) {
  return (
    <div className="flex flex-col gap-2">
      <div className="flex min-h-6 items-center gap-2 text-[13px] font-medium">
        {onBack && (
          <button
            type="button"
            onClick={onBack}
            aria-label="Back to the previous step"
            className="text-ink-2 hover:bg-secondary -ms-1 grid size-6 place-items-center rounded-full"
          >
            <ChevronLeft className="size-4" aria-hidden />
          </button>
        )}
        <span style={{ color: LF }}>
          Step {step} of 3 · {STEP_NAMES[step - 1]}
        </span>
      </div>
      <div className="grid grid-cols-3 gap-1.5" aria-hidden>
        {STEP_NAMES.map((n, i) => (
          <span key={n} className="bg-secondary h-1 rounded-full" style={i < step ? { background: LF } : undefined} />
        ))}
      </div>
    </div>
  );
}

function NextButton({ disabled, onClick, hint }: { disabled: boolean; onClick: () => void; hint: string }) {
  return (
    <div className="flex flex-col gap-1.5">
      <button
        type="button"
        disabled={disabled}
        onClick={onClick}
        className="h-12 rounded-full text-[16px] font-medium text-white transition-opacity disabled:opacity-50"
        style={{ background: LF }}
      >
        Continue
      </button>
      {disabled && <span className="text-muted-foreground text-center text-[12px]">{hint}</span>}
    </div>
  );
}
