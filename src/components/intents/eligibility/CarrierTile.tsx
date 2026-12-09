"use client";

import { Landmark } from "lucide-react";
import Image from "next/image";
import { useState } from "react";
import { SHOW_LOGOS, type Carrier } from "@/lib/carriers";
import { cn } from "@/lib/utils";

/**
 * One insurer in the carrier grid. Render inside a `role="radiogroup"` parent.
 * Shows the local official logo where NEXT_PUBLIC_CARRIER_LOGOS=1 and the file loads;
 * otherwise a colored monogram, or a generic icon for government programs (never an official mark).
 */
export function CarrierTile({
  carrier,
  selected,
  onSelect,
  disabled,
}: {
  carrier: Carrier;
  selected: boolean;
  onSelect: () => void;
  disabled?: boolean;
}) {
  const [broken, setBroken] = useState(false);
  const logo = SHOW_LOGOS && carrier.logo && !broken ? carrier.logo : null;

  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      disabled={disabled}
      onClick={onSelect}
      className={cn(
        "flex min-w-0 flex-col items-center justify-center gap-1.5 rounded-xl border-[1.5px] px-1.5 py-2.5 transition-[border-color,background-color,scale] duration-150 ease-out focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring active:scale-[0.97] motion-reduce:active:scale-100 disabled:cursor-default",
        selected ? "border-[#4a2d9c] bg-[#f3f0fb]" : "border-border bg-background hover:bg-secondary/60",
      )}
    >
      {logo ? (
        <span className="relative block h-7 w-full">
          <Image src={logo} alt="" fill sizes="96px" className="object-contain" onError={() => setBroken(true)} />
        </span>
      ) : carrier.kind === "commercial" ? (
        <span
          className="flex size-7 items-center justify-center rounded-full text-[13px] leading-none font-semibold text-white"
          style={{ backgroundColor: carrier.color }}
          aria-hidden
        >
          {carrier.name.charAt(0)}
        </span>
      ) : (
        <span className="flex size-7 items-center justify-center rounded-full bg-secondary text-muted-foreground" aria-hidden>
          <Landmark className="size-4" />
        </span>
      )}
      <span className="line-clamp-2 w-full text-center text-[11px] leading-[14px] font-medium text-ink-2">{carrier.name}</span>
    </button>
  );
}
