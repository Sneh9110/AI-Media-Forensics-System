"use client"

import { useEffect, useState } from "react"
import { RefreshCw } from "lucide-react"
import { PageShell } from "@/components/page-shell"

const pct = (v?: number | null) => (v === null || v === undefined ? "n/a" : `${(Math.round(v * 1000) / 10).toFixed(1)}%`)

function Spec({ rows }: { rows: [string, React.ReactNode][] }) {
  return (
    <dl className="divide-y divide-rule">
      {rows.map(([k, v]) => (
        <div key={k} className="grid gap-1 py-3 sm:grid-cols-[13rem_1fr] sm:gap-6">
          <dt className="text-sm text-graphite">{k}</dt>
          <dd className="text-ink">{v}</dd>
        </div>
      ))}
    </dl>
  )
}

function Status({ ok, label }: { ok: boolean | "warn"; label: string }) {
  const color = ok === true ? "bg-authentic" : ok === "warn" ? "bg-uncertain" : "bg-synthetic"
  return (
    <span className="inline-flex items-center gap-2 font-semibold">
      <span className={`h-2.5 w-2.5 rounded-full ${color}`} />
      {label}
    </span>
  )
}

export default function SystemStatusPage() {
  const [h, setH] = useState<any>(null)
  const [loading, setLoading] = useState(true)

  const load = async () => {
    setLoading(true)
    try {
      const r = await fetch("/api/engine/health", { cache: "no-store" })
      setH(await r.json())
    } catch (e) {
      setH({ ok: false, error: (e as Error).message })
    }
    setLoading(false)
  }
  useEffect(() => {
    load()
  }, [])

  const models = (h?.data?.models ?? {}) as Record<string, any>
  const NAMES: Record<string, string> = { image: "Image model (ForensicNet)", face: "Face model (FaceNet-DF)" }

  return (
    <PageShell
      title="System status"
      subtitle="Whether the detection engine is running and which trained models it has loaded."
      actions={
        <button
          onClick={load}
          disabled={loading}
          className="inline-flex items-center gap-2 rounded-md border border-rule bg-sheet px-3 py-1.5 text-sm text-ink hover:border-ink"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} /> Check again
        </button>
      }
    >
      {!h ? (
        <p className="text-graphite">Checking the engine</p>
      ) : (
        <div className="space-y-8">
          <section className="sheet p-6">
            <h2 className="display-md text-xl text-ink">Detection engine</h2>
            <Spec
              rows={[
                ["Status", <Status key="s" ok={!!h.ok} label={h.ok ? "Running" : "Not reachable"} />],
                ["Address", <span key="a" className="font-mono text-sm">{h.engineUrl ?? "n/a"}</span>],
                ...(h.ok
                  ? ([["Version", h.data.engine_version]] as [string, React.ReactNode][])
                  : ([
                      [
                        "How to start it",
                        <code key="c" className="font-mono text-sm">
                          cd forensics-engine && uvicorn app:app --port 8000
                        </code>,
                      ],
                    ] as [string, React.ReactNode][])),
              ]}
            />
          </section>

          {Object.entries(models).map(([key, m]) => {
            const t = m.training_metrics ?? {}
            const trained = m.available && t.test_accuracy !== undefined
            return (
              <section key={key} className="sheet p-6">
                <h2 className="display-md text-xl text-ink">{NAMES[key] ?? key}</h2>
                <Spec
                  rows={[
                    [
                      "Status",
                      <Status
                        key="s"
                        ok={m.available ? true : "warn"}
                        label={m.available ? "Loaded" : "Not loaded: add trained weights"}
                      />,
                    ],
                    ["Architecture", m.architecture],
                    ["Weights file", <span key="w" className="font-mono text-sm">{m.weights}</span>],
                    ...(m.available
                      ? ([
                          ["Runs on", m.device === "cuda" ? "GPU" : "CPU"],
                          ["Calibration temperature", <span key="t" className="font-mono">{Number(m.temperature).toFixed(3)}</span>],
                        ] as [string, React.ReactNode][])
                      : []),
                    ...(trained
                      ? ([
                          ["Training data", `${t.dataset} (${t.split_sizes?.train ?? "?"} train, ${t.split_sizes?.test ?? "?"} test images)`],
                          [
                            "Held-out test results",
                            <span key="r" className="font-mono text-sm">
                              accuracy {pct(t.test_accuracy)}, ROC-AUC {t.test_roc_auc ?? "n/a"}, F1 {t.test_f1 ?? "n/a"}
                            </span>,
                          ],
                          ["Trained", t.trained_at ?? "n/a"],
                        ] as [string, React.ReactNode][])
                      : []),
                    ...(m.error ? ([["Message", <span key="e" className="text-sm text-graphite">{m.error}</span>]] as [string, React.ReactNode][]) : []),
                  ]}
                />
              </section>
            )
          })}
        </div>
      )}
    </PageShell>
  )
}
