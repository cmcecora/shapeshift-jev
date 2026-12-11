import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Lock,
  ShieldCheck,
  Stethoscope,
  Video,
} from "lucide-react";
import { cn } from "@/lib/utils";

export const metadata = { title: "Book a Telehealth Visit — Shapeshift" };

const LF = "#4a2d9c";

// The exam being booked. Hardcoded from the live labfinder.com
// meet-provider reference page (exam=2791752); swap for a lookup on the
// exam id in searchParams when the booking API exists.
const EXAM = {
  name: "Women's Function Health Test",
  summary:
    "Your body is complex—and understanding it starts with seeing the full picture. The Women's Function Health Panel goes beyond the basics to assess key areas that impact your day-to-day wellbeing and long-term health, including hormones, thyroid, heart, metabolism, immunity, and nutrient status. With results reviewed by trusted LabFinder physicians, you'll gain clear, personalized insights into how your body is functioning so you can take informed steps toward feeling your best, inside and out.",
  eligibility:
    "The Women's Function Health Panel is available for adults 18 and older. Getting a baseline now is one of the best ways to understand your overall health. Your results give you a clear picture of where you stand today and create a point of comparison for the future.",
  profiles: [
    {
      name: "Thyroid Function Profile",
      items: "TSH, T3 Free, Reverse T3, Serum, T4 Free (Direct), Thyroid Peroxidase, Thyroglobulin Antibody",
    },
    { name: "Heart Health Profile", items: "NMR Lipoprofile + Lipids" },
    { name: "Metabolic Health Profile", items: "CMP, HgbA1c, Uric Acid, LDH, GGT, Insulin" },
    {
      name: "Hormonal Health Profile",
      items: "Cortisol, Insulin-Like Growth Hormone, Testosterone, Free Testosterone, LH, FSH, Prolactin, Progesterone, DHEA-Sulfate, Sex Horm Binding Globulin, Estradiol",
    },
    {
      name: "Inflammation / Immunity Profile",
      items: "CRP, CBC/diff, Sed Rate, Toxin Exposure, Arsenic Blood, Lead Blood, Zinc Protoporphyrins, Mercury Blood, Cadmium Blood",
    },
    {
      name: "Autoimmunity Profile",
      items: "Immunoglobulin A, ANA by IFA Rfx Titer, Rheumatoid Factor, Deamidated Gliadin IgA/IgG, t-Transglutaminase IgA/IgG, Endomysial Antibodies",
    },
    {
      name: "Stress and Performance Profile",
      items: "Creatine Kinase Total, Cortisol, DHEA-Sulfate, Magnesium RBC, Iron Bind.Cap.(TIBC), UIBC, Iron, Iron Saturation, Ferritin, Vitamin B12, Folate, Vitamin D 25-Hydroxy, Copper, Zinc, Selenium",
    },
  ],
};

const STEPS = ["Information", "Health assessment", "Documentation", "Appointment", "Checkout"];
const ACTIVE_STEP = 3; // zero-based: Appointment

// The provider shown on the reference page. Swap for a provider list API.
const PROVIDER = {
  name: "Dr. Kamila Seilhan",
  role: "Board Certified Primary Care Provider",
  kind: "Telehealth Call",
  initials: "KS",
};

/** The seven-day strip centered on the URL's date, like the live page. */
function weekFrom(date: Date): { label: string; day: number; month: string; iso: string }[] {
  const days: ReturnType<typeof weekFrom> = [];
  const first = new Date(date);
  first.setDate(date.getDate() - 1); // the live page centers the booked day
  for (let i = 0; i < 7; i++) {
    const d = new Date(first);
    d.setDate(first.getDate() + i);
    days.push({
      label: d.toLocaleDateString("en-US", { weekday: "short" }),
      day: d.getDate(),
      month: d.toLocaleDateString("en-US", { month: "short" }),
      iso: d.toISOString().slice(0, 10),
    });
  }
  return days;
}

