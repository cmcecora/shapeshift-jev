"use client";

import { FileText, Info, Upload } from "lucide-react";
import { useEffect, useId, useRef, useState, type DragEvent } from "react";
import { cn } from "@/lib/utils";

const LF = "#4a2d9c";
const ACCEPT = "image/jpeg,image/png,image/bmp,image/webp,image/heic,image/heif,.heic,.heif,application/pdf";
const MAX_MB = 10;
// Browsers can't draw HEIC or PDF in an <img>, so those show a file tile instead.
const PREVIEWABLE = /^image\/(jpeg|png|bmp|webp|gif)$/;

/**
 * LabFinder-style upload box: a tap/drop target that turns into a preview with Remove.
 * The file never leaves the browser; the preview is an object URL freed on remove.
 */
export function UploadSlot({ label, prompt, info, onChange, onFile }: { label: string; prompt: string; info?: string; onChange?: (has: boolean) => void; onFile?: (file: File) => void }) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [over, setOver] = useState(false);

  useEffect(() => () => void (url && URL.revokeObjectURL(url)), [url]);

  const pick = (f: File | undefined) => {
    if (!f) return;
    const okType = ACCEPT.split(",").some((a) => (a.startsWith(".") ? f.name.toLowerCase().endsWith(a) : f.type === a));
    if (!okType) return setError("Use a JPEG, PNG, BMP, WebP, HEIC or PDF file.");
    if (f.size > MAX_MB * 1024 * 1024) return setError(`That file is over ${MAX_MB} MB.`);
    setError(null);
    setFile(f);
    setUrl(PREVIEWABLE.test(f.type) ? URL.createObjectURL(f) : null);
    onChange?.(true);
    onFile?.(f);
  };

  const remove = () => {
    setFile(null);
    setUrl(null);
    onChange?.(false);
    if (input.current) input.current.value = "";
  };

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setOver(false);
    pick(e.dataTransfer.files[0]);
  };

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between">
        <label htmlFor={id} className="text-[14px] font-semibold" style={{ color: LF }}>
          {label}*
        </label>
        {info && (
          <span title={info} aria-label={info} className="text-muted-foreground">
            <Info className="size-4" aria-hidden />
          </span>
        )}
      </div>
      <input ref={input} id={id} type="file" accept={ACCEPT} className="sr-only" onChange={(e) => pick(e.target.files?.[0])} />
      {file ? (
        <div className="relative h-36 overflow-hidden rounded-xl border-2 border-border bg-secondary">
          {url ? (
            // eslint-disable-next-line @next/next/no-img-element -- a local object URL, not a remote image
            <img src={url} alt={`${label} preview`} className="size-full object-contain" />
          ) : (
            <div className="grid size-full place-items-center text-muted-foreground">
              <FileText className="size-10" aria-hidden />
            </div>
          )}
          <div className="absolute inset-x-0 bottom-0 flex items-center justify-between gap-3 bg-[#3d3747] px-3 py-2 text-[13px] text-white">
            <span className="truncate">{file.name}</span>
            <button type="button" onClick={remove} className="shrink-0 underline underline-offset-2">
              Remove
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => input.current?.click()}
          onDragOver={(e) => {
            e.preventDefault();
            setOver(true);
          }}
          onDragLeave={() => setOver(false)}
          onDrop={onDrop}
          className={cn(
            "flex flex-col items-center gap-2 rounded-xl border-2 bg-secondary px-4 py-5 text-center transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
            over ? "border-dashed" : "border-solid",
          )}
          style={{ borderColor: LF }}
        >
          <span className="relative">
            <FileText className="size-9 text-ink-2" strokeWidth={1.5} aria-hidden />
            <Upload className="absolute -end-2 -bottom-1 size-4 rounded-full bg-card p-0.5 text-ink-2 ring-1 ring-ink-2" aria-hidden />
          </span>
          <span className="text-[14px] leading-5 text-foreground">
            {prompt}
            <br />
            <span className="text-[12px] text-muted-foreground">(JPEG, PNG, BMP, WebP, HEIC (iPhone), PDF)</span>
          </span>
        </button>
      )}
      {error && (
        <p role="alert" className="text-[12px] text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
