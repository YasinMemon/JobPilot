"use client";

import { useRef, useState, type ReactNode } from "react";

async function prepare(file: File) {
  const bitmap = await createImageBitmap(file);
  const canvas = document.createElement("canvas");
  try {
    const scale = Math.min(1, 1440 / bitmap.width, 3600 / bitmap.height);
    if (scale < 0.5) throw new Error("Split long screenshots into smaller sections.");
    canvas.width = bitmap.width * scale;
    canvas.height = bitmap.height * scale;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Could not open screenshot.");
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, "image/jpeg", 0.92));
    if (!blob) throw new Error("Try a PNG or JPEG screenshot.");
    return blob;
  } finally {
    bitmap.close();
    canvas.width = canvas.height = 0;
  }
}

export default function ScreenshotImport({ children, apply, replacing, disabled }: {
  children: ReactNode;
  apply: (text: string) => void;
  replacing: boolean;
  disabled: boolean;
}) {
  const picker = useRef<HTMLInputElement>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [review, setReview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const button = "rounded-lg border border-zinc-600 px-3 py-3 disabled:opacity-50";

  function select(next: File[]) {
    if (next.length > 4 || next.some(f => !/^image\/(png|jpeg|webp)$/.test(f.type) || f.size > 12000000)) {
      setError("Choose up to four PNG, JPEG or WebP screenshots, max 12 MB each.");
      return;
    }
    setFiles(next);
    setError("");
    setReview(null);
  }

  async function extract() {
    setBusy(true);
    setError("");
    try {
      const body = new FormData();
      let size = 0;
      for (const file of files) {
        const image = await prepare(file);
        size += image.size;
        if (size > 2800000) throw new Error("Crop the screenshots or select fewer.");
        body.append("images", image, "screenshot.jpg");
      }
      const response = await fetch("/api/job-screenshot", { method: "POST", body });
      const result = await response.json().catch(() => null);
      if (!response.ok || !result?.text) throw new Error(result?.error || "Import failed. Retry or sign in again.");
      setReview(result.text);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Import failed. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-w-0 flex-col gap-3" onPaste={e => {
      const pasted = Array.from(e.clipboardData.files).filter(f => f.type.startsWith("image/"));
      if (!pasted.length) return;
      e.preventDefault();
      if (!busy && !disabled && review === null) select([...files, ...pasted]);
    }}>
      <fieldset disabled={busy || disabled} className="min-w-0 space-y-2 text-sm text-zinc-200">
        {review === null ? <>
          <input hidden ref={picker} type="file" multiple accept="image/jpeg,image/png,image/webp"
            onChange={e => {
              select([...files, ...Array.from(e.target.files ?? [])]);
              e.target.value = "";
            }} />
          <button className={button} type="button" onClick={() => picker.current?.click()}>Add screenshots</button>
          <p>Choose up to 4 screenshots in reading order, or paste images below. Expand the full post first.</p>
          {files.map((file, i) => (
            <div key={i} className="flex items-center gap-2">
              <span className="flex-1 truncate">{i + 1}. {file.name}</span>
              {i > 0 && <button type="button" className={button} aria-label={"Move screenshot " + (i + 1) + " up"}
                onClick={() => select([...files.slice(0,i-1), file, files[i-1], ...files.slice(i+1)])}>↑</button>}
              <button type="button" className={button} onClick={() => select(files.filter((_, j) => j !== i))}>Remove</button>
            </div>
          ))}
          {files.length > 0 && <>
            <p>Extract sends these images to Groq. Crop out private details first.</p>
            <button type="button" className={button} onClick={extract} aria-live="polite">{busy ? "Reading…" : "Extract job details"}</button>
          </>}
        </> : <>
          <p>Check for missing lines and verify contact details. Applying this text resets the recipient to the first email found or clears it.</p>
          <textarea aria-label="Review extracted job details" className="w-full rounded-lg bg-zinc-900 p-3 text-base"
            rows={9} value={review} onChange={e => setReview(e.target.value)} />
          <button type="button" className={button} disabled={!review.trim()} onClick={() => {
            apply(review.trim());
            select([]);
          }}>{replacing ? "Replace job description" : "Use job description"}</button>
          <button type="button" className={button} onClick={() => select([])}>Discard</button>
        </>}
        {error && <p role="alert" className="text-red-300">{error}</p>}
      </fieldset>
      {children}
    </div>
  );
}
