"use client"

import { useState, useRef, useEffect } from "react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Slider } from "@/components/ui/slider"
import { Switch } from "@/components/ui/switch"
import { Badge } from "@/components/ui/badge"
import { Eye, Download, RotateCcw, ZoomIn, ZoomOut } from "lucide-react"

interface HeatmapViewerProps {
  imageUrl: string
  heatmapData: number[][]
  fileName: string
  prediction: "real" | "synthetic" | "uncertain"
  confidence: number
}

export function HeatmapViewer({ imageUrl, heatmapData, fileName, prediction, confidence }: HeatmapViewerProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [showHeatmap, setShowHeatmap] = useState(true)
  const [opacity, setOpacity] = useState([0.6])
  const [zoom, setZoom] = useState(1)
  const [imageLoaded, setImageLoaded] = useState(false)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || !imageLoaded) return

    const ctx = canvas.getContext("2d")
    if (!ctx) return

    const img = new Image()
    img.crossOrigin = "anonymous"
    img.onload = () => {
      // Set canvas size to match image
      canvas.width = img.width
      canvas.height = img.height

      // Clear canvas
      ctx.clearRect(0, 0, canvas.width, canvas.height)

      // Draw original image
      ctx.drawImage(img, 0, 0)

      // Draw heatmap overlay if enabled
      if (showHeatmap && heatmapData.length > 0) {
        drawHeatmap(ctx, heatmapData, canvas.width, canvas.height, opacity[0])
      }
    }
    img.src = imageUrl
  }, [imageUrl, heatmapData, showHeatmap, opacity, imageLoaded])

  /** Jet-style colormap: blue (low) -> green -> yellow -> red (high). */
  const jet = (v: number): [number, number, number] => {
    const c = (x: number) => Math.round(255 * Math.min(1, Math.max(0, x)))
    return [c(1.5 - Math.abs(4 * v - 3)), c(1.5 - Math.abs(4 * v - 2)), c(1.5 - Math.abs(4 * v - 1))]
  }

  const drawHeatmap = (
    ctx: CanvasRenderingContext2D,
    data: number[][],
    width: number,
    height: number,
    alpha: number,
  ) => {
    // Paint the coarse grid (e.g. 32x32) into a small canvas, then let the browser
    // upscale it with bilinear smoothing so the overlay looks like a continuous map.
    const gh = data.length
    const gw = data[0].length
    const small = document.createElement("canvas")
    small.width = gw
    small.height = gh
    const sctx = small.getContext("2d")
    if (!sctx) return
    const img = sctx.createImageData(gw, gh)
    for (let y = 0; y < gh; y++) {
      for (let x = 0; x < gw; x++) {
        const v = Math.min(1, Math.max(0, data[y][x]))
        const [r, g, b] = jet(v)
        const i = (y * gw + x) * 4
        img.data[i] = r
        img.data[i + 1] = g
        img.data[i + 2] = b
        img.data[i + 3] = Math.round(255 * alpha * (0.25 + 0.75 * v))
      }
    }
    sctx.putImageData(img, 0, 0)
    ctx.imageSmoothingEnabled = true
    ctx.imageSmoothingQuality = "high"
    ctx.drawImage(small, 0, 0, width, height)
  }

  const handleImageLoad = () => {
    setImageLoaded(true)
  }

  const downloadHeatmap = () => {
    const canvas = canvasRef.current
    if (!canvas) return

    const link = document.createElement("a")
    link.download = `${fileName}_heatmap.png`
    link.href = canvas.toDataURL()
    link.click()
  }

  const resetView = () => {
    setZoom(1)
    setOpacity([0.6])
    setShowHeatmap(true)
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center justify-between text-foreground">
            <div className="flex items-center">
              <Eye className="mr-2 h-5 w-5 text-accent" />
              Heatmap Visualization
            </div>
            <Badge
              variant={prediction === "synthetic" ? "destructive" : "default"}
              className={
                prediction === "real"
                  ? "bg-green-500/20 text-green-500 border-green-500/30"
                  : prediction === "uncertain"
                    ? "bg-yellow-500/20 text-yellow-500 border-yellow-500/30"
                    : ""
              }
            >
              {prediction === "real" ? "AUTHENTIC" : prediction === "uncertain" ? "INCONCLUSIVE" : "SYNTHETIC"} ({Math.round(confidence * 100)}%)
            </Badge>
          </CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-muted-foreground">
            Warm (red/yellow) regions contributed most to the score; cool (blue) regions contributed least. The map
            explains where the evidence came from - read it together with the verdict, not on its own.
          </p>
        </CardContent>
      </Card>

      {/* Controls */}
      <Card>
        <CardContent className="pt-6">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4 items-center">
            <div className="flex items-center space-x-2">
              <Switch checked={showHeatmap} onCheckedChange={setShowHeatmap} />
              <label className="text-sm font-medium text-foreground">Show Heatmap</label>
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium text-foreground">Opacity</label>
              <Slider
                value={opacity}
                onValueChange={setOpacity}
                max={1}
                min={0.1}
                step={0.1}
                className="w-full"
                disabled={!showHeatmap}
              />
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium text-foreground">Zoom</label>
              <div className="flex items-center space-x-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setZoom(Math.max(0.5, zoom - 0.25))}
                  disabled={zoom <= 0.5}
                >
                  <ZoomOut className="h-4 w-4" />
                </Button>
                <span className="text-sm text-muted-foreground min-w-12 text-center">{zoom}x</span>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setZoom(Math.min(3, zoom + 0.25))}
                  disabled={zoom >= 3}
                >
                  <ZoomIn className="h-4 w-4" />
                </Button>
              </div>
            </div>
            <div className="flex space-x-2">
              <Button variant="outline" size="sm" onClick={resetView}>
                <RotateCcw className="h-4 w-4 mr-2" />
                Reset
              </Button>
              <Button variant="outline" size="sm" onClick={downloadHeatmap}>
                <Download className="h-4 w-4 mr-2" />
                Save
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Heatmap Display */}
      <Card>
        <CardContent className="pt-6">
          <div className="relative overflow-auto max-h-[70vh] border border-border rounded-lg">
            <div style={{ transform: `scale(${zoom})`, transformOrigin: "top left" }}>
              <canvas
                ref={canvasRef}
                className="mx-auto max-w-full h-auto"
                style={{ display: imageLoaded ? "block" : "none" }}
              />
              <img
                src={imageUrl || "/placeholder.svg"}
                alt={fileName}
                onLoad={handleImageLoad}
                style={{ display: "none" }}
                crossOrigin="anonymous"
              />
              {!imageLoaded && (
                <div className="flex items-center justify-center h-64 bg-muted">
                  <div className="text-center">
                    <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary mx-auto mb-2" />
                    <p className="text-muted-foreground">Loading image...</p>
                  </div>
                </div>
              )}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Legend */}
      <Card>
        <CardHeader>
          <CardTitle className="text-foreground">Heatmap Legend</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="flex items-center space-x-3">
              <div className="w-4 h-4 bg-blue-500 rounded" />
              <span className="text-sm text-foreground">Low contribution</span>
            </div>
            <div className="flex items-center space-x-3">
              <div className="w-4 h-4 bg-green-400 rounded" />
              <span className="text-sm text-foreground">Medium contribution</span>
            </div>
            <div className="flex items-center space-x-3">
              <div className="w-4 h-4 bg-red-500 rounded" />
              <span className="text-sm text-foreground">High contribution</span>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
