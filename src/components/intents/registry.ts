import {
  AlarmClock,
  BadgeCheck,
  CalendarClock,
  Dices,
  Globe,
  Target,
  Bell,
  Briefcase,
  CalendarDays,
  Calculator,
  ClipboardList,
  CircleAlert,
  CreditCard,
  Coffee,
  Contact,
  FileUp,
  Focus,
  Link2,
  Lock,
  ListChecks,
  Palette,
  Repeat,
  Receipt,
  MapPinned,
  Stethoscope,
  Siren,
  ShieldCheck,
  ScanLine,
  TestTube,
  UtensilsCrossed,
  Ruler,
  ShoppingCart,
  StickyNote,
  Sun,
  Timer,
  Users,
  Vote,
  Wallet,
} from "lucide-react";
import { type CardIntent, FLOW_INTENTS, type FlowIntent } from "@/lib/jev/types";
import { formatAmount } from "@/lib/parse/common";
import { UNIT_LABELS } from "@/lib/parse/convert";
import { formatClock } from "@/lib/parse/timer";
import { describeRandom } from "@/lib/parse/random";
import { formatIn } from "@/lib/parse/timezone";
import type { GatedSignals } from "@/lib/signals";
import { AppointmentCard } from "./AppointmentCard";
import { CalcCard } from "./CalcCard";
import { PaymentCard } from "./PaymentCard";
import { InsuranceCard } from "./InsuranceCard";
import { DocumentsCard } from "./DocumentsCard";
import { SymptomsCard } from "./SymptomsCard";
import { FindLabCard } from "./FindLabCard";
import { PriceCard } from "./PriceCard";
import { EligibilityCard } from "./eligibility/EligibilityCard";
import { QuestionnaireCard } from "./QuestionnaireCard";
import { CountdownCard } from "./CountdownCard";
import { GoalCard } from "./GoalCard";
import { RandomCard } from "./RandomCard";
import { TimezoneCard } from "./TimezoneCard";
import { ColorPicker } from "./ColorPicker";
import { ContactCard } from "./ContactCard";
import { ConvertCard } from "./ConvertCard";
import { EventCard } from "./EventCard";
import { ExpenseRow } from "./ExpenseRow";
import { HabitCard } from "./HabitCard";
import { CATEGORY_ICON, TRANSPORT_ICON } from "./icons";
import { LinkCard } from "./LinkCard";
import { NoteCard } from "./NoteCard";
import { PollCard } from "./PollCard";
import { ReminderPill } from "./ReminderPill";
import { formatWhen } from "./shared";
import { SplitCard } from "./SplitCard";
import { TimerRing } from "./TimerRing";
import { TodoList } from "./TodoList";
import { TravelCard } from "./TravelCard";
import type { BadgeSpec, Registry } from "./types";

const repeats = (s: GatedSignals): BadgeSpec[] => (s.recurring ? [{ id: "repeat", label: "Repeats", icon: Repeat }] : []);
const urgent = (s: GatedSignals): BadgeSpec[] => (s.urgent ? [{ id: "urgent", label: "Urgent", icon: CircleAlert, tone: "caution" }] : []);

const TONE_LABEL = {
  neutral: "Note",
  positive: "Upbeat note",
  excited: "Excited note",
  stressed: "Stressed note",
  reflective: "Reflective note",
} as const;

const TONE_EDGE = {
  neutral: null,
  positive: "var(--positive)",
  excited: "var(--brand)",
  stressed: "var(--caution)",
  reflective: "var(--line-strong)",
} as const;

/**
 * intent → everything needed to render it. Adding a UI type means one entry here,
 * one criterion in questions.ts, one parser and one component.
 */
