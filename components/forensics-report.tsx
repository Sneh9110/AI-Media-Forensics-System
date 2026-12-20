"use client"

import Link from "next/link"
import { AlertTriangle, Brain, CheckCircle2, Cpu, Eye, FileSearch, HelpCircle, ScanFace, Waves } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Progress } from "@/components/ui/progress"
import type { AnalysisResult } from "@/lib/database"

const pct = (v: number | null | undefined) => (v === null || v === undefined ? "—" : `${Math.round(v * 100)}%`)

function ScoreRow({ label, value, hint }: { label: string; value: number | null | undefined; hint: string }) {
  return (
    <div className="space-y-1">
      <div className="flex justify-between text-sm">
        <span className="text-foreground">{label}</span>
        <span className="font-mono text-muted-foreground">{pct(value)}</span>
      </div>
      <Progress value={value === null || value === undefined ? 0 : value * 100} className="h-2" />
      <p className="text-xs text-muted-foreground">{hint}</p>
    </div>
  )
}

const VERDICT = {
  real: { label: "Likely authentic", icon: CheckCircle2, cls: "text-green-500", badge: "bg-green-500/15 text-green-500" },
  synthetic: { label: "Likely AI-generated / manipulated", icon: AlertTriangle, cls: "text-red-500", badge: "bg-red-500/15 text-red-500" },
  uncertain: { label: "Inconclusive", icon: HelpCircle, cls: "text-yellow-500", badge: "bg-yellow-500/15 text-yellow-500" },
} as const

