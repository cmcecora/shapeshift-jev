"use client";

import { animate, motion, useMotionValue, useReducedMotion, useTransform } from "motion/react";
import { Check, ChevronLeft, ChevronRight, ShieldCheck } from "lucide-react";
import Image from "next/image";
import { useEffect, useRef, useState, type ReactNode, type Ref } from "react";
import type { EligibilityResult } from "@/lib/eligibility";
import { easeOut, spring } from "@/lib/motion";
import { cn } from "@/lib/utils";
import { FlowItem, FlowScreen, NextPill, WordReveal } from "../shared";
import { LabMap } from "./LabMap";

/**
 * The four in-between screens: stat, covered tests, stories, labs near you. Every sample is labeled as such.
 * Effect delays below are from the screen mounting, like WordReveal's; the half-speed numbers come from the prototype at 2x.
 */

export type StatScreenProps = { result: EligibilityResult; uploadDemo: boolean; onNext: () => void };
export type CoveredScreenProps = { tests: string[]; onNext: () => void };
export type NextOnlyProps = { onNext: () => void };

// ---------- Copy and picking logic (pure, tested) ----------

/** The line under `$0` and the fine print for the stat screen. */
export function statCopy(result: EligibilityResult, uploadDemo: boolean) {
  if (result.labsFree)
    return {
      line: `for ${result.kind === "medicaid" ? "Medicaid" : "Medicare"}-covered lab tests`,
      fine: "Simulated check. Covered lab tests have no out-of-pocket cost on this plan.",
    };
  return {
    line: `for preventive screenings with your ${uploadDemo ? "" : `${result.carrierName} `}plan`,
    fine: "Simulated check. Many preventive screenings cost $0 in-network under the ACA. Your plan may differ.",
  };
}

const KNOWN_TESTS = [
  { re: /cbc|complete blood/i, tube: "tube-cbc", purpose: "Red and white cells, platelets" },
  { re: /lipid/i, tube: "tube-lipid", purpose: "Cholesterol and heart health" },
  { re: /a1c/i, tube: "tube-a1c", purpose: "Your 3-month blood sugar average" },
  { re: /thyroid|tsh/i, tube: "tube-tsh", purpose: "Energy, weight and metabolism" },
];
const knownTest = (test: string) => KNOWN_TESTS.find((t) => t.re.test(test));

/** Tube photo for a test; any other test alternates lipid / tsh by its position. */
export const tubeFor = (test: string, i: number) => knownTest(test)?.tube ?? (i % 2 ? "tube-tsh" : "tube-lipid");
export const purposeFor = (test: string) => knownTest(test)?.purpose ?? "Lab test";

const CARD_W = 232;
const GAP = 12;
/** Whole story cards that fit the viewport (at least one); before it is measured, assume two. */
export const visibleCards = (width: number) => (width > 0 ? Math.max(1, Math.floor((width + GAP) / (CARD_W + GAP))) : 2);

// ---------- Shared bits ----------

const HEADLINE = "text-[26px] leading-[31px] font-semibold tracking-[-0.02em] text-balance text-[#2a1a5e]";
const LAVENDER_CHIP = "inline-flex items-center rounded-full bg-[#f3f0fb] font-medium text-[#4a2d9c]";
const img = (name: string) => `/eligibility/${name}.jpg`;

/** Fills its relative, fixed-ratio parent and settles from 1.06x to 1x as the screen enters. */
function Photo({ name, alt, sizes }: { name: string; alt: string; sizes: string }) {
  const reduce = useReducedMotion();
  return (
    <motion.div
      className="absolute inset-0"
      initial={reduce ? false : { scale: 1.06 }}
      animate={{ scale: 1 }}
      transition={{ duration: 2.2, ease: easeOut }}
    >
      <Image src={img(name)} alt={alt} fill sizes={sizes} unoptimized className="object-cover" />
    </motion.div>
  );
}

function NextRow({ fine, onNext }: { fine: ReactNode; onNext: () => void }) {
  return (
    <FlowItem className="flex items-end justify-between gap-4">
      <p className="text-muted-foreground max-w-[340px] text-[11px] leading-[15px]">{fine}</p>
      <NextPill onNext={onNext} />
    </FlowItem>
  );
}

