"use client"

import { useCallback, useEffect, useState } from "react"
import Link from "next/link"
import { useParams } from "next/navigation"
import { Loader2 } from "lucide-react"
import { AnalysisExportButtons } from "@/components/analysis-export-buttons"
import { ForensicsDetails, VerdictPanel } from "@/components/forensics-report"
import { MediaInspector } from "@/components/media-inspector"
import { SiteFooter, SiteHeader } from "@/components/site-header"
import type { AnalysisResult } from "@/lib/database"

export default function AnalysisPage() {
  const { id } = useParams() as { id: string }
  const [a, setA] = useState<AnalysisResult | null>(null)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    const res = await fetch(`/api/analyses/${id}`, { cache: "no-store" })
    if (!res.ok) {
      setError(res.status === 404 ? "This analysis does not exist or was deleted." : `Could not load the analysis (${res.status}).`)
      return
    }
    setA(await res.json())
  }, [id])

  useEffect(() => {
    load()
  }, [load])

  // keep polling while the engine is still working
  useEffect(() => {
    if (!a || (a.analysisStatus !== "processing" && a.analysisStatus !== "pending")) return
    const t = setTimeout(load, 1500)
    return () => clearTimeout(t)
  }, [a, load])

  const r = a?.forensics as Record<string, any> | undefined
  const date = a ? new Date(a.uploadedAt).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }) : ""

  return (
    <div className="min-h-screen bg-paper">
      <SiteHeader />
      <main className="mx-auto max-w-7xl px-5 pt-8">
        {error ? (
          <Empty title="Analysis not found" body={error} />
        ) : !a ? (
          <p className="flex items-center gap-2 py-24 text-graphite">
            <Loader2 className="h-4 w-4 animate-spin" /> Loading the report
          </p>
        ) : a.analysisStatus === "failed" ? (
          <Empty title="The analysis failed" body={a.error ?? "The engine could not process this file."} />
        ) : a.analysisStatus !== "completed" || !a.authenticity || !r ? (
          <p className="flex items-center gap-2 py-24 text-graphite">
            <Loader2 className="h-4 w-4 animate-spin" /> Analysing {a.fileName}
          </p>
        ) : (
          <>
            <div className="flex flex-wrap items-end justify-between gap-4 border-b border-rule pb-5">
              <div className="min-w-0">
                <p className="text-sm text-graphite">
                  {r.media_type === "video" ? "Video" : "Image"} report, {date}
                </p>
                <h1 className="display mt-1 truncate text-3xl text-ink md:text-4xl">{a.fileName}</h1>
              </div>
              <div className="flex gap-2">
                <AnalysisExportButtons analysis={a} />
                <Link href="/" className="rounded-md bg-ink px-3 py-1.5 text-sm text-white hover:bg-ink/90">
                  Analyse another file
                </Link>
              </div>
            </div>

            <div className="mt-8 grid gap-10 lg:grid-cols-12">
              {/* on small screens the verdict comes before the image */}
              <div className="lg:hidden">
                <VerdictPanel analysis={a} />
              </div>
              <div className="lg:col-span-7">
                <div className="lg:sticky lg:top-20">
                <MediaInspector
                  src={`/api/media/${a.id}`}
                  isVideo={a.fileType.startsWith("video/")}
                  alt={a.fileName}
                  grid={a.heatmapData}
                  heatmapSource={a.heatmapSource}
                  faces={r.faces ?? []}
                />
                </div>
              </div>
              <div className="space-y-10 lg:col-span-5">
                <div className="hidden lg:block">
                  <VerdictPanel analysis={a} />
                </div>
                <ForensicsDetails analysis={a} />
              </div>
            </div>
          </>
        )}
      </main>
      <SiteFooter />
    </div>
  )
}

function Empty({ title, body }: { title: string; body: string }) {
  return (
    <div className="py-24">
      <h1 className="display text-4xl text-ink">{title}</h1>
      <p className="mt-3 max-w-xl text-graphite">{body}</p>
      <Link href="/" className="mt-6 inline-block rounded-md bg-ink px-4 py-2 text-sm text-white">
        Analyse a file
      </Link>
    </div>
  )
}
