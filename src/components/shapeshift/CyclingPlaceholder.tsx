"use client";

import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useEffect, useState } from "react";
import { tween } from "@/lib/motion";
import type { Mode } from "@/lib/mode";

const FULL_EXAMPLES = [
  "dinner with priya friday 8pm",
  "buy milk, eggs, bread and coffee",
  "25 min focus",
  "a warm sunset orange",
  "split 2400 between 3",
  "5 miles in km",
  "flight to goa next weekend",
  "pizza or burgers for friday?",
  "days until christmas",
  "3pm pst in ist",
  "roll 2d6",
  "minecraft diamond",
];

/** Only phrases the medical cards understand today. */
const MEDICAL_EXAMPLES = [
  "always tired and cold all the time",
  "book a lipid panel tomorrow near 10007",
  "test for diabetes",
  "schedule an mri friday 9am",
  "blood work at labcorp next monday",
  "self pay $95",
  "aetna member id W123456789",
  "upload my id and doctor's order",
  "labcorp near 10016",
  "how much is a cbc without insurance",
  "vitamin d test cost",
  "where can i get an mri near brooklyn",
  "quest open saturday near 10022",
  "fever and sore throat",
  "check my cholesterol",
  "pay with insurance",
  "upload insurance card",
  "remind me to fast before my blood test",
  "thyroid panel with medicare",
  "x-ray tomorrow morning",
];

export function CyclingPlaceholder({ mode }: { mode: Mode }) {
  const EXAMPLES = mode === "medical" ? MEDICAL_EXAMPLES : FULL_EXAMPLES;
  const [i, setI] = useState(0);
  const reduce = useReducedMotion();
  useEffect(() => {
    // Auto-rotating text is autoplay: reduced motion keeps the first example still.
    if (reduce) return;
    const id = setInterval(() => setI((n) => n + 1), 2800);
    return () => clearInterval(id);
  }, [reduce]);
  return (
    <span aria-hidden className="pointer-events-none absolute inset-y-0 start-5 end-5 flex items-center overflow-hidden">
      <AnimatePresence initial={false}>
        <motion.span
          key={i}
          className="absolute truncate text-[22px] leading-8 font-[450] tracking-[-0.01em] text-muted-foreground"
          initial={reduce ? { opacity: 0 } : { opacity: 0, y: 8, filter: "blur(4px)" }}
          animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
          exit={reduce ? { opacity: 0 } : { opacity: 0, y: -8, filter: "blur(4px)" }}
          transition={reduce ? tween.fade : tween.crossfade}
        >
          {EXAMPLES[i % EXAMPLES.length]}
        </motion.span>
      </AnimatePresence>
    </span>
  );
}
