"use client"

import { useRef, useState } from "react"
import { useRouter } from "next/navigation"
import { Loader2, Upload } from "lucide-react"

const SAMPLES = [
  { file: "cat.jpg", type: "image/jpeg", label: "Cat photo" },
  { file: "coffee.jpg", type: "image/jpeg", label: "Coffee photo" },
  { file: "tagged-cat.png", type: "image/png", label: "PNG carrying a Stable Diffusion tag" },
]

const ACCEPT = "image/jpeg,image/png,image/webp,video/mp4,video/quicktime,video/x-msvideo,video/webm"

/** Drop zone that sends one file to /api/analyze and opens the report. */
export function HeroUploader() {
  const router = useRouter()
  const input = useRef<HTMLInputElement>(null)
  const [drag, setDrag] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const analyse = async (file: File | undefined) => {
    if (!file || busy) return
    setError(null)
    setBusy(file.name)
    try {
      const fd = new FormData()
      fd.append("file", file)
      const res = await fetch("/api/analyze", { method: "POST", body: fd })
      const body = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(body.error ?? `Upload failed (${res.status})`)
      router.push(`/analysis/${body.id}`)
    } catch (e) {
      setError((e as Error).message)
      setBusy(null)
    }
  }

  return (
    <div>
      <div
        role="button"
        tabIndex={0}
        aria-label="Upload an image or video to analyse"
        onClick={() => !busy && input.current?.click()}
        onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && !busy && input.current?.click()}
        onDragOver={(e) => {
          e.preventDefault()
          setDrag(true)
        }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => {
          e.preventDefault()
          setDrag(false)
          analyse(e.dataTransfer.files?.[0])
        }}
        className={`group flex cursor-pointer items-center gap-5 rounded-md border-2 border-dashed px-6 py-7 transition-colors ${
          drag ? "border-ink bg-sheet" : "border-rule-strong bg-sheet/70 hover:border-ink hover:bg-sheet"
        } ${busy ? "cursor-wait" : ""}`}
      >
        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-md bg-ink text-white">
          {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : <Upload className="h-5 w-5" />}
        </span>
        <span className="min-w-0">
          {busy ? (
            <>
              <span className="block truncate font-semibold text-ink">Analysing {busy}</span>
              <span className="block text-sm text-graphite">
                Running both networks and the signal tests. Images take a few seconds, videos longer.
              </span>
            </>
          ) : (
            <>
              <span className="block font-semibold text-ink">Drop an image or video here, or choose a file</span>
              <span className="block text-sm text-graphite">
                JPG, PNG or WebP up to 20 MB. MP4, MOV, AVI or WebM up to 100 MB.
              </span>
            </>
          )}
        </span>
        <input
          ref={input}
          type="file"
          accept={ACCEPT}
          className="hidden"
          onChange={(e) => {
            analyse(e.target.files?.[0])
            e.target.value = ""
          }}
        />
      </div>
      <p className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-graphite">
        <span>No file at hand? Try a sample:</span>
        {SAMPLES.map((smp) => (
          <button
            key={smp.file}
            type="button"
            disabled={!!busy}
            onClick={async () => {
              const blob = await fetch(`/samples/${smp.file}`).then((r) => r.blob())
              analyse(new File([blob], smp.file, { type: smp.type }))
            }}
            className="rounded border border-rule bg-sheet px-2.5 py-1 text-ink hover:border-ink disabled:opacity-50"
          >
            {smp.label}
          </button>
        ))}
      </p>
      {error && (
        <p role="alert" className="mt-3 text-sm text-synthetic">
          {error}
        </p>
      )}
    </div>
  )
}
