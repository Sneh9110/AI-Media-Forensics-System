"use client"

import { useEffect, useState } from "react"
import { CheckCircle2, RefreshCw, XCircle } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { PageShell } from "@/components/page-shell"

export default function SystemStatusPage() {
  const [h, setH] = useState<any>(null)
  const [loading, setLoading] = useState(true)

  const load = async () => {
    setLoading(true)
    const r = await fetch("/api/engine/health", { cache: "no-store" })
    setH(await r.json())
    setLoading(false)
  }
  useEffect(() => {
    load()
  }, [])

  const models = h?.data?.models ?? {}

  return (
    <PageShell
      title="System Status"
      subtitle="Forensics engine and model availability"
      actions={
        <Button variant="outline" size="sm" onClick={load} disabled={loading}>
          <RefreshCw className={`mr-2 h-4 w-4 ${loading ? "animate-spin" : ""}`} /> Refresh
        </Button>
      }
    >
      {!h ? (
        <p className="text-muted-foreground">Checking…</p>
      ) : (
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-foreground">
                {h.ok ? <CheckCircle2 className="h-5 w-5 text-green-500" /> : <XCircle className="h-5 w-5 text-red-500" />}
                Forensics engine
              </CardTitle>
              <CardDescription>{h.engineUrl}</CardDescription>
            </CardHeader>
            <CardContent className="text-sm text-foreground">
              {h.ok ? (
                <>Online · engine v{h.data.engine_version}</>
              ) : (
                <>
                  Offline ({h.error}). Start it with{" "}
                  <code className="rounded bg-muted px-1">cd forensics-engine && uvicorn app:app --port 8000</code>
                </>
              )}
            </CardContent>
          </Card>

          {Object.entries(models).map(([key, m]: [string, any]) => (
            <Card key={key}>
              <CardHeader>
                <CardTitle className="flex items-center justify-between text-foreground">
                  <span className="capitalize">{key} model</span>
                  <Badge className={m.available ? "bg-green-500/15 text-green-500" : "bg-yellow-500/15 text-yellow-500"}>
                    {m.available ? "loaded" : "not trained / not loaded"}
                  </Badge>
                </CardTitle>
                <CardDescription>{m.architecture}</CardDescription>
              </CardHeader>
              <CardContent className="space-y-1 text-sm text-foreground">
                <div>Weights: <code>{m.weights}</code> on {m.device}</div>
                {m.available && <div>Calibration temperature: {Number(m.temperature).toFixed(3)}</div>}
                {m.training_metrics && Object.keys(m.training_metrics).length > 0 && (
                  <div>
                    Held-out test ({m.training_metrics.dataset}): accuracy{" "}
                    {Math.round((m.training_metrics.test_accuracy ?? 0) * 100)}%, ROC-AUC {m.training_metrics.test_roc_auc}, F1{" "}
                    {m.training_metrics.test_f1}
                  </div>
                )}
                {m.error && <div className="text-muted-foreground">{m.error}</div>}
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </PageShell>
  )
}
