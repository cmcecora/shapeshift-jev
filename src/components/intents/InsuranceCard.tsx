"use client";

import { Loader2, Lock, ShieldCheck } from "lucide-react";
import { useId, useState, type ReactNode } from "react";
import { Input } from "@/components/ui/input";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { CARRIERS, type InsuranceData, type Relationship } from "@/lib/parse/insurance";
import { Field, useSeeded } from "./shared";
import type { CardProps } from "./types";
import { UploadSlot } from "./UploadSlot";

const LF = "#4a2d9c";

const RELATIONS: [Relationship, string][] = [
  ["self", "Me"],
  ["spouse", "Spouse"],
  ["parent", "Parent"],
  ["other", "Other"],
];

const pill =
  "h-8 rounded-full! border border-border px-3 text-[13px] font-medium text-muted-foreground data-[state=on]:border-foreground data-[state=on]:bg-foreground data-[state=on]:text-background";

export function InsuranceCard({ data, interactive }: CardProps<InsuranceData>) {
  const [carrier, setCarrier] = useSeeded(data.carrier ?? "");
  const [memberId, setMemberId] = useSeeded(data.memberId ?? "");
  const [group, setGroup] = useSeeded(data.group ?? "");
  const [relationship, setRelationship] = useSeeded<Relationship>(data.relationship ?? "self");
  const [holder, setHolder] = useSeeded(data.holder ?? "");
  const [dob, setDob] = useState("");
  const carriersId = useId();
  const [scan, setScan] = useState<{ status: "reading" | "done" | "error"; error?: string } | null>(null);

  const holderName = relationship === "self" ? "You" : holder || "Policy holder";

  // One-shot read: the front card image goes to the extraction service and
  // the fields below fill in place when the result lands.
  const scanCard = async (file: File) => {
    setScan({ status: "reading" });
    try {
      const fd = new FormData();
      fd.append("card", file);
      const res = await fetch("/api/extract-insurance-card", { method: "POST", body: fd });
      const d = await res.json();
      if (!d.ok) {
        setScan({
          status: "error",
          error:
            d.error?.code === "DOC_TYPE_REJECTED"
              ? "That doesn&apos;t look like an insurance card. Try a clearer photo of the front."
              : (d.error?.message ?? "Couldn't read the card."),
        });
        return;
      }
      const x = d.data;
      if (x.insCompany) setCarrier(x.insCompany);
      if (x.insMemberId) setMemberId(x.insMemberId.toUpperCase());
      if (x.insGroupNumber) setGroup(x.insGroupNumber.toUpperCase());
      const holderFull = [x.holderFirstName, x.holderLastName].filter(Boolean).join(" ").trim();
      if (holderFull) {
        setHolder(holderFull);
        setRelationship("other");
      }
      setScan({ status: "done" });
    } catch {
      setScan({ status: "error", error: "Couldn't reach the extraction service. Try again." });
    }
  };

  return (
    <fieldset disabled={!interactive} className="flex min-w-0 flex-col gap-4">
      {/* Live preview of the member card, so people can check it against the one in their wallet. */}
      <Field index={0}>
        <div
          className="relative flex aspect-[1.75] max-h-44 w-full flex-col justify-between overflow-hidden rounded-xl p-4 text-white shadow-sm"
          style={{ background: `linear-gradient(135deg, ${LF}, #7b5ce0)` }}
          aria-label="Insurance card preview"
        >
          <div className="flex items-start justify-between gap-2">
            <span className="text-[16px] leading-5 font-semibold">{carrier || "Insurance carrier"}</span>
            <ShieldCheck className="size-5 opacity-80" aria-hidden />
          </div>
          <div className="flex flex-col">
            <span className="text-[10px] tracking-wider uppercase opacity-70">Member ID</span>
            <span className="font-mono text-[18px] tracking-wider">{memberId || "XXXXXXXXX"}</span>
          </div>
          <div className="flex justify-between gap-3 text-[12px]">
            <Preview label="Policy holder">{holderName}</Preview>
            <Preview label="Group">{group || "—"}</Preview>
          </div>
        </div>
      </Field>

      <Field index={1} className="flex flex-col gap-3">
        <Labeled text="Insurance carrier">
          <Input value={carrier} onChange={(e) => setCarrier(e.target.value)} list={carriersId} placeholder="e.g. Aetna, Cigna, Medicare" autoComplete="off" />
          <datalist id={carriersId}>
            {CARRIERS.map(([, name]) => (
              <option key={name} value={name} />
            ))}
          </datalist>
        </Labeled>
        <div className="grid grid-cols-[3fr_2fr] gap-3">
          <Labeled text="Member ID">
            <Input value={memberId} onChange={(e) => setMemberId(e.target.value.toUpperCase())} placeholder="On the front of your card" autoComplete="off" className="font-mono" />
          </Labeled>
          <Labeled text="Group number" optional>
            <Input value={group} onChange={(e) => setGroup(e.target.value.toUpperCase())} placeholder="If listed" autoComplete="off" className="font-mono" />
          </Labeled>
        </div>
      </Field>

      <Field index={2} className="flex flex-col gap-3">
        <div className="flex flex-col gap-1.5 text-[13px] text-ink-2">
          <span id={`${carriersId}-rel`}>Who is the policy holder?</span>
          <ToggleGroup
            type="single"
            value={relationship}
            onValueChange={(v) => v && setRelationship(v as Relationship)}
            className="flex-wrap gap-1.5"
            aria-labelledby={`${carriersId}-rel`}
          >
            {RELATIONS.map(([value, label]) => (
              <ToggleGroupItem key={value} value={value} className={pill}>
                {label}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </div>
        {relationship !== "self" && (
          <div className="grid grid-cols-[3fr_2fr] gap-3">
            <Labeled text="Policy holder's full name">
              <Input value={holder} onChange={(e) => setHolder(e.target.value)} placeholder="As shown on the card" autoComplete="off" />
            </Labeled>
            <Labeled text="Date of birth">
              <Input type="date" value={dob} onChange={(e) => setDob(e.target.value)} />
            </Labeled>
          </div>
        )}
      </Field>

      <Field index={3} className="flex flex-col gap-3">
        <UploadSlot
          label="Front of Insurance Card"
          prompt="Tap here to upload a photo of the front of your card"
          info="The side with your name and member ID."
          onFile={scanCard}
        />
        <UploadSlot label="Back of Insurance Card" prompt="Tap here to upload a photo of the back of your card" info="The side with claims addresses and phone numbers." />

        {/* Extraction status: the fields above fill in when the read lands. */}
        {scan?.status === "reading" && (
          <p className="flex items-center gap-2 text-[13px] text-ink-2" role="status">
            <Loader2 className="size-4 animate-spin" aria-hidden /> Reading your card…
          </p>
        )}
        {scan?.status === "done" && (
          <p className="flex items-center gap-2 text-[13px] text-emerald-700 dark:text-emerald-400" role="status">
            <ShieldCheck className="size-4" aria-hidden /> Card read — check the details above.
          </p>
        )}
        {scan?.status === "error" && (
          <p role="alert" className="text-[13px] text-destructive">
            {scan.error}
          </p>
        )}
      </Field>

      <Field index={4} className="flex items-center gap-1.5 text-[12px] text-muted-foreground">
        <Lock className="size-3.5" aria-hidden /> The front photo is read to fill in your details and isn&apos;t stored.
      </Field>
    </fieldset>
  );
}

function Preview({ label, children }: { label: string; children: ReactNode }) {
  return (
    <span className="flex min-w-0 flex-col">
      <span className="text-[10px] tracking-wider uppercase opacity-70">{label}</span>
      <span className="truncate font-medium">{children}</span>
    </span>
  );
}

function Labeled({ text, optional, children }: { text: string; optional?: boolean; children: ReactNode }) {
  return (
    <label className="flex min-w-0 flex-col gap-1.5 text-[13px] text-ink-2">
      <span>
        {text} {optional && <span className="text-muted-foreground">(optional)</span>}
      </span>
      {children}
    </label>
  );
}
