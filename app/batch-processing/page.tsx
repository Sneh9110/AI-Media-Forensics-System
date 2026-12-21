"use client"

import { useRef, useState } from "react"
import Link from "next/link"
import { CheckCircle2, Loader2, Upload, X, XCircle } from "lucide-react"
import { PageShell } from "@/components/page-shell"

type Item = {
  file: File
  status: "queued" | "running" | "done" | "failed"
  id?: string
  prediction?: "real" | "synthetic" | "uncertain"
  p?: number | null
  error?: string
}

const ACCEPT = "image/jpeg,image/png,image/webp,video/mp4,video/quicktime,video/x-msvideo,video/webm"
const VERDICT = {
  synthetic: { label: "AI-generated", cls: "text-synthetic" },
  real: { label: "Authentic", cls: "text-authentic" },
  uncertain: { label: "Inconclusive", cls: "text-uncertain" },
}

/** Files are sent one at a time to the same /api/analyze endpoint as single uploads. */
export default function BatchPage() {
  const [items, setItems] = useState<Item[]>([])
  const [running, setRunning] = useState(false)
  const [drag, setDrag] = useState(false)
  const input = useRef<HTMLInputElement>(null)

  const add = (files: FileList | null) => {
    if (!files) return
    setItems((prev) => [...prev, ...Array.from(files).map((file) => ({ file, status: "queued" as const }))])
  }
  const update = (i: number, patch: Partial<Item>) =>
    setItems((prev) => prev.map((it, j) => (j === i ? { ...it, ...patch } : it)))

  const run = async () => {
    setRunning(true)
    for (let i = 0; i < items.length; i++) {
      if (items[i].status === "done") continue
      update(i, { status: "running", error: undefined })
      try {
        const fd = new FormData()
        fd.append("file", items[i].file)
        const res = await fetch("/api/analyze", { method: "POST", body: fd })
        const body = await res.json().catch(() => ({}))
        if (!res.ok) throw new Error(body.error ?? `Failed (${res.status})`)
        const a = body.result?.authenticity
        update(i, { status: "done", id: body.id, prediction: a?.prediction, p: a?.syntheticProbability })
      } catch (e) {
        update(i, { status: "failed", error: (e as Error).message })
      }
    }
    setRunning(false)
  }

  const done = items.filter((i) => i.status === "done" || i.status === "failed").length
  const pending = items.filter((i) => i.status === "queued" || i.status === "failed").length
  const tally = (k: string) => items.filter((i) => i.prediction === k).length

  return (
    <PageShell title="Batch analysis" subtitle="Queue many images or videos. Each one gets its own full report.">
      <div
        role="button"
        tabIndex={0}
        aria-label="Add files to the queue"
        onClick={() => !running && input.current?.click()}
        onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && !running && input.current?.click()}
        onDragOver={(e) => {
          e.preventDefault()
          setDrag(true)
        }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => {
          e.preventDefault()
          setDrag(false)
          if (!running) add(e.dataTransfer.files)
        }}
        className={`flex cursor-pointer items-center gap-5 rounded-md border-2 border-dashed px-6 py-6 ${
          drag ? "border-ink bg-sheet" : "border-rule-strong bg-sheet/70 hover:border-ink hover:bg-sheet"
        }`}
      >
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md bg-ink text-white">
          <Upload className="h-5 w-5" />
        </span>
        <span>
          <span className="block font-semibold text-ink">Drop files here, or choose several at once</span>
          <span className="block text-sm text-graphite">Images up to 20 MB, videos up to 100 MB.</span>
        </span>
        <input
          ref={input}
          type="file"
          multiple
          accept={ACCEPT}
          className="hidden"
          onChange={(e) => {
            add(e.target.files)
            e.target.value = ""
          }}
        />
      </div>

      {items.length > 0 && (
        <div className="mt-8">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-4">
            <p className="text-ink">
              <span className="font-mono">{done}</span> of <span className="font-mono">{items.length}</span> analysed
              {done > 0 && (
                <span className="text-graphite">
                  {" "}
                  ({tally("synthetic")} AI-generated, {tally("real")} authentic, {tally("uncertain")} inconclusive)
                </span>
              )}
            </p>
            <div className="flex gap-2">
              <button
                onClick={() => setItems([])}
                disabled={running}
                className="rounded-md border border-rule bg-sheet px-3 py-1.5 text-sm text-ink hover:border-ink disabled:opacity-50"
              >
                Clear queue
              </button>
              <button
                onClick={run}
                disabled={running || pending === 0}
                className="inline-flex items-center gap-2 rounded-md bg-ink px-4 py-1.5 text-sm text-white disabled:opacity-50"
              >
                {running && <Loader2 className="h-4 w-4 animate-spin" />}
                {running ? "Analysing" : `Analyse ${pending} file${pending === 1 ? "" : "s"}`}
              </button>
            </div>
          </div>
          <div className="h-1 overflow-hidden rounded-full bg-muted">
            <div className="h-full bg-ink transition-all" style={{ width: `${(done / items.length) * 100}%` }} />
          </div>

          <ul className="sheet mt-4 divide-y divide-rule">
            {items.map((it, i) => {
              const v = it.prediction ? VERDICT[it.prediction] : null
              return (
                <li key={i} className="flex items-center gap-4 px-5 py-3 text-sm">
                  <span className="w-5 shrink-0">
                    {it.status === "running" ? (
                      <Loader2 className="h-4 w-4 animate-spin text-ink" />
                    ) : it.status === "done" ? (
                      <CheckCircle2 className="h-4 w-4 text-authentic" />
                    ) : it.status === "failed" ? (
                      <XCircle className="h-4 w-4 text-synthetic" />
                    ) : (
                      <span className="block h-3.5 w-3.5 rounded-full border border-rule-strong" />
                    )}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-ink">{it.file.name}</span>
                  {it.error && <span className="max-w-xs truncate text-synthetic">{it.error}</span>}
                  {v && <span className={`font-semibold ${v.cls}`}>{v.label}</span>}
                  {it.p !== undefined && it.p !== null && (
                    <span className="w-12 text-right font-mono text-graphite">{Math.round(it.p * 100)}%</span>
                  )}
                  {it.id && it.status === "done" ? (
                    <Link href={`/analysis/${it.id}`} className="text-ink underline underline-offset-4">
                      Report
                    </Link>
                  ) : (
                    it.status === "queued" &&
                    !running && (
                      <button
                        onClick={() => setItems((prev) => prev.filter((_, j) => j !== i))}
                        aria-label={`Remove ${it.file.name}`}
                        className="text-graphite hover:text-ink"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    )
                  )}
                </li>
              )
            })}
          </ul>
        </div>
      )}
    </PageShell>
  )
}
