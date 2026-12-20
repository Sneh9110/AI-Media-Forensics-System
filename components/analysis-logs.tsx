"use client"

import { useEffect, useState } from "react"
import { Activity, CheckCircle2, Loader2, XCircle } from "lucide-react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import type { AnalysisResult } from "@/lib/database"

const STEP_LABELS: Record<string, string> = {
  decode: "Decode media",
  metadata: "EXIF / AI-generator metadata scan",
  ela: "Error Level Analysis",
  noise_residual: "Sensor-noise residual (PRNU-style)",
  frequency: "FFT frequency analysis",
  faces: "Face detection + FaceNet-DF",
  image_model: "ForensicNet inference + Grad-CAM",
  total: "Total",
}

interface Props {
  analysisId: string
  status: AnalysisResult["analysisStatus"]
  analysis?: AnalysisResult | null
  onComplete?: (analysis: AnalysisResult) => void
}

/** Shows the real pipeline steps and their timings, as reported by the forensics engine. */
export function AnalysisLogs({ analysisId, status, analysis, onComplete }: Props) {
  const [current, setCurrent] = useState(status)

  useEffect(() => setCurrent(status), [status])

  // Poll only while the server is still processing
  useEffect(() => {
    if (current !== "processing" && current !== "pending") return
    const t = setInterval(async () => {
      const res = await fetch(`/api/analyses/${analysisId}`, { cache: "no-store" })
      if (!res.ok) return
      const a: AnalysisResult = await res.json()
      if (a.analysisStatus !== current) {
        setCurrent(a.analysisStatus)
        if (a.analysisStatus === "completed" || a.analysisStatus === "failed") onComplete?.(a)
      }
    }, 1500)
    return () => clearInterval(t)
  }, [analysisId, current, onComplete])

  const timings: Record<string, number> = (analysis?.forensics?.timings_ms as Record<string, number>) ?? {}
  const steps = Object.entries(timings).filter(([k]) => k !== "total")

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center text-foreground">
          <Activity className="mr-2 h-5 w-5 text-primary" />
          Analysis pipeline
        </CardTitle>
        <CardDescription>Steps executed by the Python forensics engine</CardDescription>
      </CardHeader>
      <CardContent className="space-y-2 font-mono text-sm">
        {current === "processing" || current === "pending" ? (
          <div className="flex items-center gap-2 text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> Engine is analysing the file…
          </div>
        ) : current === "failed" ? (
          <div className="flex items-start gap-2 text-red-500">
            <XCircle className="mt-0.5 h-4 w-4 shrink-0" /> {analysis?.error ?? "Analysis failed"}
          </div>
        ) : (
          <>
            {steps.map(([k, ms]) => (
              <div key={k} className="flex items-center justify-between">
                <span className="flex items-center gap-2 text-foreground">
                  <CheckCircle2 className="h-4 w-4 text-green-500" /> {STEP_LABELS[k] ?? k}
                </span>
                <span className="text-muted-foreground">{ms.toFixed(0)} ms</span>
              </div>
            ))}
            {analysis?.forensics?.media_type === "video" && (
              <div className="text-muted-foreground">
                {analysis.forensics.video?.frames_analyzed?.length ?? 0} frames scored with image + face models
              </div>
            )}
            {timings.total !== undefined && (
              <div className="flex justify-between border-t border-border pt-2 text-foreground">
                <span>Total</span>
                <span>{timings.total.toFixed(0)} ms</span>
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  )
}
