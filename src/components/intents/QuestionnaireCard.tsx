"use client";

import { Check, ChevronRight, Lock, Phone, Plus, Search, TriangleAlert, X } from "lucide-react";
import { useContext, useState } from "react";
import { booking, checkoutPhrase } from "@/lib/booking/store";
import {
  ALL_SYMPTOMS,
  EMPTY_ANSWERS,
  firstRedFlag,
  medsDone,
  RED_FLAGS,
  searchSymptoms,
  symptomsDone,
  symptomsFor,
  type Answers,
} from "@/lib/booking/questions";
import type { QuestionnaireData } from "@/lib/parse/questionnaire";
import { cn } from "@/lib/utils";
import { ContinueButton, DraftContext, Field, Steps } from "./shared";
import type { CardProps } from "./types";

const LF = "#4a2d9c";
const STEP_NAMES = ["Symptoms", "Medications"] as const;

type Screen = "symptoms" | "redflag" | "emergency" | "meds";

/**
 * New flow, step 2: pre-visit questions from the symptom questionnaire wireframes.
 * Symptoms common for the test → one follow-up for a red-flag symptom → medications → checkout.
 */
export function QuestionnaireCard({ data, interactive, text }: CardProps<QuestionnaireData>) {
  const draft = useContext(DraftContext);
  const ctx = booking.get(text) ?? { test: data.test, company: data.company, where: data.where };
  const [answers, setAnswers] = useState<Answers>(ctx.answers ?? { ...EMPTY_ANSWERS, symptoms: ctx.searched ?? [] });
  const [screen, setScreen] = useState<Screen>("symptoms");
  const [showAll, setShowAll] = useState(false);
  const [query, setQuery] = useState("");
  const [med, setMed] = useState("");

  const common = symptomsFor(ctx.test);
  // Anything picked from search or the full list shows up as a chip too.
  const chips = showAll ? [...ALL_SYMPTOMS] : [...common, ...answers.symptoms.filter((s) => !common.includes(s))];
  const redFlag = firstRedFlag(answers.symptoms);
  const matches = searchSymptoms(query, answers.symptoms);

  const toggle = (s: string) =>
    setAnswers((a) => ({
      ...a,
      noSymptoms: false,
      symptoms: a.symptoms.includes(s) ? a.symptoms.filter((x) => x !== s) : [...a.symptoms, s],
    }));
  const addMed = () => {
    const m = med.trim();
    if (!m) return;
    setAnswers((a) => (a.medications.includes(m) ? a : { ...a, medications: [...a.medications, m] }));
    setMed("");
  };

  const header = (
    <Field index={0} className="flex flex-col gap-1">
      <span className="text-[15px] font-semibold">{ctx.test ?? "Your lab test"}</span>
      <span className="text-muted-foreground text-[13px]">{[ctx.company ?? "Any lab", ctx.where && `near ${ctx.where}`].filter(Boolean).join(" · ")}</span>
    </Field>
  );
  const privacy = (
    <span className="text-muted-foreground flex items-center justify-center gap-1.5 text-[12px]">
      <Lock className="size-3.5" aria-hidden /> Private. Only your clinician sees your answers.
    </span>
  );

  if (screen === "emergency") {
    return (
      <Field index={0} className="border-destructive/30 bg-destructive/8 flex flex-col items-center gap-3 rounded-xl border p-5 text-center">
        <TriangleAlert className="text-destructive size-8" aria-hidden />
        <h3 className="text-[18px] font-semibold">Please get care now</h3>
        <p className="text-ink-2 text-[14px] leading-5">
          Sudden or severe {redFlag ? RED_FLAGS[redFlag] : "symptoms"} can be serious. Call 911 or go to the nearest emergency room. A lab test isn&apos;t
          the right next step for this.
        </p>
        <a href="tel:911" className="bg-destructive inline-flex h-11 w-full items-center justify-center gap-2 rounded-full text-[15px] font-semibold text-white">
          <Phone className="size-4" aria-hidden /> Call 911
        </a>
        <button type="button" onClick={() => setScreen("symptoms")} className="text-[14px] font-semibold" style={{ color: LF }}>
          I answered wrong, go back
        </button>
      </Field>
    );
  }

  return (
    <fieldset disabled={!interactive} className="flex min-w-0 flex-col gap-4">
      <Steps names={STEP_NAMES} step={screen === "meds" ? 2 : 1} onBack={screen === "meds" ? () => setScreen("symptoms") : null} />
      {header}

      {(screen === "symptoms" || screen === "redflag") && (
        <>
          <Field index={1} className="flex flex-col gap-1">
            <h3 className="text-[18px] leading-6 font-semibold" style={{ color: LF }}>
              Anything going on we should know about?
            </h3>
            <p className="text-muted-foreground text-[13px]">Helps your clinician pick the right tests. About 30 seconds.</p>
          </Field>

          <Field index={2} className="flex flex-col gap-2">
            <span className="text-[14px] font-semibold" style={{ color: LF }}>
              Any symptoms?* <span className="text-muted-foreground font-normal">{showAll ? "All symptoms" : "Common for this test"}</span>
            </span>
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Symptoms">
              {chips.map((s) => (
                <Pill key={s} on={answers.symptoms.includes(s)} onClick={() => toggle(s)}>
                  {s}
                </Pill>
              ))}
            </div>
          </Field>

          <Field index={3} className="flex flex-col gap-2">
            <span className="text-[14px] font-semibold" style={{ color: LF }}>
              Something else?
            </span>
            <label className="border-border relative flex h-10 items-center gap-2 rounded-full border px-3">
              <Search className="text-muted-foreground size-4" aria-hidden />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search all symptoms"
                aria-label="Search all symptoms"
                className="flex-1 bg-transparent text-[14px] outline-none"
              />
            </label>
            {matches.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {matches.map((s) => (
                  <Pill
                    key={s}
                    on={false}
                    onClick={() => {
                      toggle(s);
                      setQuery("");
                    }}
                  >
                    <Plus className="size-3.5" aria-hidden /> {s}
                  </Pill>
                ))}
              </div>
            )}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button type="button" onClick={() => setShowAll((v) => !v)} className="inline-flex items-center gap-1 text-[13px] font-semibold" style={{ color: LF }}>
                {showAll ? "Show common symptoms" : "Show all symptoms"} <ChevronRight className="size-4" aria-hidden />
              </button>
              <Pill on={answers.noSymptoms} onClick={() => setAnswers((a) => ({ ...a, symptoms: [], noSymptoms: !a.noSymptoms }))}>
                None of these apply to me
              </Pill>
            </div>
          </Field>

          {screen === "redflag" && redFlag ? (
            <Field index={0} className="border-destructive/30 flex flex-col items-center gap-3 rounded-xl border p-4 text-center" >
              <TriangleAlert className="text-destructive size-6" aria-hidden />
              <h3 className="text-[16px] font-semibold">One question about your {RED_FLAGS[redFlag]}</h3>
              <p className="text-ink-2 text-[14px]">Is it sudden, severe, or happening right now?</p>
              <button type="button" onClick={() => setScreen("emergency")} className="bg-destructive h-11 w-full rounded-full text-[15px] font-medium text-white">
                Yes, it&apos;s sudden or severe
              </button>
              <button type="button" onClick={() => setScreen("meds")} className="border-border h-11 w-full rounded-full border text-[15px] font-medium">
                No, it&apos;s mild or ongoing
              </button>
              <span className="text-muted-foreground text-[12px]">Not sure? Choose Yes.</span>
            </Field>
          ) : (
            <>
              {privacy}
              <ContinueButton disabled={!symptomsDone(answers)} hint="Pick a symptom, or None of these apply to me" onClick={() => setScreen(redFlag ? "redflag" : "meds")}>
                {answers.symptoms.length ? `Continue · ${answers.symptoms.length} selected` : "Continue"}
              </ContinueButton>
              <p className="text-muted-foreground -mt-2 text-center text-[11px]">By continuing, you confirm you&apos;ve checked everything that applies.</p>
            </>
          )}
        </>
      )}

      {screen === "meds" && (
        <>
          <Field index={1} className="flex flex-col gap-1">
            <h3 className="text-[18px] leading-6 font-semibold" style={{ color: LF }}>
              Taking any medications?
            </h3>
            <p className="text-muted-foreground text-[13px]">Some medicines can affect test results. Your clinician reviews this list.</p>
          </Field>
          <Field index={2} className="grid grid-cols-2 gap-2" >
            {[true, false].map((v) => (
              <button
                key={String(v)}
                type="button"
                role="radio"
                aria-checked={answers.takingMeds === v}
                onClick={() => setAnswers((a) => ({ ...a, takingMeds: v }))}
                className={cn("h-11 rounded-full border text-[15px] font-medium", answers.takingMeds === v ? "border-2" : "border-border")}
                style={answers.takingMeds === v ? { borderColor: LF, color: LF, background: "#f1eafb" } : undefined}
              >
                {v ? "Yes" : "No"}
              </button>
            ))}
          </Field>
          {answers.takingMeds && (
            <Field index={3} className="flex flex-col gap-2">
              <span className="text-[14px] font-semibold" style={{ color: LF }}>
                Your medications
              </span>
              {answers.medications.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {answers.medications.map((m) => (
                    <span key={m} className="inline-flex h-8 items-center gap-1 rounded-full ps-3 pe-1 text-[13px] font-semibold" style={{ background: "#f1eafb", color: LF }}>
                      {m}
                      <button
                        type="button"
                        aria-label={`Remove ${m}`}
                        onClick={() => setAnswers((a) => ({ ...a, medications: a.medications.filter((x) => x !== m) }))}
                        className="grid size-6 place-items-center rounded-full"
                      >
                        <X className="size-3.5" aria-hidden />
                      </button>
                    </span>
                  ))}
                </div>
              )}
              <div className="border-border flex h-10 items-center gap-2 rounded-full border ps-3 pe-1">
                <Plus className="text-muted-foreground size-4" aria-hidden />
                <input
                  value={med}
                  onChange={(e) => setMed(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      e.stopPropagation();
                      addMed();
                    }
                  }}
                  placeholder="Add a medication (name and dose)"
                  aria-label="Add a medication"
                  className="flex-1 bg-transparent text-[14px] outline-none"
                />
                {med.trim() && (
                  <button type="button" onClick={addMed} className="h-8 rounded-full px-3 text-[13px] font-medium text-white" style={{ background: LF }}>
                    Add
                  </button>
                )}
              </div>
              <span className="text-muted-foreground text-[12px]">Include prescriptions, over-the-counter medicines and supplements.</span>
            </Field>
          )}
          {privacy}
          <ContinueButton
            disabled={!medsDone(answers) || !draft}
            hint={answers.takingMeds ? "Add at least one medication, or choose No" : "Choose Yes or No to continue"}
            onClick={() => {
              const next = { ...ctx, answers };
              const phrase = checkoutPhrase(next);
              booking.set(phrase, next);
              draft?.go("payment", phrase);
            }}
          >
            Continue to checkout
          </ContinueButton>
        </>
      )}
    </fieldset>
  );
}

function Pill({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={cn(
        "inline-flex h-9 items-center gap-1.5 rounded-full border px-3.5 text-[13px] font-medium transition-colors",
        on ? "border-2 font-semibold" : "border-border text-ink-2 hover:text-foreground",
      )}
      style={on ? { borderColor: LF, color: LF, background: "#f1eafb" } : undefined}
    >
      {on && <Check className="size-3.5" aria-hidden />}
      {children}
    </button>
  );
}
