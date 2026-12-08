"use client";

import { ArrowRight, ShieldCheck, Wallet } from "lucide-react";
import { useContext } from "react";
import { formatRange, type PriceData } from "@/lib/parse/price";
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
        <ul className="flex flex-col divide-y divide-border rounded-xl border border-border">
          {data.tests.map((t) => (
            <li key={t.name} className="flex items-baseline justify-between gap-3 px-3 py-2.5">
              <span className="text-[14px] font-semibold">{t.name}</span>
              {t.range ? (
                <span className="text-[16px] font-semibold tabular-nums" style={{ color: LF }}>
                  {t.range[0] !== t.range[1] && t.range[1] > t.range[0] * 2 ? `from $${t.range[0]}` : formatRange(t.range)}
                </span>
              ) : (
                <span className="text-[13px] text-muted-foreground">Shown when you pick a lab</span>
              )}
            </li>
          ))}
          {data.total && (
            <li className="flex items-baseline justify-between gap-3 bg-secondary/60 px-3 py-2.5">
              <span className="text-[14px] font-semibold">Together</span>
              <span className="text-[16px] font-semibold tabular-nums">{formatRange(data.total)}</span>
            </li>
          )}
        </ul>
      </Field>

      <Field index={1} className="grid grid-cols-2 gap-2">
        <div className="flex flex-col gap-1 rounded-xl border border-border p-3">
          <span className="flex items-center gap-1.5 text-[13px] font-semibold">
            <Wallet className="size-4" aria-hidden /> Self-pay
          </span>
          <span className="text-[12px] leading-[17px] text-muted-foreground">
            Typical price at national labs. Some add a small physician fee to self-pay orders.
          </span>
        </div>
        <div className="flex flex-col gap-1 rounded-xl border border-border p-3">
          <span className="flex items-center gap-1.5 text-[13px] font-semibold">
            <ShieldCheck className="size-4" aria-hidden /> With insurance
          </span>
          <span className="text-[12px] leading-[17px] text-muted-foreground">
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
        <p className="text-[11px] leading-4 text-muted-foreground">
          Estimates from published self-pay prices at Quest and Labcorp, December 2026. Your exact price is shown before you pay.
        </p>
      </Field>
    </div>
  );
}
