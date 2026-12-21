import { promises as fs } from "fs"
import path from "path"
import { NextResponse } from "next/server"
import { DATA_DIR, getDatabase } from "@/lib/database"

export const dynamic = "force-dynamic"

/** Serves the stored copy of an analysed upload (used for the heatmap overlay). */
export async function GET(_req: Request, { params }: { params: { id: string } }) {
  const db = await getDatabase()
  const analysis = await db.getAnalysisById(params.id)
  if (!analysis?.mediaPath) return NextResponse.json({ error: "Media not found" }, { status: 404 })

  const full = path.resolve(DATA_DIR, analysis.mediaPath)
  if (!full.startsWith(path.resolve(DATA_DIR))) return NextResponse.json({ error: "Invalid path" }, { status: 400 })
  try {
    const buf = await fs.readFile(full)
    return new NextResponse(new Uint8Array(buf), {
      headers: { "Content-Type": analysis.fileType || "application/octet-stream", "Cache-Control": "private, max-age=3600" },
    })
  } catch {
    return NextResponse.json({ error: "Media file missing" }, { status: 404 })
  }
}
