"use client"

import { useEffect, useState } from "react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Progress } from "@/components/ui/progress"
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

function Stat({ label, value }: { label: string; value: string | number }) {
  return (
    <Card>
      <CardContent className="pt-6">
        <div className="text-sm text-muted-foreground">{label}</div>
        <div className="text-3xl font-bold text-foreground">{value}</div>
      </CardContent>
    </Card>
  )
}

export default function AnalyticsPage() {
  const [s, setS] = useState<Stats | null>(null)
  const [err, setErr] = useState<string | null>(null)

  useEffect(() => {
    fetch("/api/stats", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject(r.statusText)))
      .then(setS)
      .catch((e) => setErr(String(e)))
  }, [])

  const maxDay = Math.max(1, ...(s?.byDay ?? []).map((d) => d.total))
  const pct = (n: number) => (s && s.completed ? Math.round((n / s.completed) * 100) : 0)

  return (
    <PageShell title="Analytics" subtitle="Statistics computed from the analyses stored on this server">
      {err && <p className="text-red-500">{err}</p>}
      {!s ? (
        !err && <p className="text-muted-foreground">Loading…</p>
      ) : s.total === 0 ? (
        <p className="text-muted-foreground">No analyses yet. Upload a file to get started.</p>
      ) : (
        <div className="space-y-6">
          <div className="grid gap-4 md:grid-cols-4">
            <Stat label="Analyses" value={s.total} />
            <Stat label="Completed" value={s.completed} />
            <Stat label="Avg. confidence" value={s.avgConfidence === null ? "—" : `${Math.round(s.avgConfidence * 100)}%`} />
            <Stat label="Avg. processing" value={s.avgProcessingMs === null ? "—" : `${(s.avgProcessingMs / 1000).toFixed(2)} s`} />
          </div>

          <Card>
            <CardHeader>
              <CardTitle className="text-foreground">Verdicts</CardTitle>
              <CardDescription>Share of completed analyses</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {(["real", "synthetic", "uncertain"] as const).map((k) => (
                <div key={k} className="space-y-1">
                  <div className="flex justify-between text-sm capitalize text-foreground">
                    <span>{k}</span>
                    <span className="text-muted-foreground">
                      {s.predictions[k]} ({pct(s.predictions[k])}%)
                    </span>
                  </div>
                  <Progress value={pct(s.predictions[k])} className="h-2" />
                </div>
              ))}
            </CardContent>
          </Card>

          <div className="grid gap-4 md:grid-cols-4">
            <Stat label="Images" value={s.mediaTypes.image} />
            <Stat label="Videos" value={s.mediaTypes.video} />
            <Stat label="Faces analysed" value={s.facesAnalysed} />
            <Stat label="AI tags in metadata" value={s.metadataAiSignatures} />
          </div>

          <Card>
            <CardHeader>
              <CardTitle className="text-foreground">Activity by day</CardTitle>
              <CardDescription>Bar = analyses that day; red part = flagged synthetic</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="flex h-48 items-stretch gap-2">
                {s.byDay.slice(-30).map((d) => (
                  <div key={d.date} className="flex h-full max-w-16 flex-1 flex-col items-center justify-end gap-1" title={`${d.date}: ${d.total} (${d.synthetic} synthetic)`}>
                    <span className="text-[10px] text-muted-foreground">{d.total}</span>
                    <div className="flex w-full flex-col overflow-hidden rounded-t" style={{ height: `${(d.total / maxDay) * 80}%` }}>
                      <div className="w-full bg-red-500/70" style={{ height: `${(d.synthetic / d.total) * 100}%` }} />
                      <div className="w-full flex-1 bg-primary/60" />
                    </div>
                    <span className="text-[10px] text-muted-foreground">{d.date.slice(5)}</span>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </div>
      )}
    </PageShell>
  )
}
