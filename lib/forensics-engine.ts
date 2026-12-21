/**
 * Client for the Python forensics engine (forensics-engine/app.py).
 * All detection happens there: deep learning models + classical forensics.
 */
export const ENGINE_URL = (process.env.FORENSICS_ENGINE_URL || "http://127.0.0.1:8000").replace(/\/$/, "")

export interface EngineReport {
  engine_version: string
  media_type: "image" | "video"
  prediction: "real" | "synthetic" | "uncertain"
  confidence: number
  synthetic_probability: number | null
  scores: Record<string, number | boolean | null>
  models: Record<string, any>
  heatmap: { source: "gradcam" | "ela" | "none"; grid: number[][] | null }
  evidence: string[]
  metadata?: Record<string, any>
  faces?: { box: { x: number; y: number; w: number; h: number }; synthetic_probability?: number }[]
  video?: Record<string, any>
  timings_ms: Record<string, number>
  file: { name: string; content_type: string; size: number; md5: string; sha256: string }
  [key: string]: any
}

export class EngineError extends Error {
  constructor(message: string, public status = 502) {
    super(message)
  }
}

export async function analyzeWithEngine(
  data: Uint8Array,
  fileName: string,
  mimeType: string,
  timeoutMs = 180_000,
): Promise<EngineReport> {
  const form = new FormData()
  form.append("file", new Blob([new Uint8Array(data)], { type: mimeType }), fileName)

  let res: Response
  try {
    res = await fetch(`${ENGINE_URL}/analyze`, { method: "POST", body: form, signal: AbortSignal.timeout(timeoutMs) })
  } catch (e: any) {
    throw new EngineError(
      `Forensics engine unreachable at ${ENGINE_URL} (${e?.name === "TimeoutError" ? "timeout" : e?.message}). ` +
        "Start it with: cd forensics-engine && uvicorn app:app --port 8000",
      503,
    )
  }
  if (!res.ok) {
    let detail = await res.text()
    try {
      detail = JSON.parse(detail).detail ?? detail
    } catch {}
    throw new EngineError(`Engine error ${res.status}: ${detail}`, res.status === 415 ? 415 : 502)
  }
  return (await res.json()) as EngineReport
}

export async function engineHealth(): Promise<{ ok: boolean; data?: any; error?: string }> {
  try {
    const res = await fetch(`${ENGINE_URL}/health`, { signal: AbortSignal.timeout(5000), cache: "no-store" })
    return { ok: res.ok, data: await res.json() }
  } catch (e: any) {
    return { ok: false, error: e?.message ?? "unreachable" }
  }
}
