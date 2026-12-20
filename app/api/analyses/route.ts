import { NextResponse } from "next/server"
import { getDatabase } from "@/lib/database"

export const dynamic = "force-dynamic"

/** GET /api/analyses - history list (newest first, heavy report fields stripped). */
export async function GET() {
  const db = await getDatabase()
  const all = await db.getAllAnalyses()
  const list = all
    .slice()
    .sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt))
    .map(({ forensics, heatmapData, ...a }) => ({
      ...a,
      mediaType: forensics?.media_type,
      processingMs: forensics?.timings_ms?.total,
    }))
  return NextResponse.json(list)
}
