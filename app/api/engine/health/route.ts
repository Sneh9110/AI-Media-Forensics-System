import { NextResponse } from "next/server"
import { ENGINE_URL, engineHealth } from "@/lib/forensics-engine"

export const dynamic = "force-dynamic"

export async function GET() {
  const h = await engineHealth()
  return NextResponse.json({ engineUrl: ENGINE_URL, ...h }, { status: h.ok ? 200 : 503 })
}
