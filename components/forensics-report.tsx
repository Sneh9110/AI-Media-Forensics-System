"use client"

import type { AnalysisResult } from "@/lib/database"

type Report = Record<string, any>

const pct = (v: number | null | undefined, digits = 0) =>
  v === null || v === undefined ? "n/a" : `${(Math.round(v * 100 * 10 ** digits) / 10 ** digits).toFixed(digits)}%`

export const VERDICT_COPY = {
  synthetic: {
    word: "Likely AI-generated",
    color: "text-synthetic",
    sentence: "The evidence points to a generator or to manipulation.",
  },
  real: {
    word: "Likely authentic",
    color: "text-authentic",
    sentence: "No model found convincing signs of generation.",
  },
  uncertain: {
    word: "Inconclusive",
    color: "text-uncertain",
    sentence: "The models are not confident either way. Treat the signal measurements below as the main evidence.",
  },
} as const

/** 0-100% scale with the inconclusive band shaded and markers for each model. */
export function VerdictScale({ p, image, face }: { p: number | null; image?: number | null; face?: number | null }) {
  const marks = [
    { v: image, label: "Image model" },
    { v: face, label: "Face model" },
  ].filter((m) => m.v !== null && m.v !== undefined) as { v: number; label: string }[]
  return (
    <div className="pt-9">
      <div className="relative h-3 rounded-full bg-gradient-to-r from-authentic/30 via-rule to-synthetic/30">
        <div className="absolute inset-y-0 left-[40%] w-[20%] bg-uncertain/25" title="Inconclusive band (40-60%)" />
        {marks.map((m) => (
          <div
            key={m.label}
            className="absolute -top-1 h-5 w-0.5 bg-graphite"
            style={{ left: `${m.v * 100}%` }}
            title={`${m.label}: ${pct(m.v)}`}
          />
        ))}
        {p !== null && (
          <div className="absolute -top-8 flex -translate-x-1/2 flex-col items-center" style={{ left: `${p * 100}%` }}>
            <span className="rounded-sm bg-ink px-1.5 py-0.5 font-mono text-xs text-white">{pct(p)}</span>
            <span className="h-0 w-0 border-x-[5px] border-t-[6px] border-x-transparent border-t-ink" />
          </div>
        )}
      </div>
      <div className="mt-2 flex justify-between text-xs text-graphite">
        <span>Authentic</span>
        <span>Inconclusive</span>
        <span>AI-generated</span>
      </div>
    </div>
  )
}

function Row({ label, value, hint, mono }: { label: string; value: React.ReactNode; hint?: string; mono?: boolean }) {
  return (
    <div className="grid grid-cols-[8.5rem_1fr] gap-4 py-3">
      <dt className="text-sm text-graphite">{label}</dt>
      <dd className="min-w-0">
        <span className={`text-ink ${mono ? "break-all font-mono text-[13px]" : ""}`}>{value}</span>
        {hint && <span className="mt-0.5 block text-xs leading-snug text-graphite">{hint}</span>}
      </dd>
    </div>
  )
}

function Meter({ v, tone = "ink" }: { v: number | null | undefined; tone?: "ink" | "verdict" }) {
  if (v === null || v === undefined) return <span className="text-graphite">not available</span>
  const color = tone === "verdict" ? (v > 0.6 ? "bg-synthetic" : v < 0.4 ? "bg-authentic" : "bg-uncertain") : "bg-ink"
  return (
    <span className="flex items-center gap-3">
      <span className="relative h-1.5 w-32 overflow-hidden rounded-full bg-muted">
        <span className={`absolute inset-y-0 left-0 ${color}`} style={{ width: `${v * 100}%` }} />
      </span>
      <span className="font-mono text-sm">{pct(v)}</span>
    </span>
  )
}

