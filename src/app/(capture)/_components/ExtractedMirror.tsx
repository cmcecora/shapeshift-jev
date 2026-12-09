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
  { name: "firstName", label: "First Name" },
  { name: "lastName", label: "Last Name" },
  { name: "sex", label: "Sex" },
  { name: "dob", label: "Date of Birth" },
  { name: "address", label: "Address" },
  { name: "insCompany", label: "Insurance Company" },
  { name: "insMemberId", label: "Member ID" },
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

  return (
    <section className="mt-6 w-full text-left">
      <h2 className="mb-1 text-base font-semibold text-capture-ink">
        Your details are ready
      </h2>
      <p className="mb-4 text-sm text-capture-ink-muted">
        Review and confirm these on your computer — this phone is just showing
        you what we read.
      </p>
      <dl className="rounded-[10px] bg-capture-card p-4">
        {FIELD_ORDER.map(({ name, label }) => {
          const value = displayValue(name, fields[name]);
          return (
            <div
              key={name}
              className="border-b border-white/5 py-2 last:border-0"
            >
              <dt className="text-sm text-capture-ink-muted">{label}</dt>
              <dd className="break-words text-base text-capture-ink">
                {value ?? <span className="italic">{NOT_FOUND}</span>}
              </dd>
              {flagged.has(name) ? (
                // Passive marker only. Every correction happens on the computer,
                // and saying so reinforces where control lives.
                <p className="mt-1 text-sm text-capture-warning">
                  Check this on your computer
                </p>
              ) : null}
            </div>
          );
        })}
      </dl>
    </section>
  );
}
