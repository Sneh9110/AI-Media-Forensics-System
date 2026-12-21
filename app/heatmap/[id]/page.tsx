import { redirect } from "next/navigation"

/** The heatmap is now part of the analysis report. */
export default function HeatmapPage({ params }: { params: { id: string } }) {
  redirect(`/analysis/${params.id}`)
}
