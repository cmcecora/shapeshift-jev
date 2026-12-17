"use client";

import { AnimatePresence } from "motion/react";
import { useRouter } from "next/navigation";
import { useContext, useEffect, useMemo, useRef, useState } from "react";
import { booking, checkoutPhrase, questionnairePhrase } from "@/lib/booking/store";
import { useVersion } from "@/lib/version";
import { checkEligibility, DEFAULT_TESTS, DEMO_UPLOAD_ID, type EligibilityInput, type EligibilityResult } from "@/lib/eligibility";
import { spring } from "@/lib/motion";
import type { EligibilityData } from "@/lib/parse/eligibility";
import { AutoHeight, DraftContext, FlowFocus, Steps } from "../shared";
import type { CardProps } from "../types";
import { CheckingScreen } from "./CheckingScreen";
import { CoverageScreen } from "./CoverageScreen";
import { backOf, canContinueManual, inputKey, manualInput, nextOf, type Screen, STEP_NAMES, stepOf } from "./flow";
import { InsuranceStep, useInsuranceForm } from "./InsuranceStep";
import { CoveredScreen, LabsScreen, StatScreen, StoriesScreen } from "./Interstitials";

/** The 13 photos the in-between screens show. Fetched during the check so they are cached when those screens open. */
const IMAGES = [
  "hero-draw",
  "tube-cbc",
  "tube-lipid",
  "tube-a1c",
  "tube-tsh",
  "person-priya",
  "person-marcus",
  "person-dana",
  "person-leo",
  "lab-storefront",
  "lab-kit",
  "lab-chair",
  "lab-waiting",
].map((name) => `/eligibility/${name}.jpg`);

/** What the last Continue sent to the check, and what came back. Name and member ID live only here, in component state. */
type Submitted = { input: EligibilityInput; res: EligibilityResult; upload: boolean };

/**
 * Simulated insurance eligibility: a screen state machine (insurance, checking, stat, covered, stories,
 * labs, coverage) like PaymentCard's steps. Nothing is sent anywhere.
 */
