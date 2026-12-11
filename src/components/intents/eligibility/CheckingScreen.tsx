"use client";

import { Check } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import type { Carrier } from "@/lib/carriers";
import { flow, spring, tween } from "@/lib/motion";
import { cn } from "@/lib/utils";
import { FlowItem, FlowScreen } from "../shared";
import { CarrierMark } from "./CarrierTile";

const LF = "#4a2d9c";
const LINES = ["Finding your plan", "Checking lab benefits", "Comparing prices"] as const;
/** Each line ticks at this share of the simulated wait. */
const TICKS = [0.35, 0.7, 1] as const;

/**
 * The simulated wait: the carrier mark, "Checking with ...", and three lines that tick in order.
 * Calls `onDone` once, a short hold after the last tick so it is seen. Every timer is cleared on unmount.
 */
export function CheckingScreen({
  carrierName,
  carrier,
  waitMs,
  onDone,
}: {
  carrierName: string;
  carrier: Carrier | null;
  waitMs: number;
  onDone: () => void;
}) {
  const reduce = useReducedMotion();
  const [done, setDone] = useState(0);

  // The card re-renders while this runs; the timers must call its latest closure, not the first one.
  const latest = useRef(onDone);
  useEffect(() => {
    latest.current = onDone;
  });

  useEffect(() => {
    const timers = TICKS.map((at, i) => setTimeout(() => setDone(i + 1), waitMs * at));
    timers.push(setTimeout(() => latest.current(), waitMs + flow.hold * 1000));
    return () => timers.forEach(clearTimeout);
  }, [waitMs]);

  return (
    <FlowScreen className="flex flex-col items-center gap-6 py-2 text-center">
      <FlowItem className="flex flex-col items-center gap-4">
        <div className="grid h-12 w-40 place-items-center">
          <CarrierMark carrier={carrier} className="h-12" />
        </div>
        <h2 className="text-[17px] leading-6 font-[550]">Checking with {carrierName}…</h2>
      </FlowItem>
      <FlowItem>
        <ul aria-live="polite" className="flex flex-col gap-3 text-start">
          {LINES.map((line, i) => (
            <li key={line} className="flex items-center gap-3 text-[14px] leading-5">
              <span className="grid size-5 place-items-center">
                {i < done ? (
                  <motion.span
                    initial={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.4 }}
                    animate={{ opacity: 1, scale: 1 }}
                    transition={reduce ? tween.fade : spring.snappyHalf}
                    className="grid size-5 place-items-center rounded-full text-white"
                    style={{ background: LF }}
                  >
                    <Check className="size-3" strokeWidth={3} aria-hidden />
                  </motion.span>
                ) : (
                  // The line being worked on spins; reduced motion leaves it a still ring.
                  <span
                    aria-hidden
                    className={cn(
                      "border-border size-4 rounded-full border-2",
                      i === done && "border-t-[#4a2d9c] motion-safe:animate-spin",
                    )}
                  />
                )}
              </span>
              <span className={i < done ? "text-foreground" : "text-muted-foreground"}>
                <span className="sr-only">{i < done ? "Done: " : "In progress: "}</span>
                {line}
              </span>
            </li>
          ))}
        </ul>
      </FlowItem>
    </FlowScreen>
  );
}
