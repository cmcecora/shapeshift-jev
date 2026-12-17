"use client";

import { ArrowRight, Phone, Siren } from "lucide-react";
import { useContext, useEffect, useState } from "react";
import type { SymptomsData } from "@/lib/parse/symptoms";
import type { TestLookup } from "@/app/api/tests/route";
import { symptomsInText } from "@/lib/booking/questions";
import { booking } from "@/lib/booking/store";
import { useVersion } from "@/lib/version";
import { DraftContext, Field, Missing } from "./shared";
import type { CardProps } from "./types";

const LF = "#4a2d9c";

type Row = { name: string; checks: string | null; fasting?: boolean };

export function SymptomsCard({ data, interactive, text }: CardProps<SymptomsData>) {
  const draft = useContext(DraftContext);
  const version = useVersion();
  const [lookup, setLookup] = useState<TestLookup | null>(null);

  // Once committed (not while a ghost preview), swap the hand-curated list for
  // the DB graph: same typed term, ALL mapped lab/imaging tests, scrollable.
  useEffect(() => {
    if (!interactive || !text || text.trim().length < 2) return;
    let cancelled = false;
    const t = setTimeout(() => {
      fetch(`/api/tests?q=${encodeURIComponent(text.trim())}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (d && !cancelled) setLookup(d);
        })
        .catch(() => {});
    }, 300);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [interactive, text]);

  if (data.emergency) {
    return (
      <Field index={0} className="flex flex-col gap-2 rounded-xl border border-destructive/30 bg-destructive/8 p-4" >
        <span className="flex items-center gap-2 text-[16px] font-semibold text-destructive">
          <Siren className="size-5" aria-hidden /> This needs care now, not a lab test
        </span>
        <p className="text-[14px] leading-5 text-ink-2">
          {data.crisis
            ? "If you're thinking about suicide or hurting yourself, call or text 988 (Suicide & Crisis Lifeline) now. If you're in danger, call 911."
            : "Call 911 or go to the nearest emergency room. Don't wait for a lab appointment."}
        </p>
        <a
          href={data.crisis ? "tel:988" : "tel:911"}
          className="inline-flex h-10 w-fit items-center gap-2 rounded-full bg-destructive px-4 text-[14px] font-medium text-white"
        >
          <Phone className="size-4" aria-hidden /> Call {data.crisis ? "988" : "911"}
        </a>
      </Field>
    );
  }

  if (!data.topics.length) {
    return (
      <Field index={0}>
        <Missing>Tell me a symptom or condition, like “always tired” or “test for diabetes”.</Missing>
      </Field>
    );
  }

  const dbTests = lookup?.tests ?? [];
  const rows: Row[] = dbTests.length ? dbTests : data.tests;

  return (
    <div className="flex flex-col gap-3">
      <Field index={0} className="flex flex-col gap-2">
        <div className="flex flex-wrap gap-1.5">
          {data.topics.map((t) => (
            <span key={t.id} className="rounded-full px-2.5 py-1 text-[12px] font-semibold text-white" style={{ background: LF }}>
              {t.label}
            </span>
          ))}
        </div>
        <p className="text-[14px] leading-5 text-ink-2">
          {dbTests.length && lookup?.entity
            ? `${lookup.entity.name} · ${dbTests.length} related ${dbTests.length === 1 ? "test" : "tests"}`
            : data.topics[0].why}
        </p>
      </Field>

      <Field index={1}>
        <ul className="flex max-h-[320px] flex-col divide-y divide-border overflow-y-auto overscroll-contain rounded-xl border border-border">
          {rows.map((test) => (
            <li key={test.name} className="flex items-center gap-3 px-3 py-2.5">
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="text-[14px] font-semibold">
                  {test.name}
                  {test.fasting && <span className="ms-2 text-[11px] font-medium text-caution-text">Fasting</span>}
                </span>
                {test.checks && <span className="text-[12px] text-muted-foreground">{test.checks}</span>}
              </span>
              <button
                type="button"
                disabled={!interactive || !draft}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  if (version === "original") return draft?.replace(`book a ${test.name.toLowerCase()}`);
                  // New flow: Book goes to the "near me" lab finder for this test.
                  const phrase = `${test.name.toLowerCase()} lab near me`;
                  booking.set(phrase, { test: test.name, company: null, where: null, searched: symptomsInText(text ?? "") });
                  draft?.go("findlab", phrase);
                }}
                className="inline-flex h-8 shrink-0 items-center gap-1 rounded-full border px-3 text-[13px] font-medium transition-colors hover:bg-secondary disabled:opacity-50"
                style={{ borderColor: LF, color: LF }}
                aria-label={`Book a ${test.name}`}
              >
                Book <ArrowRight className="size-3.5" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      </Field>

      <Field index={2}>
        <p className="text-[12px] leading-[18px] text-muted-foreground">
          General information, not a diagnosis. Your results are reviewed by a board-certified LabFinder physician, and you can talk to a provider about what to do next.
        </p>
      </Field>
    </div>
  );
}
