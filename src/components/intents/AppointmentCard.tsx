"use client";

import { CalendarDays, Clock, MapPin, ShieldCheck, Wallet } from "lucide-react";
import { useState } from "react";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import type { AppointmentData, Payment } from "@/lib/parse/appointment";
import { Chip, Field, formatWhen, Meta, Missing, Placeholder } from "./shared";
import type { CardProps } from "./types";

// ponytail: sample slots, swap for real availability once a lab API is wired in.
const SLOTS = ["7:30 AM", "9:00 AM", "11:30 AM", "2:00 PM"];

const pill =
  "h-8 rounded-full! border border-border px-3 text-[13px] font-medium text-muted-foreground data-[state=on]:border-foreground data-[state=on]:bg-foreground data-[state=on]:text-background";

export function AppointmentCard({ data, interactive }: CardProps<AppointmentData>) {
  const [day, setDay] = useState<Date | null>(null);
  const [slot, setSlot] = useState("");
  const [payment, setPayment] = useState<Payment | "">("");
  // Text edits win over clicks: reset local picks when the parsed value changes.
  const [prevPayment, setPrevPayment] = useState(data.payment);
  if (prevPayment !== data.payment) {
    setPrevPayment(data.payment);
    setPayment("");
  }

  const date = day ?? data.date;
  const when = date ? formatWhen(date, data.hasTime) : null;
  const where = data.zip ? `Near ${data.zip}` : data.place ? `Near ${data.place}` : null;
  const pay = payment || data.payment || "";

  return (
    <div className="flex flex-col gap-3">
      <Field index={0} className="flex flex-col gap-1">
        {data.test ? (
          <h2 className="text-[17px] leading-6 font-[550] tracking-[-0.01em] text-balance">{data.test}</h2>
        ) : (
          <Missing>Which test? Try “cbc”, “lipid panel” or “mri”</Missing>
        )}
        {data.fasting && <Meta>Usually needs 8–12 hours of fasting. Water is fine.</Meta>}
      </Field>

      <Field index={1} className="flex flex-wrap items-center gap-2">
        <Popover>
          <PopoverTrigger asChild disabled={!interactive}>
            <button type="button" aria-label={when ? `Date: ${when.day}. Change date` : "Pick a date"} className="rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
              {when ? <Chip icon={CalendarDays}>{when.day}</Chip> : <Placeholder>Pick a date</Placeholder>}
            </button>
          </PopoverTrigger>
          <PopoverContent className="w-auto p-0" align="start">
            <Calendar mode="single" selected={date ?? undefined} disabled={{ before: new Date() }} onSelect={(d) => d && setDay(d)} />
          </PopoverContent>
        </Popover>
        {when?.time && <Chip icon={Clock}>{when.time}</Chip>}
      </Field>

      {!when?.time && (
        <Field index={2}>
          <ToggleGroup type="single" value={slot} onValueChange={setSlot} disabled={!interactive} className="flex-wrap gap-1.5" aria-label="Time slot">
            {SLOTS.map((s) => (
              <ToggleGroupItem key={s} value={s} className={pill}>
                {s}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </Field>
      )}

      <Field index={3} className="flex items-center gap-2 text-[15px] leading-[22px] text-ink-2">
        <MapPin className="size-5 text-muted-foreground" aria-hidden />
        {where ? <span>{where}</span> : <Placeholder insert=" near ">Add ZIP code</Placeholder>}
      </Field>

      <Field index={4}>
        <ToggleGroup
          type="single"
          value={pay}
          onValueChange={(v) => setPayment(v as Payment | "")}
          disabled={!interactive}
          className="gap-1.5"
          aria-label="How you'll pay"
        >
          <ToggleGroupItem value="insurance" className={pill}>
            <ShieldCheck className="size-3.5" aria-hidden /> Insurance
          </ToggleGroupItem>
          <ToggleGroupItem value="self_pay" className={pill}>
            <Wallet className="size-3.5" aria-hidden /> Self-pay
          </ToggleGroupItem>
        </ToggleGroup>
      </Field>
    </div>
  );
}
