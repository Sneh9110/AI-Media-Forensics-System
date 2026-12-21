"use client"
/* eslint-disable @next/next/no-img-element */

import { useEffect, useRef, useState } from "react"

type Face = { rel?: { x: number; y: number; w: number; h: number }; synthetic_probability?: number }

/** Jet-style colour map: blue (low) -> cyan -> green -> yellow -> red (high). */
function jet(v: number): [number, number, number] {
  const c = (x: number) => Math.round(255 * Math.min(1, Math.max(0, x)))
  return [c(1.5 - Math.abs(4 * v - 3)), c(1.5 - Math.abs(4 * v - 2)), c(1.5 - Math.abs(4 * v - 1))]
}

function HeatLayer({ grid, opacity }: { grid: number[][]; opacity: number }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const cv = ref.current
    if (!cv || !grid.length) return
    const h = grid.length
    const w = grid[0].length
    cv.width = w
    cv.height = h
    const ctx = cv.getContext("2d")
    if (!ctx) return
    const img = ctx.createImageData(w, h)
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const v = Math.min(1, Math.max(0, grid[y][x]))
        const [r, g, b] = jet(v)
        const i = (y * w + x) * 4
        img.data[i] = r
        img.data[i + 1] = g
        img.data[i + 2] = b
        img.data[i + 3] = Math.round(255 * (0.2 + 0.8 * v))
      }
    ctx.putImageData(img, 0, 0)
  }, [grid])
  // The browser upscales the 32x32 canvas with bilinear smoothing.
  return <canvas ref={ref} className="pointer-events-none absolute inset-0 h-full w-full" style={{ opacity }} aria-hidden />
}

const pct = (v?: number) => (v === undefined ? "" : `${Math.round(v * 100)}%`)

export function MediaInspector({
  src,
  isVideo,
  alt,
  grid,
  heatmapSource,
  faces = [],
}: {
  src: string
  isVideo: boolean
  alt: string
  grid?: number[][] | null
  heatmapSource?: string
  faces?: Face[]
}) {
  const hasHeat = !!grid && grid.length > 0 && !isVideo
  const hasFaces = !isVideo && faces.some((f) => f.rel)
  const [mode, setMode] = useState<"original" | "heatmap" | "faces">(hasHeat ? "heatmap" : "original")
  const [opacity, setOpacity] = useState(0.55)

  const modes: { key: typeof mode; label: string; show: boolean }[] = [
    { key: "original", label: "Original", show: true },
    { key: "heatmap", label: heatmapSource === "gradcam" ? "Grad-CAM heatmap" : "ELA map", show: hasHeat },
    { key: "faces", label: `Faces (${faces.length})`, show: hasFaces },
  ]

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        {modes.filter((m) => m.show).length > 1 && (
        <div role="tablist" aria-label="View" className="inline-flex rounded-md border border-rule bg-sheet p-0.5">
          {modes
            .filter((m) => m.show)
            .map((m) => (
              <button
                key={m.key}
                role="tab"
                aria-selected={mode === m.key}
                onClick={() => setMode(m.key)}
                className={`rounded px-3 py-1.5 text-sm transition-colors ${
                  mode === m.key ? "bg-ink text-white" : "text-graphite hover:text-ink"
                }`}
              >
                {m.label}
              </button>
            ))}
        </div>
        )}
        {mode === "heatmap" && (
          <label className="flex items-center gap-2 text-sm text-graphite">
            Overlay
            <input
              type="range"
              min={0.1}
              max={0.9}
              step={0.05}
              value={opacity}
              onChange={(e) => setOpacity(Number(e.target.value))}
              className="w-28 accent-[var(--ink)]"
            />
          </label>
        )}
      </div>

      <div className="crop-marks grid-paper flex items-center justify-center rounded-sm border border-rule p-4">
        <div className="relative inline-block max-w-full">
          {isVideo ? (
            <video src={src} controls className="block max-h-[70vh] max-w-full" />
          ) : (
            <img src={src} alt={alt} className="block max-h-[70vh] max-w-full" />
          )}
          {mode === "heatmap" && hasHeat && <HeatLayer grid={grid!} opacity={opacity} />}
          {mode === "faces" &&
            faces.map(
              (f, i) =>
                f.rel && (
                  <div
                    key={i}
                    className="absolute border-2"
                    style={{
                      left: `${f.rel.x * 100}%`,
                      top: `${f.rel.y * 100}%`,
                      width: `${f.rel.w * 100}%`,
                      height: `${f.rel.h * 100}%`,
                      borderColor:
                        f.synthetic_probability === undefined
                          ? "var(--ink)"
                          : f.synthetic_probability > 0.6
                            ? "var(--synthetic)"
                            : f.synthetic_probability < 0.4
                              ? "var(--authentic)"
                              : "var(--uncertain)",
                    }}
                  >
                    {f.synthetic_probability !== undefined && (
                      <span className="absolute -top-6 left-0 whitespace-nowrap rounded-sm bg-ink px-1.5 py-0.5 font-mono text-xs text-white">
                        {pct(f.synthetic_probability)}
                      </span>
                    )}
                  </div>
                ),
            )}
        </div>
      </div>

      <p className="mt-3 text-sm text-graphite">
        {mode === "heatmap"
          ? heatmapSource === "gradcam"
            ? "Warm colours mark the regions that pushed the network towards “AI-generated”; blue regions contributed least."
            : "Error level analysis: bright regions re-compress differently from the rest, which can indicate local edits."
          : mode === "faces"
            ? "Each detected face is scored separately by the face model."
            : "The file exactly as uploaded."}
      </p>
    </div>
  )
}
