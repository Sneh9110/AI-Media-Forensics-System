"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { PageShell } from "@/components/page-shell"

interface Stats {
  total: number
  completed: number
  failed: number
  predictions: { real: number; synthetic: number; uncertain: number }
  mediaTypes: { image: number; video: number }
  avgConfidence: number | null
  avgProcessingMs: number | null
  metadataAiSignatures: number
  facesAnalysed: number
  byDay: { date: string; total: number; synthetic: number }[]
}

function Strip({ items }: { items: [string, string | number][] }) {
  return (
    <dl className="sheet grid grid-cols-2 divide-rule md:grid-cols-4 md:divide-x">
      {items.map(([k, v]) => (
        <div key={k} className="border-b border-rule p-5 md:border-b-0">
          <dt className="text-sm text-graphite">{k}</dt>
          <dd className="display mt-1 text-4xl text-ink">{v}</dd>
        </div>
      ))}
    </dl>
  )
}

const VERDICTS = [
  { key: "synthetic", label: "AI-generated", bar: "bg-synthetic" },
  { key: "real", label: "Authentic", bar: "bg-authentic" },
  { key: "uncertain", label: "Inconclusive", bar: "bg-uncertain" },
] as const

export default function AnalyticsPage() {
  const [s, setS] = useState<Stats | null>(null)
  const [err, setErr] = useState<string | null>(null)

  useEffect(() => {
    fetch("/api/stats", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`Could not load statistics (${r.status}).`))))
      .then(setS)
      .catch((e) => setErr(e.message))
  }, [])

  const maxDay = Math.max(1, ...(s?.byDay ?? []).map((d) => d.total))
  const share = (n: number) => (s && s.completed ? (n / s.completed) * 100 : 0)

  return (
    <PageShell title="Analytics" subtitle="Computed from the reports stored on this server.">
      {err ? (
        <p className="text-synthetic">{err}</p>
      ) : !s ? (
        <p className="text-graphite">Loading statistics</p>
      ) : s.total === 0 ? (
        <div className="sheet px-6 py-16">
          <p className="display-md text-2xl text-ink">Nothing to count yet</p>
          <p className="mt-2 text-graphite">Statistics appear after the first analysis.</p>
          <Link href="/" className="mt-6 inline-block rounded-md bg-ink px-4 py-2 text-sm text-white">
            Analyse a file
          </Link>
        </div>
      ) : (
        <div className="space-y-10">
          <Strip
            items={[
              ["Files analysed", s.total],
              ["Average confidence", s.avgConfidence === null ? "n/a" : `${Math.round(s.avgConfidence * 100)}%`],
              ["Average time", s.avgProcessingMs === null ? "n/a" : `${(s.avgProcessingMs / 1000).toFixed(1)} s`],
              ["Failed", s.failed],
            ]}
          />

          <section>
            <h2 className="display-md text-xl text-ink">Verdicts</h2>
            <div className="mt-4 flex h-4 overflow-hidden rounded-sm bg-muted">
              {VERDICTS.map((v) => (
                <div key={v.key} className={v.bar} style={{ width: `${share(s.predictions[v.key])}%` }} />
              ))}
            </div>
            <dl className="mt-3 flex flex-wrap gap-x-8 gap-y-2 text-sm">
              {VERDICTS.map((v) => (
                <div key={v.key} className="flex items-center gap-2">
                  <span className={`h-2.5 w-2.5 rounded-sm ${v.bar}`} />
                  <dt className="text-graphite">{v.label}</dt>
                  <dd className="font-mono text-ink">
                    {s.predictions[v.key]} ({Math.round(share(s.predictions[v.key]))}%)
                  </dd>
                </div>
              ))}
            </dl>
          </section>

          <Strip
            items={[
              ["Images", s.mediaTypes.image],
              ["Videos", s.mediaTypes.video],
              ["Faces scored", s.facesAnalysed],
              ["Generator tags found", s.metadataAiSignatures],
            ]}
          />

          <section>
            <h2 className="display-md text-xl text-ink">Files per day</h2>
            <p className="mt-1 text-sm text-graphite">The red part of each bar is the share flagged as AI-generated.</p>
            <div className="mt-6 flex h-48 items-stretch gap-2 border-b border-ink">
              {s.byDay.slice(-30).map((d) => (
                <div
                  key={d.date}
                  className="flex h-full max-w-14 flex-1 flex-col items-center justify-end"
                  title={`${d.date}: ${d.total} files, ${d.synthetic} AI-generated`}
                >
                  <span className="mb-1 font-mono text-xs text-graphite">{d.total}</span>
                  <div className="flex w-full flex-col" style={{ height: `${(d.total / maxDay) * 85}%` }}>
                    <div className="w-full bg-synthetic" style={{ height: `${(d.synthetic / d.total) * 100}%` }} />
                    <div className="w-full flex-1 bg-ink" />
                  </div>
                </div>
              ))}
            </div>
            <div className="mt-1 flex gap-2">
              {s.byDay.slice(-30).map((d) => (
                <span key={d.date} className="max-w-14 flex-1 text-center font-mono text-[11px] text-graphite">
                  {d.date.slice(5)}
                </span>
              ))}
            </div>
          </section>
        </div>
      )}
    </PageShell>
  )
}
