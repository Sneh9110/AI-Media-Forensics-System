import { Shield, Zap, Eye, Users } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import Link from "next/link"

export default function HomePage() {
  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <header className="border-b border-border bg-card/50 backdrop-blur-sm">
        <div className="container mx-auto px-4 py-4 flex items-center justify-between">
          <div className="flex items-center space-x-2">
            <Shield className="h-8 w-8 text-primary" />
            <h1 className="text-2xl font-bold text-foreground">AI Media Forensics</h1>
          </div>
          <nav className="flex items-center space-x-4">
            <Link href="/upload">
              <Button variant="outline">Upload & Analyze</Button>
            </Link>
            <Link href="/dashboard">
              <Button>Dashboard</Button>
            </Link>
          </nav>
        </div>
      </header>

      {/* Hero Section */}
      <section className="py-20 px-4">
        <div className="container mx-auto text-center">
          <div className="max-w-4xl mx-auto">
            <h2 className="text-5xl font-bold text-foreground mb-6 text-balance">
              Detect AI-Generated Media with <span className="text-primary">Advanced Forensics</span>
            </h2>
            <p className="text-xl text-muted-foreground mb-8 text-pretty">
              Deep learning and signal-level forensics to help journalists, researchers and reviewers check the authenticity of
              images and videos - with calibrated confidence and visual evidence.
            </p>
            <div className="flex flex-col sm:flex-row gap-4 justify-center">
              <Link href="/upload">
                <Button size="lg" className="pulse-glow">
                  <Zap className="mr-2 h-5 w-5" />
                  Start Analysis
                </Button>
              </Link>
              <Link href="/forensic-analysis">
                <Button size="lg" variant="outline">
                  <Eye className="mr-2 h-5 w-5" />
                  How it works
                </Button>
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* Features Grid */}
      <section className="py-16 px-4 bg-muted/30">
        <div className="container mx-auto">
          <h3 className="text-3xl font-bold text-center mb-12 text-foreground">Advanced Detection Capabilities</h3>
          <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
            <Card className="border-border bg-card/50 backdrop-blur-sm">
              <CardHeader>
                <CardTitle className="flex items-center text-foreground">
                  <Shield className="mr-2 h-5 w-5 text-primary" />
                  Multi-Modal Analysis
                </CardTitle>
              </CardHeader>
              <CardContent>
                <CardDescription>
                  Two fine-tuned EfficientNet-B0 networks (whole image + faces) with an FFT frequency branch, backed by
                  ELA, sensor-noise residual and metadata forensics.
                </CardDescription>
              </CardContent>
            </Card>

            <Card className="border-border bg-card/50 backdrop-blur-sm">
              <CardHeader>
                <CardTitle className="flex items-center text-foreground">
                  <Eye className="mr-2 h-5 w-5 text-accent" />
                  Heatmap Visualization
                </CardTitle>
              </CardHeader>
              <CardContent>
                <CardDescription>
                  Grad-CAM heatmaps from the trained model show which regions drove the AI-generated score, overlaid on
                  your original image.
                </CardDescription>
              </CardContent>
            </Card>

            <Card className="border-border bg-card/50 backdrop-blur-sm">
              <CardHeader>
                <CardTitle className="flex items-center text-foreground">
                  <Zap className="mr-2 h-5 w-5 text-chart-3" />
                  Real-Time Processing
                </CardTitle>
              </CardHeader>
              <CardContent>
                <CardDescription>
                  Images are analysed in seconds; every pipeline step is logged with its real timing for complete
                  transparency.
                </CardDescription>
              </CardContent>
            </Card>

            <Card className="border-border bg-card/50 backdrop-blur-sm">
              <CardHeader>
                <CardTitle className="flex items-center text-foreground">
                  <Users className="mr-2 h-5 w-5 text-chart-4" />
                  Exportable Reports
                </CardTitle>
              </CardHeader>
              <CardContent>
                <CardDescription>
                  Export the full engine report (scores, evidence, hashes, metadata) as JSON or CSV for documentation
                  and review.
                </CardDescription>
              </CardContent>
            </Card>

            <Card className="border-border bg-card/50 backdrop-blur-sm">
              <CardHeader>
                <CardTitle className="flex items-center text-foreground">
                  <Shield className="mr-2 h-5 w-5 text-chart-5" />
                  Integrity & Validation
                </CardTitle>
              </CardHeader>
              <CardContent>
                <CardDescription>
                  Files are validated by type and size, hashed (MD5 / SHA-256) for chain of custody, and decoded in an
                  isolated Python service.
                </CardDescription>
              </CardContent>
            </Card>

            <Card className="border-border bg-card/50 backdrop-blur-sm">
              <CardHeader>
                <CardTitle className="flex items-center text-foreground">
                  <Zap className="mr-2 h-5 w-5 text-primary" />
                  Multiple Formats
                </CardTitle>
              </CardHeader>
              <CardContent>
                <CardDescription>
                  Images (JPG, PNG, WebP) and videos (MP4, MOV, AVI, WebM); videos are scored frame-by-frame with the
                  image and face models.
                </CardDescription>
              </CardContent>
            </Card>
          </div>
        </div>
      </section>

      {/* CTA Section */}
      <section className="py-20 px-4">
        <div className="container mx-auto text-center">
          <div className="max-w-2xl mx-auto">
            <h3 className="text-3xl font-bold text-foreground mb-6">Ready to Verify Media Authenticity?</h3>
            <p className="text-lg text-muted-foreground mb-8">
              Upload an image or a video and get a verdict, a confidence score, a Grad-CAM heatmap and the forensic
              evidence behind it.
            </p>
            <Link href="/upload">
              <Button size="lg" className="pulse-glow">
                <Shield className="mr-2 h-5 w-5" />
                Start Your Analysis
              </Button>
            </Link>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-border bg-card/30 py-8 px-4">
        <div className="container mx-auto text-center">
          <p className="text-muted-foreground">
            © 2026 AI Media Forensics · Sneh Brahmbhatt · Open-source research project for detecting synthetic media.
          </p>
        </div>
      </footer>
    </div>
  )
}
