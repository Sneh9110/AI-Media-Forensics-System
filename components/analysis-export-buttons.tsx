"use client"

import { Download, FileJson, FileText } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import type { AnalysisResult } from "@/lib/database"

function download(content: string, name: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }))
  const a = document.createElement("a")
  a.href = url
  a.download = name
  a.click()
  URL.revokeObjectURL(url)
}

/** Exports the real engine report (no synthetic numbers). */
export function AnalysisExportButtons({ analysis }: { analysis: AnalysisResult }) {
  const base = analysis.fileName.replace(/\.[^/.]+$/, "") + `_forensics_${analysis.id.slice(0, 8)}`
  const r = (analysis.forensics ?? {}) as Record<string, any>

  const exportJSON = () => {
    const { forensics, ...rest } = analysis
    download(JSON.stringify({ analysis: rest, report: forensics }, null, 2), `${base}.json`, "application/json")
  }

  const exportCSV = () => {
    const rows: [string, unknown][] = [
      ["analysis_id", analysis.id],
      ["file_name", analysis.fileName],
      ["uploaded_at", analysis.uploadedAt],
      ["prediction", analysis.authenticity?.prediction],
      ["confidence", analysis.authenticity?.confidence],
      ["synthetic_probability", r.synthetic_probability],
      ...Object.entries(r.scores ?? {}).map(([k, v]) => [`score_${k}`, v] as [string, unknown]),
      ["md5", analysis.metadata.md5],
      ["sha256", analysis.metadata.sha256],
      ["engine_version", r.engine_version],
      ["processing_ms", r.timings_ms?.total],
      ["evidence", (r.evidence ?? []).join(" | ")],
    ]
    const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`
    download(["field,value", ...rows.map(([k, v]) => `${esc(k)},${esc(v)}`)].join("\n"), `${base}.csv`, "text/csv")
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size="sm" className="gap-2 bg-sheet">
          <Download className="h-4 w-4" /> Export
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-44">
        <DropdownMenuItem onClick={exportJSON} className="cursor-pointer gap-2">
          <FileJson className="h-4 w-4" /> Full report (JSON)
        </DropdownMenuItem>
        <DropdownMenuItem onClick={exportCSV} className="cursor-pointer gap-2">
          <FileText className="h-4 w-4" /> Summary (CSV)
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
