"use client";

import { motion, useReducedMotion } from "motion/react";
import type { Carrier } from "@/lib/carriers";
import { estimateTests, maskMemberId, type EligibilityResult, type EligibilityStatus, type TestEstimate } from "@/lib/eligibility";
import { spring, tween } from "@/lib/motion";
import { formatDollars } from "@/lib/prices";
import { cn } from "@/lib/utils";
import { FlowItem, FlowScreen, NextPill } from "../shared";
import { CarrierMark } from "./CarrierTile";

const LF = "#4a2d9c";

export type CoverageScreenProps = {
  /** null when the check failed and the patient chose self-pay prices. */
  result: EligibilityResult | null;
  selfPayOnly: boolean;
  uploadDemo: boolean;
  /** Final Next: leaves the card for the booking flow. */
  onNext: () => void;
  /** Label of that final button. */
  nextLabel?: string;
  tests: string[];
  memberId: string;
  /** null on the upload path, where the card isn't read. */
  carrier: Carrier | null;
};

const STATUS_LABEL: Record<EligibilityStatus, string> = { active: "Active", inactive: "Inactive", not_found: "Not found" };
const dollars = (n: number | null) => (n === null ? "—" : formatDollars(n));

function StatusChip({ children, positive }: { children: string; positive: boolean }) {
  return (
    <span
      className={cn(
        "inline-flex h-7 items-center rounded-full px-2.5 text-[13px] font-medium",
        positive ? "bg-positive/10 text-[#1f7a33]" : "bg-secondary text-ink-2",
      )}
    >
      {children}
    </span>
  );
}

/** A filled bar: grows from the left on a half-speed spring after the page settles. Reduced motion fades it in at its final width. */
function CoverageBar({ name, met, total }: { name: string; met: number; total: number }) {
  const reduce = useReducedMotion();
  const ratio = total > 0 ? Math.min(1, met / total) : 0;
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-muted-foreground text-[13px] leading-[18px] font-medium">{name}</span>
        <span className="text-[14px] leading-5 font-semibold tabular-nums">{formatDollars(Math.max(0, total - met))} left</span>
      </div>
      <div className="bg-secondary h-2 overflow-hidden rounded-full" aria-hidden>
        <motion.div
          className="h-full origin-left"
          style={{ backgroundColor: LF }}
          initial={reduce ? { opacity: 0, scaleX: ratio } : { scaleX: 0 }}
          animate={reduce ? { opacity: 1, scaleX: ratio } : { scaleX: ratio }}
          transition={reduce ? tween.fade : { ...spring.settleHalf, delay: 0.4 }}
        />
      </div>
      <span className="text-muted-foreground text-[12px] leading-4 tabular-nums">
        {formatDollars(met)} of {formatDollars(total)} met
      </span>
    </div>
  );
}

function Cheaper() {
  return <span className="bg-positive/10 rounded-full px-1.5 text-[11px] leading-4 font-medium text-[#1f7a33]">Cheaper</span>;
}

function PriceRow({ row, insured, cols }: { row: TestEstimate; insured: boolean; cols: string }) {
  return (
    <FlowItem className="border-border border-t">
      <div role="row" className={cn("grid items-start gap-x-2 py-2.5", cols)}>
        <span role="rowheader" className="text-[14px] leading-5 font-semibold">
          {row.test}
        </span>
        {insured && (
          <span role="cell" className="flex flex-col items-end gap-0.5 text-[14px] leading-5 font-semibold tabular-nums">
            {dollars(row.youPay)}
            {row.cheaper === "insurance" && <Cheaper />}
          </span>
        )}
        <span role="cell" className="flex flex-col items-end gap-0.5 text-[14px] leading-5 font-semibold tabular-nums">
          {dollars(row.selfPay)}
          {row.cheaper === "self_pay" && <Cheaper />}
        </span>
      </div>
    </FlowItem>
  );
}

export function CoverageScreen({ result, selfPayOnly, uploadDemo, tests, memberId, carrier, onNext, nextLabel = "Next" }: CoverageScreenProps) {
  const plan = selfPayOnly ? null : result;
  const insured = plan !== null;
  const rows = estimateTests(plan, tests);
  const cols = insured ? "grid-cols-[minmax(0,1fr)_5.5rem_4.5rem]" : "grid-cols-[minmax(0,1fr)_4.5rem]";
  // Medicaid has no deductible or out-of-pocket to show.
  const showBars = plan !== null && plan.kind !== "medicaid" && (plan.deductible !== null || plan.outOfPocket !== null);
  // The upload path never reads the card, so it has no real member ID to show.
  const maskedId = uploadDemo || !memberId.trim() ? null : maskMemberId(memberId);

  return (
    <FlowScreen className="flex flex-col gap-4">
      <FlowItem className="flex flex-col gap-3">
        <div>
          <StatusChip positive={plan?.status === "active"}>{plan ? STATUS_LABEL[plan.status] : "Self-pay prices"}</StatusChip>
        </div>
        {plan && (
          <div className="flex items-center gap-3">
            <CarrierMark carrier={carrier} className="w-16 shrink-0" />
            <div className="flex min-w-0 flex-col">
              <span className="truncate text-[16px] leading-6 font-semibold">{plan.planName}</span>
              {maskedId && <span className="text-muted-foreground font-mono text-[13px] leading-[18px]">{maskedId}</span>}
            </div>
          </div>
        )}
      </FlowItem>

      {plan && (
        <FlowItem className="flex flex-col gap-3">
          {showBars && plan.deductible && <CoverageBar name="Deductible" met={plan.deductible.met} total={plan.deductible.total} />}
          {showBars && plan.outOfPocket && <CoverageBar name="Out-of-pocket" met={plan.outOfPocket.met} total={plan.outOfPocket.max} />}
          <p className="text-ink-2 text-[14px] leading-5 font-medium">
            {plan.labsFree ? "$0 for covered lab tests" : `You pay ${Math.round(plan.labCoinsurance * 100)}% after your deductible`}
          </p>
        </FlowItem>
      )}

      <div role="table" aria-label="Test prices" className="flex flex-col">
        <FlowItem>
          <div role="row" className={cn("text-muted-foreground grid items-end gap-x-2 pb-1.5 text-[12px] leading-4 font-medium", cols)}>
            <span role="columnheader">Test</span>
            {insured && (
              <span role="columnheader" className="text-right">
                With insurance (est.)
              </span>
            )}
            <span role="columnheader" className="text-right">
              Self pay
            </span>
          </div>
        </FlowItem>
        {rows.map((row) => (
          <PriceRow key={row.test} row={row} insured={insured} cols={cols} />
        ))}
      </div>

      <FlowItem className="text-muted-foreground text-[12px] leading-4">
        {selfPayOnly
          ? "Typical self-pay prices at national direct-to-consumer labs. Estimates only; the exact price shows at checkout."
          : "Simulated check. Insurance prices are estimates from Medicare rates. Lipid panel and A1c are treated as preventive."}
        {uploadDemo && " Demo: card photos aren't read."}
      </FlowItem>

      <FlowItem className="flex justify-end">
        <NextPill onNext={onNext}>{nextLabel}</NextPill>
      </FlowItem>
    </FlowScreen>
  );
}
