"use client";

import { Building2, CalendarDays, Clock, MapPin, ShieldCheck, TestTube, Wallet } from "lucide-react";
import { useId, useState, type ComponentProps } from "react";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { COMPANIES, type AppointmentData, type Payment } from "@/lib/parse/appointment";
import { Chip, Field, formatWhen, Meta, Placeholder } from "./shared";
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
  const where = [data.address, data.zip ?? (data.place && `near ${data.place}`)].filter(Boolean).join(", ");
  const labsId = useId();
  const pay = payment || data.payment || "";

  return (
    <div className="flex flex-col gap-3">
      <Field index={0} className="flex flex-col gap-1">
        <LabeledInput icon={TestTube} label="Test" value={data.test} placeholder="e.g. CBC, lipid panel, MRI" disabled={!interactive} className="font-[550]" />
        {data.fasting && <Meta className="ps-7">Usually needs 8–12 hours of fasting. Water is fine.</Meta>}
      </Field>

      <Field index={1} className="flex flex-col gap-1.5">
        <LabeledInput icon={Building2} label="Lab" value={data.company} placeholder="Lab company, e.g. Labcorp" list={labsId} disabled={!interactive} />
        <datalist id={labsId}>
          {COMPANIES.map(([, name]) => (
            <option key={name} value={name} />
          ))}
        </datalist>
        <LabeledInput icon={MapPin} label="Address" value={where} placeholder="Street address or ZIP code" disabled={!interactive} />
      </Field>

      <Field index={2} className="flex flex-wrap items-center gap-2">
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
        <Field index={3}>
          <ToggleGroup type="single" value={slot} onValueChange={setSlot} disabled={!interactive} className="flex-wrap gap-1.5" aria-label="Time slot">
            {SLOTS.map((s) => (
              <ToggleGroupItem key={s} value={s} className={pill}>
                {s}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </Field>
      )}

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

/**
 * An editable field seeded from the typed text. Keying on the parsed value means
 * new text re-seeds it, while edits in between stay put.
 */
function LabeledInput({
  icon: Icon,
  label,
  value,
  className,
  ...props
}: { icon: typeof MapPin; label: string; value: string | null } & Omit<ComponentProps<typeof Input>, "value">) {
  return (
    <label className="flex items-center gap-2">
      <Icon className="size-5 shrink-0 text-muted-foreground" aria-hidden />
      <span className="sr-only">{label}</span>
      <Input key={value ?? ""} defaultValue={value ?? ""} className={cn("h-9 text-[15px]", className)} {...props} />
    </label>
  );
}