export function EligibilityCard({ data, interactive, text }: CardProps<EligibilityData>) {
  // "New + insurance" version: new step-1 views, and the last step continues to the health questions.
  const updated = useVersion() === "insurance";
  const draft = useContext(DraftContext);
  const formState = useInsuranceForm(data);
  // After any screen or view change, the new screen takes keyboard focus (see FlowFocus).
  const focusNext = useRef(false);
  const flowFocus = useMemo(
    () => ({
      claim: () => {
        const due = focusNext.current;
        focusNext.current = false;
        return due;
      },
    }),
    [],
  );
  const form = {
    ...formState,
    setView: (v: Parameters<typeof formState.setView>[0]) => {
      focusNext.current = true;
      formState.setView(v);
    },
  };
  const [screen, setScreen] = useState<Screen>("insurance");
  const [submitted, setSubmitted] = useState<Submitted | null>(null);
  const [selfPayOnly, setSelfPayOnly] = useState(false);
  // Navigation is ignored from the moment it starts until the old screen has left.
  const busy = useRef(false);

  // The ghost preview only ever shows the first screen.
  const shown = interactive ? screen : "insurance";
  const tests = useMemo(() => (data.tests.length ? data.tests : [...DEFAULT_TESTS]), [data.tests]);
  const result = submitted?.res.status === "active" ? submitted.res : null;
  const uploadDemo = submitted?.upload ?? false;
  const carrier = submitted?.input.carrier ?? null;

  // A failed check is explained until the carrier or ID changes. (The upload path's demo plan always passes.)
  const error =
    submitted && submitted.res.status !== "active" && inputKey(submitted.input) === inputKey(manualInput(formState))
      ? submitted.res.status
      : null;

  const go = (next: Screen) => {
    if (busy.current || next === screen) return;
    busy.current = true;
    focusNext.current = true;
    setScreen(next);
  };

  const submit = () => {
    if (busy.current) return;
    // The updated upload view reads the card, so it checks what was read (and confirmed) like manual entry.
    const upload = form.view === "upload" && !updated;
    if (!upload && !canContinueManual(form)) return;
    const input: EligibilityInput = upload ? { carrier: null, memberId: DEMO_UPLOAD_ID, holder: "" } : manualInput(form);
    setSubmitted({ input, res: checkEligibility(input), upload });
    setSelfPayOnly(false);
    go("checking");
  };

  const selfPay = () => {
    if (busy.current) return;
    setSelfPayOnly(true);
    go("coverage");
  };

  // Warm the photos while the check runs.
  useEffect(() => {
    if (shown !== "checking") return;
    for (const src of IMAGES) {
      const img = new window.Image();
      img.src = src;
    }
  }, [shown]);

  const back = interactive ? backOf(shown, selfPayOnly) : null;

  const router = useRouter();
  // ponytail: destination stub — task: split by auth (logged-out -> blood
  // test landing, existing user -> new-booking) once an auth signal exists.
  const finish = () => {
    if (!updated || !draft) return router.push("/book-telehealth");
    const input = submitted?.input;
    const insurance = input && !selfPayOnly ? { carrier: input.carrier?.name ?? "", memberId: input.memberId, holder: input.holder } : undefined;
    // Sent here from checkout's Insurance choice: go back to checkout to finish.
    const from = booking.get(text);
    if (from?.fromCheckout) {
      const phone = formState.phone || from.phone;
      const back = { ...from, insurance, fromCheckout: Boolean(insurance), phone };
      const phrase = checkoutPhrase(back);
      booking.set(phrase, back);
      return draft.go("payment", phrase);
    }
    const ctx = { test: data.tests.length === 1 ? data.tests[0] : null, company: null, where: null, insurance, phone: formState.phone || undefined };
    const phrase = questionnairePhrase(ctx);
    booking.set(phrase, ctx);
    draft.go("questionnaire", phrase);
  };

  return (
    <FlowFocus.Provider value={flowFocus}>
      <fieldset disabled={!interactive} className="flex min-w-0 flex-col gap-4">
        <Steps names={STEP_NAMES} step={stepOf(shown)} onBack={back && (() => go(back))} />

        <AutoHeight transition={spring.morphHalf}>
          <AnimatePresence
            mode="wait"
            initial={false}
            onExitComplete={() => {
              busy.current = false;
            }}
          >
            {shown === "insurance" && <InsuranceStep key="insurance" form={form} error={error} onSelfPay={selfPay} onContinue={submit} updated={updated} />}
            {shown === "checking" && submitted && (
              <CheckingScreen
                key="checking"
                carrierName={submitted.input.carrier?.name ?? "your plan"}
                carrier={submitted.input.carrier}
                waitMs={submitted.res.waitMs}
                onDone={() => go(submitted.res.status === "active" ? "stat" : "insurance")}
              />
            )}
            {shown === "stat" && result && (
              <StatScreen key="stat" result={result} uploadDemo={uploadDemo} onNext={() => go(nextOf("stat"))} />
            )}
            {shown === "covered" && <CoveredScreen key="covered" tests={tests} onNext={() => go(nextOf("covered"))} />}
            {shown === "stories" && <StoriesScreen key="stories" onNext={() => go(nextOf("stories"))} />}
            {shown === "labs" && <LabsScreen key="labs" onNext={() => go(nextOf("labs"))} />}
            {shown === "coverage" && (
              <CoverageScreen
                key="coverage"
                result={selfPayOnly ? null : result}
                selfPayOnly={selfPayOnly}
                uploadDemo={uploadDemo}
                tests={tests}
                memberId={submitted?.input.memberId ?? ""}
                carrier={carrier}
                onNext={finish}
                nextLabel={updated ? "Continue" : "Next"}
              />
            )}
          </AnimatePresence>
        </AutoHeight>
      </fieldset>
    </FlowFocus.Provider>
  );
}