// ---------- 1 · Stat ----------

const DEMO_NOTE = "Demo: card photos aren't read.";

export function StatScreen({ result, uploadDemo, onNext }: StatScreenProps) {
  const { line, fine } = statCopy(result, uploadDemo);
  return (
    <FlowScreen className="flex flex-col gap-3.5">
      <FlowItem className="relative aspect-[3/2] overflow-hidden rounded-xl bg-[#e9e5df]">
        <Photo
          name="hero-draw"
          alt="A lab technician preparing to draw blood from a smiling patient"
          sizes="(min-width: 560px) 520px, 100vw"
        />
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 bg-[linear-gradient(90deg,rgb(250_248_245/0.7),rgb(250_248_245/0)_58%)]"
        />
        <div className="absolute top-5 left-[22px] z-[1] max-w-[190px] text-[#2a1a5e]">
          <div className="text-[64px] leading-none font-semibold tracking-[-0.04em] tabular-nums">$0</div>
          <p className="mt-2 text-[16px] leading-[21px] font-medium">
            <WordReveal text={line} />
          </p>
        </div>
      </FlowItem>
      <NextRow
        fine={
          <>
            {fine}
            {uploadDemo && <span className="block">{DEMO_NOTE}</span>}
          </>
        }
        onNext={onNext}
      />
    </FlowScreen>
  );
}

// ---------- 2 · Covered tests ----------

function CoveredRow({ test, i }: { test: string; i: number }) {
  const reduce = useReducedMotion();
  return (
    <FlowItem className="border-border flex items-center justify-between gap-3 border-b py-2.5">
      <div className="min-w-0">
        <div className="flex items-center gap-2 text-[16px] leading-[21px] font-semibold">
          {test}
          <motion.span
            className="grid size-[18px] shrink-0 place-items-center rounded-full bg-[#4a2d9c] text-white"
            initial={reduce ? false : { scale: 0 }}
            animate={{ scale: 1 }}
            transition={{ ...spring.snappyHalf, delay: 1.04 + i * 0.24 }}
          >
            <Check className="size-[11px] stroke-[3.2]" aria-hidden />
          </motion.span>
        </div>
        <div className="text-muted-foreground mt-0.5 text-[13px]">{purposeFor(test)}</div>
      </div>
      <div className="relative size-[68px] shrink-0 overflow-hidden rounded-full bg-[#f1eef8]">
        <motion.div
          className="absolute inset-0"
          initial={reduce ? false : { rotate: -28, scale: 0.7, opacity: 0 }}
          animate={{ rotate: 0, scale: 1, opacity: 1 }}
          transition={{ ...spring.snappyHalf, delay: 0.24 + i * 0.18 }}
        >
          <Image src={img(tubeFor(test, i))} alt="" fill sizes="68px" unoptimized className="scale-[1.65] object-cover" />
        </motion.div>
      </div>
    </FlowItem>
  );
}

export function CoveredScreen({ tests, onNext }: CoveredScreenProps) {
  return (
    <FlowScreen className="flex flex-col gap-3.5">
      <h2 className={HEADLINE}>
        <WordReveal text="Your plan likely covers these common tests." accent="covers" />
      </h2>
      <div>
        {tests.map((test, i) => (
          <CoveredRow key={test} test={test} i={i} />
        ))}
      </div>
      <NextRow fine="Coverage depends on your plan and why a test is ordered. Simulated, not a guarantee." onNext={onNext} />
    </FlowScreen>
  );
}

// ---------- 3 · Stories ----------

const STORIES = [
  { img: "person-dana", who: "Dana R., 41", test: "a lipid panel", hospital: 186, labfinder: 42 },
  { img: "person-marcus", who: "Marcus T., 56", test: "a hemoglobin A1C", hospital: 142, labfinder: 28 },
  { img: "person-priya", who: "Priya K., 33", test: "a thyroid panel", hospital: 215, labfinder: 55 },
  { img: "person-leo", who: "Leo M., 62", test: "a metabolic panel", hospital: 168, labfinder: 31 },
];
/** Seconds after the screen mounts, or after a slide, before a card plays its strike, chip and count. */
const FIRST_PLAY = 1.1;
const SLIDE_PLAY = 0.4;

