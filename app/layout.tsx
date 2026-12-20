import type React from "react"
import type { Metadata } from "next"
import { Suspense } from "react"
import "@fontsource-variable/archivo/wdth.css"
import "@fontsource-variable/jetbrains-mono"
import "./globals.css"

export const metadata: Metadata = {
  title: "AI Media Forensics: check if an image or video is AI-generated",
  description:
    "Upload an image or video. Two trained neural networks and four signal tests return a verdict, a Grad-CAM heatmap and the evidence behind it.",
}

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body className="min-h-screen font-sans">
        <Suspense fallback={null}>{children}</Suspense>
      </body>
    </html>
  )
}
