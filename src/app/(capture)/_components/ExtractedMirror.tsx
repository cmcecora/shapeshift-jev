import { CircleAlert } from "lucide-react";

import { FlowItem } from "@/components/intents/shared";
import type {
  ExtractionJobStatusPayload,
  FieldName,
} from "@/lib/id-capture/types";

/**
 * REVW-06 — the phone's read-only mirror of what was read from the documents.
 *
 * SECURITY GUARDRAIL: this component emits zero log output. Never add a logger.
 *
 * FRAMING, because it matters for how this is reviewed: the full seven-field
 * payload ALREADY arrives on the phone every 2.5 seconds today and is thrown on
 * the floor. This changes only whether it is painted. So the new risk is
 * shoulder-surfing and device retention — a physical-context risk — not a new
 * transport or authorization risk.
 *
 * READ-ONLY IS STRUCTURAL, NOT COSMETIC. This renders a <dl>. There is no
 * <input>, no <select>, no <button> anywhere in it. That is deliberate: a
 * `disabled` input still looks editable, which invites a tap, and it is
 * re-enabled in three devtools clicks. Nothing can be re-enabled that was never
 * rendered. The phone also issues no mutating request of any kind here.
 *
 * The member ID is masked to its last four. It is the highest-value identifier
 * in the set and the user has no need for the full string on a device that is
 * purely mirroring; the desktop keeps it in full.
 */

const FIELD_ORDER: ReadonlyArray<{ name: FieldName; label: string }> = [
  { name: "firstName", label: "First name" },
  { name: "lastName", label: "Last name" },
  { name: "sex", label: "Sex" },
  { name: "dob", label: "Date of birth" },
  { name: "address", label: "Street address" },
  { name: "city", label: "City" },
  { name: "state", label: "State" },
  { name: "zip", label: "ZIP" },
  { name: "insCompany", label: "Insurance company" },
  { name: "insMemberId", label: "Member ID" },
  { name: "insGroupNumber", label: "Group number" },
];

const SEX_LABEL: Readonly<Record<string, string>> = { M: "Male", F: "Female" };

/** Rendered when a field was not readable — never an empty row, which on a
 *  phone reads as a rendering bug rather than as information. */
const NOT_FOUND = "Not found";

function displayValue(name: FieldName, raw: string | null): string | null {
  const value = (raw ?? "").trim();
  if (!value) return null;
  if (name === "sex") return SEX_LABEL[value.toUpperCase()] ?? value;
  if (name === "insMemberId") {
    // Words, not bullet glyphs: "••••7291" renders inconsistently across mobile
    // fonts and reads as corruption rather than as deliberate masking.
    const last4 = value.slice(-4);
    return last4.length === 4 ? `Ends in ${last4}` : NOT_FOUND;
  }
  return value;
}

export function ExtractedMirror({ job }: { job: ExtractionJobStatusPayload }) {
  const fields = job.extractedFields;
  if (!fields) return null;

  const flagged = new Set<FieldName>(job.flaggedFields ?? []);

  // Rendered inside the upload surface's FlowScreen, so the heading and the
  // list fade up one after the other when the mirror arrives.
  return (
    <section className="w-full">
      <FlowItem>
        <h2 className="text-[17px] leading-6 font-[550]">
          Your details are ready
        </h2>
        <p className="mt-1 text-[14px] leading-5 text-pretty text-muted-foreground">
          Review and confirm these on your computer — this phone is just showing
          you what we read.
        </p>
      </FlowItem>
      <FlowItem>
        <dl className="mt-4 rounded-xl border border-border bg-card px-4 shadow-rest">
          {FIELD_ORDER.map(({ name, label }) => {
            const value = displayValue(name, fields[name]);
            return (
              <div
                key={name}
                className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] items-baseline gap-x-3 border-t border-border py-3 first:border-t-0"
              >
                <dt className="text-[13px] leading-5 text-muted-foreground">
                  {label}
                </dt>
                <dd className="text-[15px] leading-5 break-words">
                  {value ?? (
                    <span className="text-muted-foreground">{NOT_FOUND}</span>
                  )}
                </dd>
                {flagged.has(name) ? (
                  // Passive marker only. Every correction happens on the
                  // computer, and saying so reinforces where control lives.
                  // A second <dd> for the same term, across both columns.
                  <dd className="col-span-2 mt-2 flex items-center gap-1.5 text-[13px] leading-[18px] text-caution-text">
                    <CircleAlert aria-hidden="true" className="size-3.5 shrink-0" />
                    Check this on your computer
                  </dd>
                ) : null}
              </div>
            );
          })}
        </dl>
      </FlowItem>
    </section>
  );
}
