"use client";

import { useState } from "react";
import type { DocumentsData } from "@/lib/parse/documents";
import { Field } from "./shared";
import type { CardProps } from "./types";
import { UploadSlot } from "./UploadSlot";

const LF = "#4a2d9c";

export function DocumentsCard({ data, interactive }: CardProps<DocumentsData>) {
  const [noScript, setNoScript] = useState(false);

  return (
    <fieldset disabled={!interactive} className="flex min-w-0 flex-col gap-4">
      <Field index={0}>
        <p className="text-[13px] text-muted-foreground">Here&apos;s the information we&apos;ll need to verify your insurance coverage.</p>
      </Field>

      {data.id && (
        <Field index={1}>
          <UploadSlot
            label="Front of Government ID"
            prompt="Tap here to upload a photo of the front of your ID"
            info="A driver's license, passport or state ID. Make sure your name and photo are readable."
          />
        </Field>
      )}

      {data.script && (
        <Field index={2} className="flex flex-col gap-2">
          {noScript ? (
            <div className="rounded-xl border border-border bg-secondary/60 p-4 text-[14px] leading-5 text-ink-2">
              No problem. One of our providers can facilitate a doctor&apos;s script for you during checkout.{" "}
              <button type="button" onClick={() => setNoScript(false)} className="font-medium underline underline-offset-2" style={{ color: LF }}>
                I have one after all
              </button>
            </div>
          ) : (
            <>
              <UploadSlot
                label="Doctor's Script"
                prompt="Tap here to upload a photo of your doctor's script"
                info="The order or prescription from your doctor listing the tests to run."
              />
              <button type="button" onClick={() => setNoScript(true)} className="text-center text-[13px] font-medium underline underline-offset-2" style={{ color: LF }}>
                If you don&apos;t have a doctor&apos;s script, click here. One of our providers can facilitate this
              </button>
            </>
          )}
        </Field>
      )}
    </fieldset>
  );
}