export default async function BookTelehealthPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const dateParam = typeof params.date === "string" ? params.date : undefined;
  const anchor = dateParam ? new Date(`${dateParam}T12:00:00`) : new Date();
  const days = weekFrom(isNaN(anchor.getTime()) ? new Date() : anchor);

  return (
    <main className="mx-auto w-full max-w-5xl px-4 py-8 sm:px-6">
      {/* Header */}
      <div className="mb-6 flex items-center justify-between gap-4">
        <div className="flex min-w-0 items-center gap-3">
          <Link
            href="/"
            className="flex size-9 shrink-0 items-center justify-center rounded-full border border-border text-ink-2 transition-colors hover:bg-secondary"
            aria-label="Back"
          >
            <ArrowLeft className="size-4" aria-hidden />
          </Link>
          <div className="min-w-0">
            <h1 className="truncate text-[20px] leading-7 font-semibold">{EXAM.name}</h1>
            <span className="text-[13px] text-muted-foreground">Book your telehealth visit</span>
          </div>
        </div>
        <span className="rounded-full px-3 py-1 text-[12px] font-semibold text-white" style={{ background: LF }}>
          lab
        </span>
      </div>

      {/* Wizard steps */}
      <ol className="mb-8 flex flex-wrap items-center gap-1 text-[12px] font-medium" aria-label="Booking steps">
        {STEPS.map((step, i) => (
          <li key={step} className="flex items-center gap-1">
            <span
              className={cn(
                "flex items-center gap-1.5 rounded-full px-2.5 py-1",
                i === ACTIVE_STEP
                  ? "bg-black text-white"
                  : i < ACTIVE_STEP
                    ? "bg-secondary text-foreground"
                    : "bg-secondary/60 text-muted-foreground",
              )}
            >
              {i < ACTIVE_STEP && <Check className="size-3" aria-hidden />}
              {step}
            </span>
            {i < STEPS.length - 1 && <span className="mx-1 h-px w-3 bg-border" aria-hidden />}
          </li>
        ))}
      </ol>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
        {/* Left rail: exam details */}
        <aside className="order-2 flex flex-col gap-4 lg:order-1">
          <section className="rounded-2xl border border-border bg-card p-5">
            <div className="mb-2 flex items-center justify-between gap-3">
              <h2 className="text-[16px] font-semibold">{EXAM.name}</h2>
              <button
                type="button"
                className="shrink-0 rounded-full border px-3 py-1 text-[12px] font-medium transition-colors hover:bg-secondary"
                style={{ borderColor: LF, color: LF }}
              >
                Change test
              </button>
            </div>
            <p className="text-[13px] leading-5 text-ink-2">{EXAM.summary}</p>
            <p className="mt-3 text-[13px] leading-5 text-ink-2">{EXAM.eligibility}</p>
          </section>

          <section className="rounded-2xl border border-border bg-card p-5">
            <h3 className="mb-3 text-[14px] font-semibold">
              What is included in the LabFinder Female Function Health Panel?
            </h3>
            <ul className="flex flex-col gap-2.5">
              {EXAM.profiles.map((p) => (
                <li key={p.name} className="text-[13px] leading-5">
                  <span className="font-medium text-foreground">{p.name}</span>
                  <span className="text-ink-2">: {p.items}</span>
                </li>
              ))}
            </ul>
          </section>
        </aside>

        {/* Right rail: provider + date */}
        <section className="order-1 flex flex-col gap-4 lg:order-2">
          <div>
            <h2 className="text-[20px] leading-7 font-semibold">Let&apos;s meet your Telehealth provider</h2>
            <p className="text-[14px] text-muted-foreground">Book your date below</p>
          </div>

          {/* Provider card */}
          <div className="flex items-center gap-4 rounded-2xl border border-border bg-card p-4">
            <span
              className="flex size-14 shrink-0 items-center justify-center rounded-full text-[18px] font-semibold text-white"
              style={{ background: `linear-gradient(135deg, ${LF}, #7b5ce0)` }}
              aria-hidden
            >
              {PROVIDER.initials}
            </span>
            <div className="flex min-w-0 flex-col gap-0.5">
              <span className="text-[16px] leading-6 font-semibold">{PROVIDER.name}</span>
              <span className="text-[13px] text-ink-2">{PROVIDER.role}</span>
              <span className="mt-1 flex w-fit items-center gap-1.5 rounded-full bg-secondary px-2.5 py-0.5 text-[12px] font-medium">
                <Video className="size-3.5" aria-hidden /> {PROVIDER.kind}
              </span>
            </div>
          </div>

          {/* Date strip */}
          <DateStrip days={days} anchorIso={anchor.toISOString().slice(0, 10)} />

          {/* Slot state */}
          <div className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-4">
            <div className="flex items-center justify-between text-[13px]">
              <span className="text-muted-foreground">Eastern Time</span>
              <span className="text-ink-2">15 min meeting</span>
            </div>
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-4" aria-label="Available time slots">
              {Array.from({ length: 8 }, (_, i) => (
                <span
                  key={i}
                  aria-hidden
                  className="h-10 rounded-lg border border-dashed border-border bg-secondary/40"
                />
              ))}
            </div>
            <p className="text-center text-[13px] text-ink-2">
              This day is fully booked
              <br />
              <span className="text-muted-foreground">New time slots open up regularly</span>
            </p>
          </div>

          <p className="flex items-center gap-1.5 text-[13px] text-ink-2">
            <Lock className="size-3.5" aria-hidden /> Private &amp; HIPAA-compliant telehealth calls
          </p>

          {/* Continue + consent */}
          <div className="flex flex-col gap-2">
            <button
              type="button"
              disabled
              className="flex h-12 w-full items-center justify-center gap-2 rounded-full bg-black text-[16px] font-medium text-white disabled:opacity-40"
            >
              Continue <ArrowRight className="size-4" aria-hidden />
            </button>
            <p className="text-center text-[12px] leading-4 text-muted-foreground">
              By continuing, I acknowledge that I have read and accept MinuteMed&apos;s{" "}
              <a href="#" className="underline underline-offset-2">
                Telehealth Informed Consent
              </a>
              .
            </p>
          </div>

          <p className="flex items-center justify-center gap-1.5 text-[12px] text-muted-foreground">
            <ShieldCheck className="size-3.5" aria-hidden />
            <Stethoscope className="size-3.5" aria-hidden /> Reviewed by trusted LabFinder physicians
          </p>
        </section>
      </div>
    </main>
  );
}

/** The 7-day picker: one tap selects the day; the reference day is preselected. */
function DateStrip({ days, anchorIso }: { days: { label: string; day: number; month: string; iso: string }[]; anchorIso: string }) {
  return (
    <div className="grid grid-cols-7 gap-1.5" role="radiogroup" aria-label="Pick a day">
      {days.map((d) => {
        const isAnchor = d.iso === anchorIso;
        return (
          <button
            key={d.iso}
            type="button"
            role="radio"
            aria-checked={isAnchor}
            className={cn(
              "flex flex-col items-center gap-0.5 rounded-xl border px-1 py-2.5 text-center transition-colors",
              isAnchor
                ? "border-foreground bg-foreground text-background"
                : "border-border bg-card text-foreground hover:bg-secondary",
            )}
          >
            <span className="text-[11px] font-medium uppercase opacity-80">{d.label}</span>
            <span className="text-[16px] leading-5 font-semibold">{d.day}</span>
            <span className="text-[11px] uppercase opacity-80">{d.month}</span>
          </button>
        );
      })}
    </div>
  );
}
