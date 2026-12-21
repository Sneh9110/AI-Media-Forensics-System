import { NextResponse } from "next/server"
import { getDatabase } from "@/lib/database"

export const dynamic = "force-dynamic"

/** GET /api/stats - aggregate statistics computed from stored analyses. */
export async function GET() {
  const db = await getDatabase()
  const all = await db.getAllAnalyses()
  const done = all.filter((a) => a.analysisStatus === "completed" && a.authenticity)

  const count = (p: string) => done.filter((a) => a.authenticity!.prediction === p).length
  const times = done.map((a) => a.forensics?.timings_ms?.total).filter((t): t is number => typeof t === "number")
  const avg = (xs: number[]) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : null)

  const byDay: Record<string, { total: number; synthetic: number }> = {}
  for (const a of done) {
    const d = a.uploadedAt.slice(0, 10)
    byDay[d] ??= { total: 0, synthetic: 0 }
    byDay[d].total++
    if (a.authenticity!.prediction === "synthetic") byDay[d].synthetic++
  }

  return NextResponse.json({
    total: all.length,
    completed: done.length,
    failed: all.filter((a) => a.analysisStatus === "failed").length,
    predictions: { real: count("real"), synthetic: count("synthetic"), uncertain: count("uncertain") },
    mediaTypes: {
      image: done.filter((a) => a.forensics?.media_type === "image").length,
      video: done.filter((a) => a.forensics?.media_type === "video").length,
    },
    avgConfidence: avg(done.map((a) => a.authenticity!.confidence)),
    avgProcessingMs: avg(times),
    metadataAiSignatures: done.filter((a) => a.forensics?.scores?.metadata_ai_signature).length,
    facesAnalysed: done.reduce((s, a) => s + (a.forensics?.faces?.length ?? 0), 0),
    byDay: Object.entries(byDay)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, v]) => ({ date, ...v })),
  })
}
