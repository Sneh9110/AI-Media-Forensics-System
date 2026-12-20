import Link from "next/link"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { PageShell } from "@/components/page-shell"

const STAGES = [
  {
    title: "1 · Decode & metadata",
    body: "The file is decoded to real pixels (Pillow / OpenCV). EXIF camera fields, editing-software tags and AI-generator signatures (Stable Diffusion parameters, Midjourney, DALL·E, C2PA claims) are extracted, and the JPEG quality is estimated from the quantisation table.",
  },
  {
    title: "2 · ForensicNet (deep learning)",
    body: "An ImageNet-pretrained EfficientNet-B0 fine-tuned on ~60k real vs AI-generated images (Stable Diffusion, Midjourney, DALL·E). A second branch reads the azimuthally-averaged FFT spectrum, where generator up-sampling leaves periodic traces. The image is tiled into up to 9 native-resolution 224×224 crops so high-frequency evidence is not destroyed by resizing; tile probabilities are averaged and calibrated with temperature scaling.",
  },
  {
    title: "3 · FaceNet-DF (faces)",
    body: "Faces are located with OpenCV's Haar cascade, cropped with a 30% margin and scored by a second EfficientNet-B0 + FFT model fine-tuned on 140k real (FFHQ) vs StyleGAN-generated faces.",
  },
  {
    title: "4 · Signal-level forensics",
    body: "Error Level Analysis (re-compression differences), a sensor-noise residual (image minus non-local-means denoised image, PRNU-style) and its block-wise consistency, and FFT spectral-peak counting. These are deterministic and reported as supporting evidence.",
  },
  {
    title: "5 · Decision",
    body: "P(synthetic) = max(image model, face model): media is flagged if either the whole image or any face looks generated. An AI-generator tag in metadata is treated as decisive. Probabilities between 0.40 and 0.60 are reported as inconclusive instead of forcing a guess.",
  },
  {
    title: "6 · Explainability",
    body: "Grad-CAM on the last EfficientNet block shows which regions pushed the model towards ‘AI-generated’. When no model is loaded, the ELA map is shown instead.",
  },
  {
    title: "Video",
    body: "16 frames are sampled evenly; each is scored by the image and face models and the video score is the mean frame score (the most and least suspicious frames are reported too).",
  },
]

export default function MethodologyPage() {
  return (
    <PageShell title="How the detection works" subtitle="Models, datasets and decision rules used by the engine">
      <div className="space-y-4">
        {STAGES.map((s) => (
          <Card key={s.title}>
            <CardHeader>
              <CardTitle className="text-foreground">{s.title}</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-sm leading-relaxed text-muted-foreground">{s.body}</p>
            </CardContent>
          </Card>
        ))}
        <Card>
          <CardHeader>
            <CardTitle className="text-foreground">Limitations</CardTitle>
            <CardDescription>What this system cannot promise</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2 text-sm text-muted-foreground">
            <p>Detectors generalise imperfectly to generators they were not trained on; accuracy on brand-new models will be lower than the held-out test score.</p>
            <p>Heavy compression, resizing and screenshots weaken the forensic traces (the training report includes JPEG-75 and 50%-resize robustness tests).</p>
            <p>FaceNet-DF is trained on fully synthetic GAN faces; face-swap video deepfakes are only partially covered.</p>
            <p>A verdict is evidence to support human review, not proof.</p>
          </CardContent>
        </Card>
        <Link href="/upload">
          <Button>Analyse a file</Button>
        </Link>
      </div>
    </PageShell>
  )
}
