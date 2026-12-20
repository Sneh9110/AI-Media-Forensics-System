"use client"

import { useEffect, useMemo, useState } from "react"
import Link from "next/link"
import { Search, Trash2 } from "lucide-react"
import { PageShell } from "@/components/page-shell"
import type { AnalysisResult } from "@/lib/database"

type Row = AnalysisResult & { mediaType?: string; processingMs?: number }

const VERDICT: Record<string, { label: string; cls: string }> = {
  synthetic: { label: "AI-generated", cls: "text-synthetic" },
  real: { label: "Authentic", cls: "text-authentic" },
  uncertain: { label: "Inconclusive", cls: "text-uncertain" },
}

const FILTERS = [
  { key: "all", label: "All" },
  { key: "synthetic", label: "AI-generated" },
  { key: "real", label: "Authentic" },
  { key: "uncertain", label: "Inconclusive" },
  { key: "failed", label: "Failed" },
]

export default function HistoryPage() {
  const [rows, setRows] = useState<Row[] | null>(null)
  const [q, setQ] = useState("")
  const [filter, setFilter] = useState("all")

  useEffect(() => {
    fetch("/api/analyses", { cache: "no-store" })
      .then((r) => r.json())
      .then(setRows)
      .catch(() => setRows([]))
  }, [])

  const shown = useMemo(
    () =>
      (rows ?? []).filter((a) => {
        if (q && !a.fileName.toLowerCase().includes(q.toLowerCase())) return false
        if (filter === "all") return true
        if (filter === "failed") return a.analysisStatus === "failed"
        return a.authenticity?.prediction === filter
      }),
    [rows, q, filter],
  )

  const count = (k: string) =>
    (rows ?? []).filter((a) => (k === "failed" ? a.analysisStatus === "failed" : k === "all" || a.authenticity?.prediction === k)).length

  const remove = async (a: Row) => {
    if (!window.confirm(`Delete the report for ${a.fileName}? The stored file is deleted too.`)) return
    const res = await fetch(`/api/analyses/${a.id}`, { method: "DELETE" })
    if (res.ok) setRows((prev) => (prev ?? []).filter((x) => x.id !== a.id))
  }

  return (
    <PageShell title="History" subtitle="Every file analysed on this server, newest first.">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
        <div role="tablist" aria-label="Filter by verdict" className="inline-flex flex-wrap rounded-md border border-rule bg-sheet p-0.5">
          {FILTERS.map((f) => (
            <button
              key={f.key}
              role="tab"
              aria-selected={filter === f.key}
              onClick={() => setFilter(f.key)}
              className={`rounded px-3 py-1.5 text-sm ${filter === f.key ? "bg-ink text-white" : "text-graphite hover:text-ink"}`}
            >
              {f.label} <span className="font-mono text-xs opacity-70">{rows ? count(f.key) : ""}</span>
            </button>
          ))}
        </div>
        <label className="flex w-full max-w-xs items-center gap-2 rounded-md border border-rule bg-sheet px-3 py-1.5 sm:w-auto">
          <Search className="h-4 w-4 text-graphite" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search by file name"
            className="w-full bg-transparent text-sm text-ink outline-none placeholder:text-graphite"
          />
        </label>
      </div>

      {rows === null ? (
        <p className="py-16 text-graphite">Loading history</p>
      ) : rows.length === 0 ? (
        <div className="sheet px-6 py-16">
          <p className="display-md text-2xl text-ink">No files analysed yet</p>
          <p className="mt-2 text-graphite">Reports appear here after you upload an image or a video.</p>
          <Link href="/" className="mt-6 inline-block rounded-md bg-ink px-4 py-2 text-sm text-white">
            Analyse a file
          </Link>
        </div>
      ) : (
        <div className="sheet overflow-x-auto">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead className="border-b border-rule text-graphite">
              <tr>
                <th className="px-5 py-3 font-normal">File</th>
                <th className="px-5 py-3 font-normal">Verdict</th>
                <th className="px-5 py-3 text-right font-normal">P(AI)</th>
                <th className="px-5 py-3 font-normal">Type</th>
                <th className="px-5 py-3 font-normal">Analysed</th>
                <th className="px-5 py-3" aria-label="Actions" />
              </tr>
            </thead>
            <tbody className="divide-y divide-rule">
              {shown.map((a) => {
                const v = a.authenticity ? VERDICT[a.authenticity.prediction] : null
                const p = a.authenticity?.syntheticProbability
                return (
                  <tr key={a.id} className="hover:bg-paper/60">
                    <td className="max-w-[20rem] px-5 py-3">
                      {a.analysisStatus === "completed" ? (
                        <Link href={`/analysis/${a.id}`} className="block truncate font-medium text-ink underline-offset-4 hover:underline">
                          {a.fileName}
                        </Link>
                      ) : (
                        <span className="block truncate text-ink">{a.fileName}</span>
                      )}
                      <span className="text-xs text-graphite">{(a.fileSize / 1024).toFixed(0)} KB</span>
                    </td>
                    <td className="px-5 py-3">
                      {a.analysisStatus === "failed" ? (
                        <span className="text-graphite" title={a.error}>
                          Failed
                        </span>
                      ) : v ? (
                        <span className={`font-semibold ${v.cls}`}>{v.label}</span>
                      ) : (
                        <span className="text-graphite">Processing</span>
                      )}
                    </td>
                    <td className="px-5 py-3 text-right font-mono">
                      {p === null || p === undefined ? "n/a" : `${Math.round(p * 100)}%`}
                    </td>
                    <td className="px-5 py-3 text-graphite">{a.fileType.startsWith("video/") ? "Video" : "Image"}</td>
                    <td className="whitespace-nowrap px-5 py-3 text-graphite">
                      {new Date(a.uploadedAt).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}
                    </td>
                    <td className="px-5 py-3 text-right">
                      <button
                        onClick={() => remove(a)}
                        className="rounded p-1.5 text-graphite hover:bg-muted hover:text-synthetic"
                        aria-label={`Delete report for ${a.fileName}`}
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
          {shown.length === 0 && <p className="px-5 py-8 text-graphite">No reports match this filter.</p>}
        </div>
      )}
    </PageShell>
  )
}
