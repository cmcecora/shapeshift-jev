"use client";

import { CircleCheck, CreditCard, Eye, EyeOff, Landmark, Lock, ShieldCheck, UserRound } from "lucide-react";
import { useContext, useEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { Checkbox } from "@/components/ui/checkbox";
import { accountStore, dobOk, EMAIL_RE, formatPhone, passwordOk, useAccount, type Account, type NewAccount } from "@/lib/booking/account";
import { booking, eligibilityPhrase } from "@/lib/booking/store";
import { notify } from "@/lib/notify";
import { useVersion } from "@/lib/version";
import { cardBrand, expiryValid, formatCardNumber, formatExpiry, luhn, type PaymentData } from "@/lib/parse/payment";
import { cn } from "@/lib/utils";
import { ContinueButton, DraftContext, Field, Steps } from "./shared";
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

export function PaymentCard({ data, interactive, text }: CardProps<PaymentData>) {
  // New flow: checkout also creates the account, and carries the booking from the earlier cards.
  const version = useVersion();
  const isNew = version !== "original";
  const draft = useContext(DraftContext);
  const ctx = isNew ? booking.get(text) : null;
  const account = useAccount();
  // A phone typed during the eligibility check starts the account's mobile number.
  // Reuse what the eligibility check already asked: the phone typed there, and the card holder's name (editable).
  const holder = ctx?.insurance?.holder.trim() ?? "";
  const [details, setDetails] = useState<AccountDraft>(() => {
    const [firstName = "", ...rest] = holder.split(/\s+/).filter(Boolean);
    return { ...EMPTY_ACCOUNT, firstName, lastName: rest.join(" "), phone: ctx?.phone ? formatPhone(ctx.phone) : "" };
  });
  const [working, setWorking] = useState(false);
  const [created, setCreated] = useState<{ account: Account; isNewAccount: boolean } | null>(null);
  const accountOk = !isNew || account !== null || accountDraftOk(details);
  const names = isNew ? NEW_STEP_NAMES : STEP_NAMES;
  const testName = ctx ? ctx.test : data.test;
  // Back from the eligibility check: Insurance is chosen and the TABN was agreed before leaving.
  const resumed = Boolean(ctx?.fromCheckout && ctx.insurance);
  const [mode, setMode] = useState<"self_pay" | "insurance" | null>(resumed ? "insurance" : null);
  const [prevMode, setPrevMode] = useState(data.mode);
  if (prevMode !== data.mode) {
    setPrevMode(data.mode);
    setMode(null);
  }
  const plan = mode ?? data.mode ?? "self_pay";
  const fee = data.amount ?? DEFAULT_FEE;
  const feeText = `$${fee.toFixed(2)}`;

  const [tabn, setTabn] = useState(resumed);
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
  const [step, setStep] = useState(resumed ? 2 : 1);
  const at = names[step - 1];

  const digits = number.replace(/\D/g, "");
  const brand = cardBrand(digits);
  const numberOk = luhn(digits);
  const expiryOk = expiryValid(expiry);
  const cvcOk = cvc.length === (brand === "amex" ? 4 : 3);
  const zipOk = country !== "US" || /^\d{5}$/.test(zip);
  const paymentOk = method === "bank" || (numberOk && expiryOk && cvcOk && zipOk);
  const ready = tabn && (plan === "insurance" || terms) && paymentOk && signed && accountOk;

  if (booked && created) return <BookedWithAccount {...created} test={testName} company={ctx?.company ?? null} where={ctx?.where ?? null} fee={feeText} />;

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
      <Steps names={names} step={step} onBack={step > 1 && !working ? () => setStep((s) => s - 1) : null} />

      {at === "Plan" && (
        <>
          <Field index={0} className="flex flex-col gap-2">
            {testName && (
              <span className="text-muted-foreground text-[13px] font-medium">
                For {testName}
                {ctx && [ctx.company, ctx.where && `near ${ctx.where}`].filter(Boolean).map((x) => ` · ${x}`)}
              </span>
            )}
            {ctx?.insurance && (
              <span className="text-muted-foreground text-[13px]">
                Insurance checked: {[ctx.insurance.carrier, ctx.insurance.memberId && `ID ${ctx.insurance.memberId}`].filter(Boolean).join(" · ")}
              </span>
            )}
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
          <ContinueButton
            disabled={!tabn}
            onClick={() => {
              // New + insurance: choosing Insurance runs the eligibility check first, then comes back here.
              if (version === "insurance" && plan === "insurance" && !ctx?.insurance && draft) {
                const next = { test: testName, company: ctx?.company ?? null, where: ctx?.where ?? null, answers: ctx?.answers, fromCheckout: true };
                const phrase = eligibilityPhrase(next);
                booking.set(phrase, next);
                return draft.go("eligibility", phrase);
              }
              setStep((s) => s + 1);
            }}
            hint="Agree to the TABN to continue"
          />
        </>
      )}

      {at === "Your account" && (
        <>
          <Field index={0}>
            <AccountStep account={account} details={details} onChange={setDetails} />
          </Field>
          <ContinueButton disabled={!accountOk} onClick={() => setStep((s) => s + 1)} hint="Fill in each field to create your account" />
        </>
      )}

      {at === "Payment info" && (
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
          <ContinueButton disabled={!paymentOk} onClick={() => setStep((s) => s + 1)} hint="Enter your card details to continue" />
        </>
      )}

      {at === "Sign and confirm" && (
        <>
          <Field index={0} className="flex flex-col gap-4">
            <SignaturePad onChange={setSigned} defaultName={holder} />
            {plan === "self_pay" && (
              <Check checked={terms} onChange={setTerms}>
                I acknowledge and accept the <Ref>Self-Pay Terms</Ref>.
              </Check>
            )}
          </Field>

          <Field index={1} className="flex flex-col gap-3">
            <button
              type="button"
              disabled={!ready || working}
              onClick={() => {
                if (!isNew) {
                  setBooked(true);
                  notify("Demo checkout. No card was charged.", { lead: "Booked" });
                  return;
                }
                // One step: create the account (unless signed in) and pay. Offline demo, so it's simulated.
                setWorking(true);
                setTimeout(() => {
                  const isNewAccount = account === null;
                  const saved = accountStore.createAndBook(isNewAccount ? toAccount(details) : null, {
                    test: testName,
                    company: ctx?.company ?? null,
                    where: ctx?.where ?? null,
                    amount: fee,
                    paidAt: Date.now(),
                  });
                  setCreated({ account: saved, isNewAccount });
                  setBooked(true);
                  setWorking(false);
                  notify(isNewAccount ? "Account created and paid. Demo, no card charged." : "Paid. Demo, no card charged.", { lead: "Booked" });
                }, 900);
              }}
              className="h-12 rounded-full text-[16px] font-medium text-white transition-opacity disabled:opacity-50"
              style={{ background: LF }}
            >
              {working ? (account ? "Paying…" : "Creating your account and paying…") : "Confirm and book"}
            </button>
            {isNew && account === null && (
              <p className="text-ink-2 text-[13px] leading-5">
                Confirm and book creates your LabFinder account for <strong className="font-semibold">{details.email}</strong> and pays {feeText} in one step.
              </p>
            )}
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

function SignaturePad({ onChange, defaultName = "" }: { onChange: (signed: boolean) => void; defaultName?: string }) {
  // With a known name (the card holder), start on Type Signature, filled in and editable.
  const [tab, setTab] = useState<"draw" | "type">(defaultName ? "type" : "draw");
  const [typed, setTyped] = useState(defaultName);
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
const NEW_STEP_NAMES = ["Plan", "Your account", "Payment info", "Sign and confirm"] as const;

type AccountDraft = NewAccount & { password: string; agreed: boolean };
const EMPTY_ACCOUNT: AccountDraft = { firstName: "", lastName: "", email: "", phone: "", dob: "", password: "", agreed: false };

function accountDraftOk(d: AccountDraft) {
  return (
    d.firstName.trim() !== "" &&
    d.lastName.trim() !== "" &&
    EMAIL_RE.test(d.email.trim()) &&
    d.phone.replace(/\D/g, "").length === 10 &&
    dobOk(d.dob) &&
    passwordOk(d.password) &&
    d.agreed
  );
}

/** The password is only checked, never kept. */
function toAccount(d: AccountDraft): NewAccount {
  return { firstName: d.firstName.trim(), lastName: d.lastName.trim(), email: d.email.trim(), phone: d.phone, dob: d.dob };
}

/**
 * Create-account step of the new checkout. Labs need the patient's legal name, date of
 * birth and a contact for results; the password secures the account where results land.
 */
function AccountStep({ account, details, onChange }: { account: Account | null; details: AccountDraft; onChange: (d: AccountDraft) => void }) {
  const [show, setShow] = useState(false);
  if (account) {
    return (
      <div className="border-border bg-secondary/60 flex items-center gap-3 rounded-lg border p-4">
        <UserRound className="size-5 shrink-0" style={{ color: LF }} aria-hidden />
        <span className="flex min-w-0 flex-1 flex-col text-[14px]">
          <span className="font-semibold">
            Booking as {account.firstName} {account.lastName}
          </span>
          <span className="text-muted-foreground truncate text-[13px]">{account.email}</span>
        </span>
        <button type="button" onClick={() => accountStore.signOut()} className="text-[13px] font-medium underline underline-offset-2" style={{ color: LF }}>
          Not you?
        </button>
      </div>
    );
  }
  const set = (patch: Partial<AccountDraft>) => onChange({ ...details, ...patch });
  const emailBad = details.email.trim().length > 3 && details.email.includes("@") && !EMAIL_RE.test(details.email.trim());
  const pwBad = details.password.length >= 8 && !passwordOk(details.password);
  const dobBad = details.dob.length === 10 && !dobOk(details.dob);
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-0.5">
        <h3 className="text-[15px] font-semibold">Create your account</h3>
        <p className="text-muted-foreground text-[13px]">Your results and receipts go here. It&apos;s created when you confirm and book.</p>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Label text="First name">
          <input autoComplete="given-name" value={details.firstName} onChange={(e) => set({ firstName: e.target.value })} className={stripeInput} />
        </Label>
        <Label text="Last name">
          <input autoComplete="family-name" value={details.lastName} onChange={(e) => set({ lastName: e.target.value })} className={stripeInput} />
        </Label>
      </div>
      <Label text="Email">
        <input type="email" autoComplete="email" placeholder="you@example.com" value={details.email} onChange={(e) => set({ email: e.target.value })} aria-invalid={emailBad} className={stripeInput} />
      </Label>
      <div className="grid grid-cols-2 gap-3">
        <Label text="Mobile phone">
          <input inputMode="tel" autoComplete="tel-national" placeholder="(555) 555-0123" value={details.phone} onChange={(e) => set({ phone: formatPhone(e.target.value) })} className={cn(stripeInput, "tabular-nums")} />
        </Label>
        <Label text="Date of birth">
          <input type="date" autoComplete="bday" value={details.dob} onChange={(e) => set({ dob: e.target.value })} aria-invalid={dobBad} className={stripeInput} />
        </Label>
      </div>
      {dobBad && <span className="text-destructive -mt-2 text-[12px]">You need to be 18 or older to book online.</span>}
      <Label text="Password">
        <div className="relative">
          <input
            type={show ? "text" : "password"}
            autoComplete="new-password"
            placeholder="8+ characters, with a letter and a number"
            value={details.password}
            onChange={(e) => set({ password: e.target.value })}
            aria-invalid={pwBad}
            className={cn(stripeInput, "pe-11")}
          />
          <button
            type="button"
            onClick={() => setShow((v) => !v)}
            aria-label={show ? "Hide password" : "Show password"}
            className="text-muted-foreground absolute end-2 top-1/2 grid size-8 -translate-y-1/2 place-items-center rounded-md"
          >
            {show ? <EyeOff className="size-4" aria-hidden /> : <Eye className="size-4" aria-hidden />}
          </button>
        </div>
      </Label>
      <Check checked={details.agreed} onChange={(agreed) => set({ agreed })}>
        I agree to the <Ref>Terms of Use</Ref>, <Ref>Privacy Policy</Ref> and <Ref>HIPAA authorization</Ref>.
      </Check>
      <button type="button" onClick={() => notify("Sign in isn't connected in this demo.")} className="self-start text-[13px] font-medium underline underline-offset-2" style={{ color: LF }}>
        Already have an account? Sign in
      </button>
    </div>
  );
}

function BookedWithAccount({
  account,
  isNewAccount,
  test,
  company,
  where,
  fee,
}: {
  account: Account;
  isNewAccount: boolean;
  test: string | null;
  company: string | null;
  where: string | null;
  fee: string;
}) {
  return (
    <Field index={0} className="flex flex-col items-center gap-3 py-4 text-center">
      <CircleCheck className="text-positive size-10" aria-hidden />
      <h2 className="text-[17px] leading-6 font-[550]">You&apos;re booked</h2>
      <ul className="border-border flex w-full max-w-80 flex-col divide-y rounded-lg border text-start text-[14px]">
        <li className="flex justify-between gap-3 px-3 py-2">
          <span className="text-muted-foreground">Test</span>
          <span className="text-end font-medium">{test ?? "Lab test"}</span>
        </li>
        <li className="flex justify-between gap-3 px-3 py-2">
          <span className="text-muted-foreground">Lab</span>
          <span className="text-end font-medium">{[company ?? "Any lab", where && `near ${where}`].filter(Boolean).join(" ")}</span>
        </li>
        <li className="flex justify-between gap-3 px-3 py-2">
          <span className="text-muted-foreground">Paid</span>
          <span className="font-medium">{fee}</span>
        </li>
        <li className="flex justify-between gap-3 px-3 py-2">
          <span className="text-muted-foreground">{isNewAccount ? "Account created" : "Account"}</span>
          <span className="truncate font-medium">{account.email}</span>
        </li>
      </ul>
      <p className="text-muted-foreground max-w-72 text-[13px]">This is a demo. No card was charged, and the account is saved only in this browser.</p>
    </Field>
  );
}
