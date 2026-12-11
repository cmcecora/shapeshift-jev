"use client";

import { ArrowRight, ShieldCheck, Wallet } from "lucide-react";
import { useContext } from "react";
import { formatRange, type PriceData } from "@/lib/parse/price";
import { formatDollars, MEDICARE_SOURCE } from "@/lib/prices";
import { DraftContext, Field, Missing } from "./shared";
import type { CardProps } from "./types";

const LF = "#4a2d9c";

export function PriceCard({ data, interactive }: CardProps<PriceData>) {
  const draft = useContext(DraftContext);
  if (!data.tests.length) {
    return (
      <Field index={0}>
        <Missing>Which test? Try “how much is a cbc” or “lipid panel price”.</Missing>
      </Field>
    );
  }
  const first = data.tests[0].name.toLowerCase();
  const go = (text: string) => draft?.replace(text);

  return (
    <div className="flex flex-col gap-3">
      <Field index={0}>
        <ul className="divide-border border-border flex flex-col divide-y rounded-xl border">
          {data.tests.map((t) => (
            <li key={t.name} className="flex items-start justify-between gap-3 px-3 py-2.5">
              <span className="flex min-w-0 flex-col">
                <span className="text-[14px] font-semibold">{t.name}</span>
                {t.medicare && (
                  <span className="text-muted-foreground text-[11px] leading-4">
                    {t.medicare.note ? `${t.medicare.note} · ` : ""}CPT {t.medicare.codes.join(", ")}
                  </span>
                )}
              </span>
              <span className="flex shrink-0 flex-col items-end">
                {t.range ? (
                  <>
                    <span className="text-[16px] font-semibold tabular-nums" style={{ color: LF }}>
                      {t.range[0] !== t.range[1] && t.range[1] > t.range[0] * 2 ? `from $${t.range[0]}` : formatRange(t.range)}
                    </span>
                    {t.medicare && (
                      <span className="text-muted-foreground text-[11px] leading-4 tabular-nums">
                        Medicare pays {formatDollars(t.medicare.amount)}
                      </span>
                    )}
                  </>
                ) : t.medicare ? (
                  <>
                    <span className="text-[16px] font-semibold tabular-nums" style={{ color: LF }}>
                      {formatDollars(t.medicare.amount)}
                    </span>
                    <span className="text-muted-foreground text-[11px] leading-4">Medicare rate</span>
                  </>
                ) : (
                  <span className="text-muted-foreground text-[13px]">Shown when you pick a lab</span>
                )}
              </span>
            </li>
          ))}
          {data.total ? (
            <li className="bg-secondary/60 flex items-baseline justify-between gap-3 px-3 py-2.5">
              <span className="text-[14px] font-semibold">Together</span>
              <span className="text-[16px] font-semibold tabular-nums">{formatRange(data.total)}</span>
            </li>
          ) : (
            data.medicareTotal !== null && (
              <li className="bg-secondary/60 flex items-baseline justify-between gap-3 px-3 py-2.5">
                <span className="text-[14px] font-semibold">Together, Medicare rate</span>
                <span className="text-[16px] font-semibold tabular-nums">{formatDollars(data.medicareTotal)}</span>
              </li>
            )
          )}
        </ul>
      </Field>

      <Field index={1} className="grid grid-cols-2 gap-2">
        <div className="border-border flex flex-col gap-1 rounded-xl border p-3">
          <span className="flex items-center gap-1.5 text-[13px] font-semibold">
            <Wallet className="size-4" aria-hidden /> Self-pay
          </span>
          <span className="text-muted-foreground text-[12px] leading-[17px]">
            Typical price at national labs. Some add a small physician fee to self-pay orders.
          </span>
        </div>
        <div className="border-border flex flex-col gap-1 rounded-xl border p-3">
          <span className="flex items-center gap-1.5 text-[13px] font-semibold">
            <ShieldCheck className="size-4" aria-hidden /> With insurance
          </span>
          <span className="text-muted-foreground text-[12px] leading-[17px]">
            Preventive screening at an in-network lab is often $0. Otherwise your deductible applies.
          </span>
        </div>
      </Field>

      <Field index={2} className="flex flex-wrap gap-2">
        {[
          { label: "Book self-pay", text: `book a ${first} self pay` },
          { label: "Use my insurance", text: "insurance" },
          { label: "Find a lab", text: `${first} lab near me` },
        ].map((a, i) => (
          <button
            key={a.label}
            type="button"
            disabled={!interactive || !draft}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => go(a.text)}
            className="inline-flex h-9 items-center gap-1 rounded-full border px-3.5 text-[13px] font-medium disabled:opacity-50"
            style={i === 0 ? { background: LF, borderColor: LF, color: "white" } : { borderColor: LF, color: LF }}
          >
            {a.label} {i === 0 && <ArrowRight className="size-3.5" aria-hidden />}
          </button>
        ))}
      </Field>

      <Field index={3}>
        <p className="text-muted-foreground text-[11px] leading-4">
          Self-pay: published prices at Quest and Labcorp, December 2026. Medicare rate: what Medicare pays nationally, from the CMS
          Clinical Laboratory Fee Schedule ({MEDICARE_SOURCE.clfs}) and Physician Fee Schedule ({MEDICARE_SOURCE.pfs}). Cash prices are
          often higher. Your exact price is shown before you pay.
        </p>
      </Field>
    </div>
  );
}
