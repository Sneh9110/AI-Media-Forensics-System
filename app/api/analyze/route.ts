import { type NextRequest, NextResponse } from "next/server"
import { promises as fs } from "fs"
import path from "path"
import { DATA_DIR, getDatabase } from "@/lib/database"
import { validateFile } from "@/lib/file-utils"
import { analyzeWithEngine, EngineError } from "@/lib/forensics-engine"

export const runtime = "nodejs"
export const maxDuration = 300

/**
 * POST /api/analyze  (multipart "file")
 * Stores the upload, sends it to the Python forensics engine, saves the report.
 * The request waits for the engine (a few seconds for images), so it also works
 * on hosts that kill background work after the response is sent.
 */
export async function POST(request: NextRequest) {
  const db = await getDatabase()
  let analysisId: string | null = null
  try {
    const form = await request.formData()
    const file = form.get("file") as File | null
    if (!file) return NextResponse.json({ error: "No file provided" }, { status: 400 })

    const validation = validateFile(file)
    if (!validation.valid) return NextResponse.json({ error: validation.error }, { status: 400 })

    const data = new Uint8Array(await file.arrayBuffer())
    const crypto = await import("crypto")
    const md5 = crypto.createHash("md5").update(data).digest("hex")
    const sha256 = crypto.createHash("sha256").update(data).digest("hex")

    const analysis = await db.createAnalysis({
      userId: "anonymous",
      fileName: file.name,
      fileSize: file.size,
      fileType: file.type,
      analysisStatus: "processing",
      authenticity: null,
      metadata: { md5, sha256 },
    })
    analysisId = analysis.id

    // keep a copy so the heatmap page can overlay the result on the original
    const ext = path.extname(file.name).toLowerCase().replace(/[^.a-z0-9]/g, "") || ".bin"
    const mediaPath = path.join("uploads", `${analysis.id}${ext}`)
    await fs.mkdir(path.join(DATA_DIR, "uploads"), { recursive: true })
    await fs.writeFile(path.join(DATA_DIR, mediaPath), data)

    const report = await analyzeWithEngine(data, file.name, file.type)
    const meta = report.metadata ?? {}

    const updated = await db.updateAnalysis(analysis.id, {
      analysisStatus: "completed",
      mediaPath,
      authenticity: {
        prediction: report.prediction,
        confidence: report.confidence,
        syntheticProbability: report.synthetic_probability,
        modelVersion: `engine-${report.engine_version}`,
      },
      heatmapData: report.heatmap?.grid ?? undefined,
      heatmapSource: report.heatmap?.source,
      forensics: report,
      metadata: {
        md5,
        sha256,
        dimensions: meta.width && meta.height ? { width: meta.width, height: meta.height } : undefined,
        duration: report.video?.duration_s ?? undefined,
      },
    })

    return NextResponse.json({ id: analysis.id, status: "completed", result: updated })
  } catch (error: any) {
    console.error("[analyze] failed:", error)
    const message = error instanceof EngineError ? error.message : "Analysis failed"
    if (analysisId) await db.updateAnalysis(analysisId, { analysisStatus: "failed", error: message })
    const status = error instanceof EngineError ? error.status : 500
    return NextResponse.json({ id: analysisId, status: "failed", error: message }, { status })
  }
}

/** PATCH /api/analyze  { analysisId, feedback, groundTruth } - user feedback for future retraining */
export async function PATCH(request: NextRequest) {
  try {
    const { analysisId, feedback, groundTruth } = await request.json()
    if (!analysisId) return NextResponse.json({ error: "Analysis ID required" }, { status: 400 })
    const db = await getDatabase()
    const analysis = await db.getAnalysisById(analysisId)
    if (!analysis) return NextResponse.json({ error: "Analysis not found" }, { status: 404 })
    await db.updateAnalysis(analysisId, {
      metadata: { ...analysis.metadata, ...({ feedback, groundTruth, feedbackTimestamp: Date.now() } as any) },
    })
    return NextResponse.json({ message: "Feedback stored", analysis_id: analysisId })
  } catch (error) {
    console.error("[analyze] feedback error:", error)
    return NextResponse.json({ error: "Internal server error" }, { status: 500 })
  }
}
