"use client";

import { ArrowRight, ExternalLink, LocateFixed, MapPin } from "lucide-react";
import { useContext, useState } from "react";
import { Input } from "@/components/ui/input";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { labfinderUrl, LABFINDER_SLUGS, mapQuery, type FindLabData } from "@/lib/parse/findlab";
import { booking, questionnairePhrase } from "@/lib/booking/store";
import { useVersion } from "@/lib/version";
import { DraftContext, Field, useSeeded } from "./shared";
import type { CardProps } from "./types";

const LF = "#4a2d9c";
const ANY = "any";
const COMPANY_CHIPS = [ANY, ...Object.keys(LABFINDER_SLUGS)];

const pill =
  "h-8 rounded-full! border border-border px-3 text-[13px] font-medium text-muted-foreground data-[state=on]:border-foreground data-[state=on]:bg-foreground data-[state=on]:text-background";

/**
 * Finds real lab locations without inventing any: a Google map for the search, plus
 * LabFinder's own company page for that ZIP, where the times and booking live.
 */
export function FindLabCard({ data: parsed, interactive, text }: CardProps<FindLabData>) {
  const draft = useContext(DraftContext);
  const version = useVersion();
  // New flow: a test handed off from search (lookup names aren't always in the parser's list).
  const handed = version !== "original" ? booking.get(text) : null;
  const data = handed?.test && !parsed.test ? { ...parsed, test: handed.test } : parsed;
  const [where, setWhere] = useSeeded(data.zip ?? data.place ?? "");
  const [company, setCompany] = useSeeded(data.company ?? ANY);
  const [coords, setCoords] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);
  const [geoError, setGeoError] = useState<string | null>(null);

  const chosen = { ...data, company: company === ANY ? null : company };
  const place = coords ?? where.trim();
  const query = mapQuery(chosen, place);
  const zip = /^\d{5}$/.test(where.trim()) ? where.trim() : null;

  const locate = () => {
    if (!navigator.geolocation) return setGeoError("This browser can't share its location.");
    setLocating(true);
    setGeoError(null);
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setCoords(`${p.coords.latitude.toFixed(4)},${p.coords.longitude.toFixed(4)}`);
        setLocating(false);
      },
      () => {
        setGeoError("Couldn't get your location. Type a ZIP code instead.");
        setLocating(false);
      },
      { timeout: 8000 },
    );
  };

  const bookPhrase = [`book ${chosen.test ? `a ${chosen.test.toLowerCase()}` : "a lab test"}`, chosen.company && `at ${chosen.company.toLowerCase()}`, zip ? `near ${zip}` : where.trim() && `near ${where.trim()}`]
    .filter(Boolean)
    .join(" ");

  return (
    <fieldset disabled={!interactive} className="flex min-w-0 flex-col gap-3">
      <Field index={0} className="flex items-center gap-2">
        <MapPin className="size-5 shrink-0 text-muted-foreground" aria-hidden />
        <Input
          aria-label="ZIP code or neighborhood"
          value={coords ? "Current location" : where}
          onChange={(e) => {
            setCoords(null);
            setWhere(e.target.value);
          }}
          placeholder="ZIP code or neighborhood"
          autoComplete="off"
          className="h-9 text-[15px]"
        />
        <button
          type="button"
          onClick={locate}
          disabled={locating}
          className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-md border border-border px-3 text-[13px] font-medium text-ink-2 hover:bg-secondary disabled:opacity-60"
        >
          <LocateFixed className="size-4" aria-hidden /> {locating ? "Locating…" : "Near me"}
        </button>
      </Field>
      {geoError && <p className="text-[12px] text-destructive">{geoError}</p>}

      <Field index={1} className="flex flex-col gap-2">
        <ToggleGroup type="single" value={company} onValueChange={(v) => v && setCompany(v)} className="flex-wrap gap-1.5" aria-label="Lab company">
          {COMPANY_CHIPS.map((c) => (
            <ToggleGroupItem key={c} value={c} className={pill}>
              {c === ANY ? "Any lab" : c}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        {(chosen.test || data.openNow || data.day) && (
          <p className="text-[13px] text-muted-foreground">
            {[chosen.test && `For a ${chosen.test}`, data.openNow && "Open now", data.day && `Open ${data.day}`].filter(Boolean).join(" · ")}
          </p>
        )}
      </Field>

      <Field index={2}>
        {place && interactive ? (
          <iframe
            key={query}
            title={`Map: ${query}`}
            src={`https://www.google.com/maps?q=${encodeURIComponent(query)}&output=embed`}
            loading="lazy"
            referrerPolicy="no-referrer"
            className="h-52 w-full rounded-xl border border-border"
          />
        ) : (
          <div className="grid h-28 place-items-center rounded-xl border border-dashed border-line-strong text-[13px] text-muted-foreground">
            {place ? "The map appears once you keep this card" : "Add a ZIP code or tap Near me to see labs on a map"}
          </div>
        )}
      </Field>

      <Field index={3} className="flex flex-wrap gap-2">
        <a
          href={labfinderUrl(chosen.company, zip)}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex h-10 items-center gap-1.5 rounded-full px-4 text-[14px] font-medium text-white"
          style={{ background: LF }}
        >
          See times on LabFinder <ExternalLink className="size-3.5" aria-hidden />
        </a>
        <button
          type="button"
          disabled={!draft}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            if (version === "original") return draft?.replace(bookPhrase);
            // New flow: Book here goes to the health questions, then checkout.
            const ctx = { test: chosen.test, company: chosen.company, where: coords ? "your location" : where.trim() || null, searched: handed?.searched };
            const phrase = questionnairePhrase(ctx);
            booking.set(phrase, ctx);
            draft?.go("questionnaire", phrase);
          }}
          className="inline-flex h-10 items-center gap-1.5 rounded-full border px-4 text-[14px] font-medium"
          style={{ borderColor: LF, color: LF }}
        >
          Book here <ArrowRight className="size-3.5" aria-hidden />
        </button>
      </Field>
      <p className="text-[11px] text-muted-foreground">Map by Google. Your search goes to Google to draw it; nothing else leaves this page.</p>
    </fieldset>
  );
}