export function ForensicsReport({ analysis }: { analysis: AnalysisResult }) {
  const r = analysis.forensics as Record<string, any> | undefined
  const auth = analysis.authenticity
  if (!r || !auth) return null

  const v = VERDICT[auth.prediction] ?? VERDICT.uncertain
  const Icon = v.icon
  const s = r.scores ?? {}
  const imgModel = r.models?.image
  const faceModel = r.models?.face
  const noModel = !imgModel?.available && !faceModel?.available

  return (
    <div className="space-y-6">
      {/* Verdict */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-foreground">
            <Icon className={`h-6 w-6 ${v.cls}`} /> {v.label}
          </CardTitle>
          <CardDescription>
            {r.media_type === "video" ? "Video" : "Image"} analysed by engine v{r.engine_version} in{" "}
            {Math.round(r.timings_ms?.total ?? 0)} ms
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <Badge className={v.badge}>{auth.prediction.toUpperCase()}</Badge>
            <span className="text-sm text-muted-foreground">
              Confidence <b className="text-foreground">{pct(auth.confidence)}</b>
              {r.synthetic_probability !== null && (
                <>
                  {" "}· P(synthetic) <b className="text-foreground">{pct(r.synthetic_probability)}</b>
                </>
              )}
            </span>
          </div>
          {noModel && (
            <div className="rounded-md border border-yellow-500/40 bg-yellow-500/10 p-3 text-sm text-yellow-600 dark:text-yellow-400">
              No trained model weights are loaded on the engine, so only classical forensic evidence is shown. Train the
              models with the Kaggle notebooks in <code>forensics-engine/training/kaggle</code> and place the{" "}
              <code>.pt</code> files in <code>forensics-engine/weights/</code>.
            </div>
          )}
          {r.heatmap?.grid && (
            <Link href={`/heatmap/${analysis.id}`}>
              <Button variant="outline" size="sm">
                <Eye className="mr-2 h-4 w-4" /> View {r.heatmap.source === "gradcam" ? "Grad-CAM" : "ELA"} heatmap
              </Button>
            </Link>
          )}
        </CardContent>
      </Card>

      {/* Deep learning */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-foreground">
            <Brain className="h-5 w-5 text-primary" /> Deep learning models
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <ScoreRow
            label="AI-generation (ForensicNet)"
            value={s.ai_generation as number | null}
            hint={imgModel?.available ? "EfficientNet-B0 + FFT branch, averaged over image tiles" : "Model not loaded"}
          />
          <ScoreRow
            label="Face deepfake (FaceNet-DF)"
            value={(s.face_deepfake ?? null) as number | null}
            hint={
              faceModel?.available
                ? `${(r.faces ?? []).length} face(s) detected; highest face score shown`
                : "Model not loaded"
            }
          />
          {[imgModel, faceModel].map(
            (m: any, i: number) =>
              m?.available &&
              m.training_metrics?.test_accuracy !== undefined && (
                <p key={i} className="text-xs text-muted-foreground">
                  {i === 0 ? "ForensicNet" : "FaceNet-DF"} held-out test: accuracy {pct(m.training_metrics.test_accuracy)},
                  ROC-AUC {m.training_metrics.test_roc_auc ?? "—"} ({m.training_metrics.dataset})
                </p>
              ),
          )}
        </CardContent>
      </Card>

      {/* Classical forensics */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-foreground">
            <Waves className="h-5 w-5 text-primary" /> Signal-level forensics
          </CardTitle>
          <CardDescription>Deterministic measurements, shown as supporting evidence</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {s.ela_inconsistency !== undefined && (
            <ScoreRow label="ELA inconsistency" value={s.ela_inconsistency as number} hint="Uneven re-compression error between regions (splicing / local edits)" />
          )}
          <ScoreRow label="Noise-residual inconsistency" value={s.noise_inconsistency as number} hint="Sensor-noise pattern varies across the image" />
          <div className="grid grid-cols-2 gap-3 text-sm">
            <div className="rounded-md bg-muted/40 p-3">
              <div className="text-muted-foreground">Spectral peaks</div>
              <div className="font-mono text-foreground">{String(s.spectral_peaks ?? "—")}</div>
            </div>
            <div className="rounded-md bg-muted/40 p-3">
              <div className="text-muted-foreground">Noise level</div>
              <div className="font-mono text-foreground">{String(s.noise_residual_level ?? r.noise?.residual_level ?? "—")}</div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Evidence */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-foreground">
            <FileSearch className="h-5 w-5 text-primary" /> Evidence
          </CardTitle>
        </CardHeader>
        <CardContent>
          <ul className="list-disc space-y-1 pl-5 text-sm text-foreground">
            {(r.evidence ?? []).map((e: string, i: number) => (
              <li key={i}>{e}</li>
            ))}
          </ul>
        </CardContent>
      </Card>

      {/* Faces / video frames */}
      {r.media_type === "video" && r.video && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-foreground">
              <ScanFace className="h-5 w-5 text-primary" /> Frame analysis
            </CardTitle>
            <CardDescription>
              {r.video.width}×{r.video.height}, {r.video.duration_s ?? "?"} s, {r.video.fps} fps
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-4 gap-2 text-xs">
              {(r.video.frames_analyzed ?? []).map((f: any) => (
                <div key={f.frame} className="rounded bg-muted/40 p-2">
                  <div className="text-muted-foreground">t={f.time_s ?? f.frame}s</div>
                  <div className="font-mono text-foreground">{pct(f.synthetic_probability)}</div>
                  <div className="text-muted-foreground">{f.faces_found} face(s)</div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {/* File info */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-foreground">
            <Cpu className="h-5 w-5 text-primary" /> File & metadata
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-2 text-sm">
          <Row k="File" v={analysis.fileName} />
          <Row k="Type / size" v={`${analysis.fileType} · ${(analysis.fileSize / 1024).toFixed(1)} KB`} />
          {analysis.metadata.dimensions && (
            <Row k="Dimensions" v={`${analysis.metadata.dimensions.width} × ${analysis.metadata.dimensions.height}`} />
          )}
          {r.metadata?.camera && Object.keys(r.metadata.camera).length > 0 && (
            <Row k="Camera EXIF" v={Object.values(r.metadata.camera).join(" · ")} />
          )}
          {r.metadata?.jpeg_quality_estimate && <Row k="JPEG quality (est.)" v={String(r.metadata.jpeg_quality_estimate)} />}
          <Row k="MD5" v={analysis.metadata.md5} mono />
          <Row k="SHA-256" v={analysis.metadata.sha256} mono />
        </CardContent>
      </Card>
    </div>
  )
}

function Row({ k, v, mono }: { k: string; v: string; mono?: boolean }) {
  return (
    <div className="flex justify-between gap-4">
      <span className="shrink-0 whitespace-nowrap text-muted-foreground">{k}</span>
      <span className={`text-right text-foreground break-all ${mono ? "font-mono text-xs" : ""}`}>{v}</span>
    </div>
  )
}