/** Card -> seconds before it plays. Cards in the first `vis` slots that have no entry yet play on mount; the rest wait to slide in. */
export const seedPlayed = (played: Record<number, number>, vis: number) => {
  const missing = Array.from({ length: vis }, (_, i) => i).filter((i) => played[i] === undefined);
  return missing.length ? { ...played, ...Object.fromEntries(missing.map((i) => [i, FIRST_PLAY])) } : played;
};

/** "$N" counting up from $0 over 1.4 s once `play` is set; shows the final amount at once under reduced motion. */
function CountUp({ to, play, delay = 0 }: { to: number; play: boolean; delay?: number }) {
  const reduce = useReducedMotion();
  const value = useMotionValue(reduce ? to : 0);
  const text = useTransform(value, (n) => `$${Math.round(n)}`);
  useEffect(() => {
    if (reduce) {
      value.set(to);
      return;
    }
    if (!play) return;
    const controls = animate(value, to, { duration: 1.4, ease: easeOut, delay: delay + 0.2 });
    return () => controls.stop();
  }, [reduce, play, delay, to, value]);
  return <motion.span className="text-[#4a2d9c] tabular-nums">{text}</motion.span>;
}

/** `delay` is undefined until the card has slid into view; then the strike draws, the chip pops and the savings count up. */
function StoryCard({ story, delay }: { story: (typeof STORIES)[number]; delay: number | undefined }) {
  const reduce = useReducedMotion();
  const play = reduce || delay !== undefined;
  return (
    <article className="w-[232px] shrink-0 rounded-xl bg-[#f7f5fb] px-2 pt-2 pb-4">
      <div className="relative h-[172px] overflow-hidden rounded-md">
        <Image
          src={img(story.img)}
          alt="Sample customer portrait"
          fill
          sizes="216px"
          unoptimized
          loading="eager"
          className="object-cover"
        />
        <span className="text-ink-2 absolute top-2 left-2 inline-flex h-6 items-center gap-1 rounded-full bg-white px-[9px] text-[12px] font-semibold shadow-[0_1px_3px_rgb(0_0_0/0.15)]">
          Hospital
          <span className="relative">
            {`$${story.hospital}`}
            <motion.span
              className="absolute inset-x-[-2px] top-1/2 -mt-[0.75px] h-[1.5px] origin-left bg-[#b42318]"
              initial={reduce ? false : { scaleX: 0 }}
              animate={{ scaleX: play ? 1 : 0 }}
              transition={{ duration: 0.56, ease: easeOut, delay }}
            />
          </span>
        </span>
        <motion.span
          className="absolute right-2 bottom-2 inline-flex h-6 items-center rounded-full bg-[#4a2d9c] px-[9px] text-[12px] font-semibold text-white shadow-[0_1px_3px_rgb(0_0_0/0.15)]"
          initial={reduce ? false : { scale: 0.6, opacity: 0 }}
          animate={play ? { scale: 1, opacity: 1 } : { scale: 0.6, opacity: 0 }}
          transition={{ ...spring.snappyHalf, delay }}
        >
          {`LabFinder $${story.labfinder}`}
        </motion.span>
      </div>
      <div className="text-ink-2 mt-3 text-center text-[13px]">{story.who}</div>
      <div className="mt-0.5 text-center text-[22px] leading-[26px] font-semibold tracking-[-0.01em]">
        Saved <CountUp to={story.hospital - story.labfinder} play={play} delay={delay} />
        <span className="text-ink-2 block text-[14px] leading-5 font-medium tracking-normal">on {story.test}</span>
      </div>
      <div className="text-muted-foreground mt-2 flex items-center justify-center gap-[5px] text-[12px]">
        <ShieldCheck className="size-3" aria-hidden />
        Sample story
      </div>
    </article>
  );
}

