import { promises as fs } from "fs"
import path from "path"
import { NextResponse } from "next/server"
import { DATA_DIR, getDatabase } from "@/lib/database"

export const dynamic = "force-dynamic"

export async function GET(_req: Request, { params }: { params: { id: string } }) {
  const db = await getDatabase()
  const analysis = await db.getAnalysisById(params.id)
  if (!analysis) return NextResponse.json({ error: "Analysis not found" }, { status: 404 })
  return NextResponse.json(analysis)
}

export async function DELETE(_req: Request, { params }: { params: { id: string } }) {
  const db = await getDatabase()
  const analysis = await db.getAnalysisById(params.id)
  if (analysis?.mediaPath) {
    const full = path.resolve(DATA_DIR, analysis.mediaPath)
    if (full.startsWith(path.resolve(DATA_DIR))) await fs.rm(full, { force: true })
  }
  const ok = await db.deleteAnalysis(params.id)
  return NextResponse.json({ deleted: ok }, { status: ok ? 200 : 404 })
}