export function Section({ title, children, note }: { title: string; children: React.ReactNode; note?: string }) {
  return (
    <section className="border-t border-rule pt-6">
      <h2 className="display-md text-xl text-ink">{title}</h2>
      {note && <p className="mt-1 text-sm text-graphite">{note}</p>}
      <div className="mt-3">{children}</div>
    </section>
  )
}

export function VerdictPanel({ analysis }: { analysis: AnalysisResult }) {
  const r = analysis.forensics as Report
  const auth = analysis.authenticity!
  const v = VERDICT_COPY[auth.prediction] ?? VERDICT_COPY.uncertain
  const s = r.scores ?? {}
  const noModel = !r.models?.image?.available && !r.models?.face?.available
  const byMetadata = !!s.metadata_ai_signature
  return (
    <div className="sheet p-6">
      <p className={`display text-[2.75rem] ${v.color}`}>{v.word}</p>
      <p className="mt-3 text-ink">
        {byMetadata
          ? "Decided by the file's metadata, which names an AI image generator. The networks' own score is shown below for reference."
          : v.sentence}
      </p>
      <VerdictScale p={r.synthetic_probability} image={s.ai_generation} face={s.face_deepfake} />
      <dl className="mt-5 grid grid-cols-2 gap-4 border-t border-rule pt-4 text-sm">
        <div>
          <dt className="text-graphite">{byMetadata ? "Networks' probability" : "Probability of AI generation"}</dt>
          <dd className="font-mono text-lg text-ink">{pct(r.synthetic_probability)}</dd>
        </div>
        <div>
          <dt className="text-graphite">Confidence in this verdict</dt>
          <dd className="font-mono text-lg text-ink">{pct(auth.confidence)}</dd>
        </div>
      </dl>
      {noModel && (
        <p className="mt-4 rounded-sm border border-uncertain/40 bg-uncertain/10 p-3 text-sm text-ink">
          No trained model is loaded on the engine, so this verdict uses metadata only. Add the trained weights to enable
          the neural networks (see System status).
        </p>
      )}
    </div>
  )
}

