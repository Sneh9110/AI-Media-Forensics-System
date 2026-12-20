"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { useEffect, useState } from "react"

const NAV = [
  { href: "/", label: "Analyze" },
  { href: "/dashboard", label: "History" },
  { href: "/batch-processing", label: "Batch" },
  { href: "/analytics", label: "Analytics" },
  { href: "/forensic-analysis", label: "Method" },
]

export function Logo({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" aria-hidden className={className}>
      <rect x="3" y="3" width="26" height="26" rx="3" fill="none" stroke="currentColor" strokeWidth="2" />
      <path d="M3 11h26M11 3v26" stroke="currentColor" strokeWidth="1" opacity=".35" />
      <circle cx="19" cy="19" r="5" fill="none" stroke="currentColor" strokeWidth="2.2" />
      <path d="M22.6 22.6l4 4" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
    </svg>
  )
}

/** Engine status dot: green when the Python engine answers, grey otherwise. */
function EngineDot() {
  const [state, setState] = useState<"unknown" | "up" | "down" | "nomodel">("unknown")
  useEffect(() => {
    fetch("/api/engine/health", { cache: "no-store" })
      .then((r) => r.json())
      .then((h) => {
        if (!h.ok) return setState("down")
        const m = h.data?.models ?? {}
        setState(m.image?.available || m.face?.available ? "up" : "nomodel")
      })
      .catch(() => setState("down"))
  }, [])
  const label = {
    unknown: "Checking engine",
    up: "Engine online",
    nomodel: "Engine online, no trained model",
    down: "Engine offline",
  }[state]
  const color = { unknown: "bg-rule-strong", up: "bg-authentic", nomodel: "bg-uncertain", down: "bg-synthetic" }[state]
  return (
    <Link href="/system-status" className="flex items-center gap-2 text-sm text-graphite hover:text-ink" title={label}>
      <span className={`h-2 w-2 rounded-full ${color}`} />
      <span className="hidden lg:inline">{label}</span>
    </Link>
  )
}

export function SiteHeader() {
  const pathname = usePathname()
  const active = (href: string) => (href === "/" ? pathname === "/" || pathname === "/upload" : pathname.startsWith(href))

  return (
    <header className="border-b border-rule bg-sheet/90 backdrop-blur supports-[backdrop-filter]:bg-sheet/75 sticky top-0 z-40">
      <div className="mx-auto flex h-14 max-w-7xl items-center gap-6 px-5">
        <Link href="/" className="flex items-center gap-2.5 text-ink">
          <Logo className="h-6 w-6" />
          <span className="display-md text-[17px]">AI Media Forensics</span>
        </Link>
        <nav className="ml-2 hidden items-center gap-1 md:flex" aria-label="Main">
          {NAV.map((n) => (
            <Link
              key={n.href}
              href={n.href}
              className={`rounded px-3 py-1.5 text-sm transition-colors ${
                active(n.href) ? "bg-ink text-white" : "text-graphite hover:bg-muted hover:text-ink"
              }`}
            >
              {n.label}
            </Link>
          ))}
        </nav>
        <div className="ml-auto">
          <EngineDot />
        </div>
      </div>
      <nav className="flex gap-1 overflow-x-auto border-t border-rule px-3 py-1.5 md:hidden" aria-label="Main mobile">
        {NAV.map((n) => (
          <Link
            key={n.href}
            href={n.href}
            className={`shrink-0 rounded px-3 py-1 text-sm ${active(n.href) ? "bg-ink text-white" : "text-graphite"}`}
          >
            {n.label}
          </Link>
        ))}
      </nav>
    </header>
  )
}

export function SiteFooter() {
  return (
    <footer className="mt-24 border-t border-rule">
      <div className="mx-auto flex max-w-7xl flex-col gap-2 px-5 py-8 text-sm text-graphite md:flex-row md:justify-between">
        <span>AI Media Forensics, an open-source project by Sneh Brahmbhatt</span>
        <span className="flex gap-5">
          <Link href="/forensic-analysis" className="hover:text-ink">How it works</Link>
          <Link href="/system-status" className="hover:text-ink">System status</Link>
          <a href="https://github.com/Sneh9110/AI-Media-Forensics-System" className="hover:text-ink">Source code</a>
        </span>
      </div>
    </footer>
  )
}