export const registry: Registry = {
  event: {
    label: "Event",
    example: "dinner with priya friday 8pm",
    icon: CalendarDays,
    signals: ["eventMode", "recurring"],
    badges: repeats,
    summary: (d) => [d.title || "Event", d.date && Object.values(formatWhen(d.date, d.hasTime)).filter(Boolean).join(", ")].filter(Boolean).join(" · "),
    Component: EventCard,
  },
  reminder: {
    label: "Reminder",
    example: "remind me to call mom tomorrow",
    icon: Bell,
    signals: ["urgency", "recurring"],
    badges: (s) => [...urgent(s), ...repeats(s)],
    edge: (s) => (s.urgent ? "var(--caution)" : null),
    summary: (d) => [d.task || "Reminder", d.when && formatWhen(d.when, d.hasTime).day].filter(Boolean).join(" · "),
    Component: ReminderPill,
  },
  todo: {
    label: "Checklist",
    example: "buy milk, eggs, bread and coffee",
    icon: ListChecks,
    signals: ["isShoppingList", "urgency"],
    headerIcon: (s) => (s.isShoppingList ? ShoppingCart : ListChecks),
    headerLabel: (s) => (s.isShoppingList ? "Shopping" : "Checklist"),
    badges: urgent,
    summary: (d) => `${d.items.length} item${d.items.length === 1 ? "" : "s"} · ${d.items.slice(0, 3).join(", ")}`,
    Component: TodoList,
  },
  timer: {
    label: "Timer",
    example: "25 min focus",
    icon: Timer,
    signals: ["timerKind"],
    headerIcon: (s) => (s.timerKind === "focus" ? Focus : s.timerKind === "break" ? Coffee : s.timerKind === "stopwatch" ? AlarmClock : Timer),
    headerLabel: (s) => (s.timerKind === "focus" ? "Focus" : s.timerKind === "break" ? "Break" : s.timerKind === "stopwatch" ? "Stopwatch" : "Timer"),
    summary: (d) => [d.label || "Timer", d.seconds && formatClock(d.seconds)].filter(Boolean).join(" · "),
    Component: TimerRing,
  },
  habit: {
    label: "Habit",
    example: "meditate every morning",
    icon: Sun,
    signals: [],
    summary: (d) => [d.title || "Habit", d.label].filter(Boolean).join(" · "),
    Component: HabitCard,
  },
  color: {
    label: "Color",
    example: "#ff6b35",
    icon: Palette,
    signals: ["colorMood"],
    summary: (d) => [d.name ? d.name[0].toUpperCase() + d.name.slice(1) : "Color", d.hex?.toUpperCase()].filter(Boolean).join(" · "),
    Component: ColorPicker,
  },
  split: {
    label: "Split",
    example: "split 2400 between 3",
    icon: Users,
    signals: [],
    summary: (d) =>
      d.total && d.people ? `${formatAmount(d.total, d.currency)} ÷ ${d.people} = ${formatAmount(d.total / d.people, d.currency)} each` : "Split",
    Component: SplitCard,
  },
  expense: {
    label: "Expense",
    example: "spent 450 on uber",
    icon: Wallet,
    signals: ["expenseCategory"],
    headerIcon: (s) => (s.expenseCategory ? CATEGORY_ICON[s.expenseCategory] : Wallet),
    summary: (d) => [d.amount !== null && formatAmount(d.amount, d.currency), d.item].filter(Boolean).join(" · ") || "Expense",
    Component: ExpenseRow,
  },
  convert: {
    label: "Convert",
    example: "5 miles in km",
    icon: Ruler,
    signals: [],
    summary: (d) =>
      d.value !== null && d.from && d.to && d.result !== null
        ? `${d.value} ${UNIT_LABELS[d.from] ?? d.from} = ${Number(d.result.toFixed(2))} ${UNIT_LABELS[d.to] ?? d.to}`
        : "Conversion",
    Component: ConvertCard,
  },
  calc: {
    label: "Calculate",
    example: "18% of 3450",
    icon: Calculator,
    signals: [],
    summary: (d) => (d.result !== null ? `${d.expression} = ${d.result.toLocaleString("en-US")}` : d.expression),
    Component: CalcCard,
  },
  travel: {
    label: "Trip",
    example: "flight to goa next weekend",
    icon: TRANSPORT_ICON.flight,
    signals: ["transport", "tripType"],
    headerIcon: (s) => TRANSPORT_ICON[s.transport ?? "unspecified"],
    badges: (s) =>
      s.tripType === "work"
        ? [{ id: "work", label: "Work", icon: Briefcase }]
        : s.tripType === "leisure"
          ? [{ id: "leisure", label: "Leisure", icon: Sun }]
          : [],
    summary: (d) => (d.destination ? `Trip to ${d.destination}` : "Trip"),
    Component: TravelCard,
  },
  poll: {
    label: "Poll",
    example: "pizza or burgers for friday?",
    icon: Vote,
    signals: ["hasExplicitOptions"],
    summary: (d) => d.title || d.options.join(" / ") || "Poll",
    Component: PollCard,
  },
  contact: {
    label: "Contact",
    example: "rahul 98200 12345 rahul@mail.com",
    icon: Contact,
    signals: [],
    summary: (d) => [d.name || "Contact", d.phone ?? d.email].filter(Boolean).join(" · "),
    Component: ContactCard,
  },
  link: {
    label: "Bookmark",
    example: "https://vercel.com/blog check later",
    icon: Link2,
    signals: [],
    summary: (d) => [d.domain ?? "Link", d.note].filter(Boolean).join(" · "),
    Component: LinkCard,
  },
  countdown: {
    label: "Countdown",
    example: "days until christmas",
    icon: CalendarClock,
    signals: [],
    summary: (d) =>
      d.days === null ? d.title || "Countdown" : d.days === 0 ? `${d.title || "It"} is today` : `${Math.abs(d.days)} days ${d.days < 0 ? "since" : "until"} ${d.title || "then"}`,
    Component: CountdownCard,
  },
  timezone: {
    label: "Time zone",
    example: "3pm pst in ist",
    icon: Globe,
    signals: [],
    summary: (d) =>
      d.to && d.instant ? `${formatIn(d.from.tz, d.instant)} ${d.from.label} → ${formatIn(d.to.tz, d.instant)} ${d.to.label}` : "Time zones",
    Component: TimezoneCard,
  },
  random: {
    label: "Random",
    example: "roll 2d6",
    icon: Dices,
    signals: [],
    summary: (d) => describeRandom(d),
    Component: RandomCard,
  },
  goal: {
    label: "Goal",
    example: "read 12 books this year, 4 done",
    icon: Target,
    signals: [],
    summary: (d) => (d.target ? `${d.title || "Goal"} · ${d.current}/${d.target}${d.unit ? ` ${d.unit}` : ""}` : d.title || "Goal"),
    Component: GoalCard,
  },
  appointment: {
    label: "Lab test",
    example: "book a cbc at labcorp friday 9am near 10013",
    icon: TestTube,
    signals: [],
    headerIcon: (_s, d) => (d.imaging ? ScanLine : TestTube),
    headerLabel: (_s, d) => (d.imaging ? "Imaging" : "Lab test"),
    badges: (_s, d) => (d.fasting ? [{ id: "fasting", label: "Fasting", icon: UtensilsCrossed, tone: "caution" }] : []),
    summary: (d) =>
      [d.test || "Lab test", d.date && Object.values(formatWhen(d.date, d.hasTime)).filter(Boolean).join(", "), d.company ?? d.zip ?? d.place]
        .filter(Boolean)
        .join(" · "),
    Component: AppointmentCard,
  },
  payment: {
    label: "Payment",
    example: "self pay $95",
    icon: CreditCard,
    signals: [],
    headerLabel: (_s, d) => (d.mode === "insurance" ? "Checkout · Insurance" : "Checkout · Self pay"),
    badges: () => [{ id: "demo", label: "Demo, no charge", icon: Lock, tone: "brand" }],
    summary: (d) => [d.mode === "insurance" ? "Pay with insurance" : "Self pay", d.amount !== null && `$${d.amount}`, d.test].filter(Boolean).join(" · "),
    Component: PaymentCard,
  },
  insurance: {
    label: "Insurance",
    example: "aetna member id W123456789",
    icon: ShieldCheck,
    signals: [],
    headerLabel: () => "Insurance info",
    summary: (d) => [d.carrier || "Insurance", d.memberId && `ID ${d.memberId}`].filter(Boolean).join(" · "),
    Component: InsuranceCard,
  },
  documents: {
    label: "Documents",
    example: "upload my id and doctor's order",
    icon: FileUp,
    signals: [],
    headerLabel: (_s, d) => (d.id && d.script ? "Upload documents" : d.id ? "Upload your ID" : "Upload doctor's script"),
    summary: (d) => [d.id && "ID", d.script && "Doctor's script"].filter(Boolean).join(" + "),
    Component: DocumentsCard,
  },
  symptoms: {
    label: "Test search",
    example: "always tired and cold",
    icon: Stethoscope,
    signals: [],
    headerIcon: (_s, d) => (d.emergency ? Siren : Stethoscope),
    headerLabel: (_s, d) => (d.emergency ? "Get help now" : "Tests for how you feel"),
    badges: (_s, d) => (d.emergency ? [{ id: "urgent", label: "Urgent", icon: CircleAlert, tone: "caution" }] : []),
    edge: (_s, d) => (d.emergency ? "var(--caution)" : null),
    summary: (d) => (d.emergency ? "Urgent: get care now" : [d.topics.map((t) => t.label).join(", ") || "Symptoms", d.tests.slice(0, 3).map((t) => t.name).join(", ")].filter(Boolean).join(" · ")),
    Component: SymptomsCard,
  },
  findlab: {
    label: "Lab finder",
    example: "labcorp near 10016",
    icon: MapPinned,
    signals: [],
    headerLabel: (_s, d) => (d.imaging ? "Imaging centers near you" : "Labs near you"),
    summary: (d) => [d.company ?? d.test ?? "Labs", (d.zip ?? d.place) && `near ${d.zip ?? d.place}`, d.day && `open ${d.day}`].filter(Boolean).join(" · "),
    Component: FindLabCard,
  },
  price: {
    label: "Price check",
    example: "how much is a cbc without insurance",
    icon: Receipt,
    signals: [],
    headerLabel: () => "Test price",
    summary: (d) => d.tests.map((t) => t.name).join(", ") || "Test price",
    Component: PriceCard,
  },
  eligibility: {
    label: "Eligibility",
    example: "insurance eligibility",
    icon: BadgeCheck,
    signals: [],
    headerLabel: () => "Insurance eligibility",
    badges: () => [{ id: "demo", label: "Demo, simulated", icon: Lock, tone: "brand" }],
    summary: (d) => (d.carrier ? `Eligibility check · ${d.carrier.name}` : "Eligibility check"),
    Component: EligibilityCard,
  },
  questionnaire: {
    label: "Health questions",
    example: "health questions for a hemoglobin a1c near 10016",
    icon: ClipboardList,
    signals: [],
    headerLabel: () => "Before your visit",
    summary: (d) => ["Health questions", d.test].filter(Boolean).join(" · "),
    Component: QuestionnaireCard,
  },
  note: {
    label: "Note",
    example: "the city felt so quiet this morning",
    icon: StickyNote,
    signals: ["tone", "isQuestion"],
    // The edge color is always paired with a tone word in the header, never color alone.
    headerLabel: (s) => (s.tone ? TONE_LABEL[s.tone] : "Note"),
    edge: (s) => (s.tone ? TONE_EDGE[s.tone] : null),
    summary: (d) => d.title,
    Component: NoteCard,
  },
};

/** Cards you can pick from the palette. Flow steps are reached from another card instead. */
export const CARD_INTENTS = (Object.keys(registry) as CardIntent[]).filter((k) => !FLOW_INTENTS.includes(k as FlowIntent));