export function ForensicsDetails({ analysis }: { analysis: AnalysisResult }) {
  const r = analysis.forensics as Report
  const s = r.scores ?? {}
  const meta = r.metadata ?? {}
  const img = r.models?.image
  const face = r.models?.face
  const isVideo = r.media_type === "video"
  const timings = Object.entries((r.timings_ms ?? {}) as Record<string, number>)
  const STEP: Record<string, string> = {
    decode: "Decode",
    metadata: "Metadata",
    ela: "Error level",
    noise_residual: "Sensor noise",
    frequency: "Frequency",
    faces: "Faces",
    image_model: "Image model",
    total: "Total",
  }

  return (
    <div className="space-y-10">
      <Section title="What we found">
        <ul className="space-y-2">
          {(r.evidence ?? []).map((e: string, i: number) => (
            <li key={i} className="flex gap-3 text-ink">
              <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-ink" />
              <span>{e}</span>
            </li>
          ))}
        </ul>
      </Section>

      <Section title="Neural networks" note="Probability that the content was generated. Above 60% counts as AI-generated.">
        <dl className="divide-y divide-rule">
          <Row
            label="Image model"
            value={<Meter v={s.ai_generation} tone="verdict" />}
            hint={
              img?.available
                ? `ForensicNet, averaged over ${r.models?.image_tiles?.length ?? "several"} tiles` +
                  (img.training_metrics?.test_accuracy !== undefined
                    ? `. Held-out test accuracy ${pct(img.training_metrics.test_accuracy, 1)}.`
                    : ".")
                : "Model not loaded."
            }
          />
          <Row
            label="Face model"
            value={<Meter v={s.face_deepfake} tone="verdict" />}
            hint={
              face?.available
                ? isVideo
                  ? "FaceNet-DF, highest face score per frame."
                  : `FaceNet-DF, ${(r.faces ?? []).length} face(s) found.`
                : "Model not loaded."
            }
          />
          {isVideo && <Row label="Worst frame" value={<Meter v={s.frame_max} tone="verdict" />} />}
        </dl>
      </Section>

      {isVideo && r.video && (
        <Section
          title="Frame by frame"
          note={`${r.video.frames_analyzed.length} frames sampled evenly across ${r.video.duration_s ?? "?"} s`}
        >
          <div className="flex h-28 items-end gap-1 border-b border-rule">
            {r.video.frames_analyzed.map((f: any) => {
              const p = f.synthetic_probability
              return (
                <div
                  key={f.frame}
                  title={`${f.time_s}s: ${pct(p)}, ${f.faces_found} face(s)`}
                  className={`flex-1 ${p === null ? "bg-rule" : p > 0.6 ? "bg-synthetic" : p < 0.4 ? "bg-authentic" : "bg-uncertain"}`}
                  style={{ height: `${Math.max(4, (p ?? 0) * 100)}%` }}
                />
              )
            })}
          </div>
          <div className="mt-1 flex justify-between text-xs text-graphite">
            <span>0 s</span>
            <span>{r.video.duration_s} s</span>
          </div>
        </Section>
      )}

      <Section title="Signal measurements" note="Deterministic tests. Independent evidence, not a verdict on their own.">
        <dl className="divide-y divide-rule">
          {s.ela_inconsistency !== undefined && (
            <Row
              label="Error level"
              value={<Meter v={s.ela_inconsistency} />}
              hint="How unevenly the image re-compresses. High values can mean pasted or edited regions."
            />
          )}
          <Row
            label="Sensor noise"
            value={<Meter v={s.noise_inconsistency} />}
            hint={`How much the camera-noise pattern varies across the frame. Residual level ${s.noise_residual_level ?? r.noise?.residual_level}.`}
          />
          <Row
            label="Frequency peaks"
            value={<span className="font-mono">{s.spectral_peaks ?? 0}</span>}
            hint="Isolated spikes in the Fourier spectrum. Two or more suggest an up-sampling pattern."
          />
          {!isVideo && (
            <Row
              label="Generator tag"
              value={s.metadata_ai_signature ? `Found: ${(meta.ai_signatures ?? []).join(", ")}` : "None found"}
            />
          )}
        </dl>
      </Section>

      <Section title="File">
        <dl className="divide-y divide-rule">
          <Row label="Type and size" value={`${analysis.fileType}, ${(analysis.fileSize / 1024).toFixed(1)} KB`} />
          {analysis.metadata.dimensions && (
            <Row
              label="Dimensions"
              value={`${analysis.metadata.dimensions.width} × ${analysis.metadata.dimensions.height} px`}
            />
          )}
          {meta.camera && Object.keys(meta.camera).length > 0 && (
            <Row label="Camera EXIF" value={Object.entries(meta.camera).map(([k, v]) => `${k}: ${v}`).join(", ")} />
          )}
          {meta.editor_signatures?.length > 0 && <Row label="Editing software" value={meta.editor_signatures.join(", ")} />}
          {meta.jpeg_quality_estimate && <Row label="JPEG quality" value={`about ${meta.jpeg_quality_estimate}`} />}
          <Row label="MD5" value={analysis.metadata.md5} mono />
          <Row label="SHA-256" value={analysis.metadata.sha256} mono />
        </dl>
      </Section>

      <Section title="Processing" note={`Engine ${r.engine_version}, times in milliseconds.`}>
        <dl className="grid grid-cols-2 gap-x-8 sm:grid-cols-4">
          {timings.map(([k, ms]) => (
            <div key={k} className="border-b border-rule py-2">
              <dt className="text-xs text-graphite">{STEP[k] ?? k}</dt>
              <dd className={`font-mono text-sm text-ink ${k === "total" ? "font-semibold" : ""}`}>{Math.round(ms)}</dd>
            </div>
          ))}
        </dl>
      </Section>
    </div>
  )
}
