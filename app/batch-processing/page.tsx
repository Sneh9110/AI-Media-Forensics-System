"use client"

import { useRef, useState } from "react"
import Link from "next/link"
import { CheckCircle2, Loader2, Upload, XCircle } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Progress } from "@/components/ui/progress"
import { PageShell } from "@/components/page-shell"

type Item = {
  file: File
  status: "queued" | "running" | "done" | "failed"
  id?: string
  prediction?: string
  confidence?: number
  error?: string
}

const COLORS: Record<string, string> = {
  real: "bg-green-500/15 text-green-500",
  synthetic: "bg-red-500/15 text-red-500",
  uncertain: "bg-yellow-500/15 text-yellow-500",
}

/** Batch mode: files are sent one by one to the same /api/analyze endpoint. */
export default function BatchProcessingPage() {
  const [items, setItems] = useState<Item[]>([])
  const [running, setRunning] = useState(false)
  const input = useRef<HTMLInputElement>(null)

  const update = (i: number, patch: Partial<Item>) =>
    setItems((prev) => prev.map((it, j) => (j === i ? { ...it, ...patch } : it)))

  const run = async () => {
    setRunning(true)
    for (let i = 0; i < items.length; i++) {
      if (items[i].status === "done") continue
      update(i, { status: "running" })
      try {
        const fd = new FormData()
        fd.append("file", items[i].file)
        const res = await fetch("/api/analyze", { method: "POST", body: fd })
        const body = await res.json()
        if (!res.ok) throw new Error(body.error ?? res.statusText)
        const a = body.result?.authenticity
        update(i, { status: "done", id: body.id, prediction: a?.prediction, confidence: a?.confidence })
      } catch (e: any) {
        update(i, { status: "failed", error: e.message })
      }
    }
    setRunning(false)
  }

  const done = items.filter((i) => i.status === "done" || i.status === "failed").length

  return (
    <PageShell title="Batch Analysis" subtitle="Analyse many images or videos in one go">
      <div className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle className="text-foreground">Select files</CardTitle>
            <CardDescription>JPEG, PNG, WebP images (≤20 MB) and MP4, MOV, AVI, WebM videos (≤100 MB)</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-3">
            <input
              ref={input}
              type="file"
              multiple
              accept="image/jpeg,image/png,image/webp,video/mp4,video/quicktime,video/x-msvideo,video/webm"
              className="hidden"
              onChange={(e) => {
                const files = Array.from(e.target.files ?? [])
                setItems((prev) => [...prev, ...files.map((file) => ({ file, status: "queued" as const }))])
                e.target.value = ""
              }}
            />
            <Button variant="outline" onClick={() => input.current?.click()} disabled={running}>
              <Upload className="mr-2 h-4 w-4" /> Add files
            </Button>
            <Button onClick={run} disabled={running || !items.some((i) => i.status === "queued" || i.status === "failed")}>
              {running && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Analyse {items.length} file(s)
            </Button>
            <Button variant="ghost" onClick={() => setItems([])} disabled={running}>
              Clear
            </Button>
          </CardContent>
        </Card>

        {items.length > 0 && (
          <Card>
            <CardHeader>
              <CardTitle className="text-foreground">
                Progress {done}/{items.length}
              </CardTitle>
              <Progress value={(done / items.length) * 100} className="h-2" />
            </CardHeader>
            <CardContent className="divide-y divide-border">
              {items.map((it, i) => (
                <div key={i} className="flex items-center justify-between gap-4 py-3 text-sm">
                  <div className="flex min-w-0 items-center gap-2">
                    {it.status === "running" ? (
                      <Loader2 className="h-4 w-4 animate-spin text-primary" />
                    ) : it.status === "done" ? (
                      <CheckCircle2 className="h-4 w-4 text-green-500" />
                    ) : it.status === "failed" ? (
                      <XCircle className="h-4 w-4 text-red-500" />
                    ) : (
                      <span className="h-4 w-4 rounded-full border border-border" />
                    )}
                    <span className="truncate text-foreground">{it.file.name}</span>
                  </div>
                  <div className="flex shrink-0 items-center gap-3">
                    {it.prediction && (
                      <Badge className={COLORS[it.prediction]}>
                        {it.prediction} · {Math.round((it.confidence ?? 0) * 100)}%
                      </Badge>
                    )}
                    {it.error && <span className="max-w-xs truncate text-red-500">{it.error}</span>}
                    {it.id && it.status === "done" && (
                      <Link href={`/analysis/${it.id}`} className="text-primary underline">
                        report
                      </Link>
                    )}
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>
        )}
      </div>
    </PageShell>
  )
}