function Arrow({
  dir,
  disabled,
  onClick,
  ref,
}: {
  dir: "prev" | "next";
  disabled: boolean;
  onClick: () => void;
  ref?: Ref<HTMLButtonElement>;
}) {
  const Icon = dir === "prev" ? ChevronLeft : ChevronRight;
  return (
    <button
      ref={ref}
      type="button"
      aria-label={dir === "prev" ? "Previous story" : "Next story"}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "bg-foreground focus-visible:outline-ring absolute top-[76px] z-[2] grid size-[34px] place-items-center rounded-full text-white shadow-[0_2px_6px_rgb(0_0_0/0.15)] transition-[background-color,color,box-shadow,scale] duration-200 ease-out focus-visible:outline-2 focus-visible:outline-offset-2 active:scale-[0.94] disabled:bg-[#ecebe8] disabled:text-[#b3b0a8] disabled:shadow-none disabled:active:scale-100 motion-reduce:active:scale-100",
        dir === "prev" ? "left-1.5" : "right-1.5",
      )}
    >
      <Icon className="size-4" aria-hidden />
    </button>
  );
}

export function StoriesScreen({ onNext }: NextOnlyProps) {
  const reduce = useReducedMotion();
  const viewport = useRef<HTMLDivElement>(null);
  const [vis, setVis] = useState(2);
  // Card -> seconds before it plays. Seeded from the first measurement so a phone's peeking card waits; each slide plays the card sliding in.
  const [played, setPlayed] = useState<Record<number, number>>({});
  useEffect(() => {
    const el = viewport.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      const n = visibleCards(el.clientWidth);
      setVis(n);
      setPlayed((p) => seedPlayed(p, n));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const [idx, setIdx] = useState(0);
  const maxIdx = Math.max(0, STORIES.length - vis);
  const at = Math.min(idx, maxIdx);
  // A double click must not skip a card: clicks are ignored while the track is moving.
  const sliding = useRef(false);
  const prevBtn = useRef<HTMLButtonElement>(null);
  const nextBtn = useRef<HTMLButtonElement>(null);
  const slide = (to: number) => {
    const next = Math.max(0, Math.min(maxIdx, to));
    if (sliding.current || next === at) return;
    sliding.current = !reduce;
    const entering = next + vis - 1;
    setIdx(next);
    setPlayed((p) => (p[entering] === undefined ? { ...p, [entering]: SLIDE_PLAY } : p));
    // The pressed arrow disables at the end of the row; keep keyboard focus on the other one.
    const active = document.activeElement;
    if (next === maxIdx && active === nextBtn.current) requestAnimationFrame(() => prevBtn.current?.focus());
    if (next === 0 && active === prevBtn.current) requestAnimationFrame(() => nextBtn.current?.focus());
  };

  return (
    <FlowScreen className="flex flex-col gap-3.5">
      <FlowItem className="flex">
        <span className={cn(LAVENDER_CHIP, "h-[26px] gap-1.5 px-2.5 text-[12px]")}>
          <ShieldCheck className="size-3" aria-hidden />
          Sample stories
        </span>
      </FlowItem>
      <h2 className={HEADLINE}>
        <WordReveal text="Real savings start here" accent="savings" />
      </h2>
      <FlowItem className="text-ink-2 -mt-1.5 text-[14px]">What people paid after checking their coverage first.</FlowItem>
      <FlowItem className="relative">
        <div ref={viewport} role="group" aria-roledescription="carousel" aria-label="Sample stories" className="overflow-hidden rounded-xl">
          <motion.div
            className="flex gap-3"
            initial={false}
            animate={{ x: -at * (CARD_W + GAP) }}
            transition={reduce ? { duration: 0 } : spring.settleHalf}
            onAnimationComplete={() => {
              sliding.current = false;
            }}
          >
            {STORIES.map((story, i) => (
              <StoryCard key={story.img} story={story} delay={played[i]} />
            ))}
          </motion.div>
        </div>
        <Arrow ref={prevBtn} dir="prev" disabled={at === 0} onClick={() => slide(at - 1)} />
        <Arrow ref={nextBtn} dir="next" disabled={at === maxIdx} onClick={() => slide(at + 1)} />
      </FlowItem>
      <FlowItem>
        <div className="flex justify-center gap-1.5" aria-hidden>
          {Array.from({ length: maxIdx + 1 }, (_, i) => (
            <span
              key={i}
              className={cn(
                "h-1.5 rounded-full transition-[width,background-color] duration-300 ease-out motion-reduce:transition-none",
                i === at ? "bg-foreground w-[18px]" : "w-1.5 bg-[#d9d6cf]",
              )}
            />
          ))}
        </div>
      </FlowItem>
      <NextRow fine="Sample stories with AI-generated photos. Amounts are illustrative, not real customers." onNext={onNext} />
    </FlowScreen>
  );
}

// ---------- 4 · Labs near you ----------

function LabTile({ media, chip, title, text }: { media: ReactNode; chip: string; title: string; text: string }) {
  return (
    <FlowItem className="border-border bg-card overflow-hidden rounded-lg border">
      <div className="relative overflow-hidden">
        {media}
        <span
          className={cn(
            LAVENDER_CHIP,
            "absolute top-2 left-2 z-[1] h-[22px] bg-white/90 px-[7px] text-[11px] shadow-[0_1px_3px_rgb(0_0_0/0.12)]",
          )}
        >
          {chip}
        </span>
      </div>
      <div className="px-3 pt-2.5 pb-3">
        <div className="text-[14px] leading-[18px] font-semibold">{title}</div>
        <div className="text-muted-foreground mt-[3px] text-[12px] leading-4">{text}</div>
      </div>
    </FlowItem>
  );
}

const LabPhoto = ({ name, alt, ratio }: { name: string; alt: string; ratio: string }) => (
  <div className={cn("relative", ratio)}>
    <Photo name={name} alt={alt} sizes="(min-width: 560px) 255px, 45vw" />
  </div>
);

const STACK = ["lab-storefront", "lab-waiting", "lab-chair", "hero-draw"];

export function LabsScreen({ onNext }: NextOnlyProps) {
  return (
    <FlowScreen className="flex flex-col gap-3.5">
      <FlowItem className="flex">
        <span className={cn(LAVENDER_CHIP, "h-[26px] px-2.5 text-[12px]")}>Based on your plan</span>
      </FlowItem>
      <h2 className={HEADLINE}>
        <WordReveal text="In-network labs near you" accent="near you" />
      </h2>
      <div className="grid grid-cols-2 items-start gap-2.5">
        <div className="flex flex-col gap-2.5">
          <LabTile media={<LabMap />} chip="In-network" title="Northside Diagnostic Lab" text="0.4 mi · Opens 7:00 AM · Walk-ins welcome" />
          <LabTile
            media={<LabPhoto name="lab-storefront" alt="A neighborhood lab with a lavender awning" ratio="aspect-[3/2]" />}
            chip="In-network"
            title="Elm Street Patient Center"
            text="1.1 mi · Open until 6:00 PM"
          />
          <LabTile
            media={<LabPhoto name="lab-kit" alt="An open at-home blood collection kit" ratio="aspect-[3/2]" />}
            chip="Available"
            title="At-home collection"
            text="A technician comes to you. Many plans cover it."
          />
        </div>
        <div className="flex flex-col gap-2.5">
          <LabTile
            media={<LabPhoto name="lab-chair" alt="An empty blood draw chair by a window" ratio="aspect-square" />}
            chip="Good to know"
            title="Most visits take about 10 minutes"
            text="Bring a photo ID and your insurance card."
          />
          <FlowItem className="border-border bg-card rounded-lg border px-3 pt-2.5 pb-3">
            <div className="text-[44px] leading-none font-semibold tracking-[-0.03em] text-[#2a1a5e] tabular-nums">6</div>
            <div className="text-ink-2 mt-1.5 text-[13px] leading-4">in-network labs within 2 miles of you</div>
            <div className="mt-3 flex" aria-hidden>
              {STACK.map((name) => (
                <span key={name} className="relative -ml-[7px] size-[26px] overflow-hidden rounded-full border-2 border-white first:ml-0">
                  <Image src={img(name)} alt="" fill sizes="26px" unoptimized className="object-cover" />
                </span>
              ))}
            </div>
          </FlowItem>
          <LabTile
            media={<LabPhoto name="lab-waiting" alt="A calm lab waiting room with lavender chairs" ratio="aspect-video" />}
            chip="In-network"
            title="Riverside Lab"
            text="1.6 mi · Shortest waits before 9:00 AM"
          />
        </div>
      </div>
      <NextRow fine="Lab names, distances and hours are sample data." onNext={onNext} />
    </FlowScreen>
  );
}
