import Link from "next/link"
import { ExhibitPlate } from "@/components/exhibit-plate"
import { HeroUploader } from "@/components/hero-uploader"
import { SiteFooter, SiteHeader } from "@/components/site-header"

const CHECKS = [
  {
    name: "ForensicNet",
    looks: "Whole image: textures, edges and colour statistics typical of Stable Diffusion, Midjourney and DALL·E.",
    how: "EfficientNet-B0 fine-tuned on 60k real and generated images, plus a frequency branch. 94.4% accuracy on 12,000 held-out test images.",
  },
  {
    name: "FaceNet-DF",
    looks: "Each face: GAN-generated faces that look real at a glance.",
    how: "Faces are located, cropped and scored by a second network trained on 140k real and StyleGAN faces. 99.5% accuracy on 20,000 held-out faces.",
  },
  {
    name: "Frequency peaks",
    looks: "Periodic patterns left by up-sampling layers.",
    how: "2-D Fourier transform; isolated spikes are counted against the local background.",
  },
  {
    name: "Error level analysis",
    looks: "Regions that were pasted in or edited after the last save.",
    how: "The image is re-compressed and the error is compared block by block.",
  },
  {
    name: "Sensor noise",
    looks: "Missing or uneven camera noise.",
    how: "The noise residual (image minus a denoised copy) is measured across the frame.",
  },
  {
    name: "Metadata",
    looks: "Camera make and model, editing software, generator tags.",
    how: "EXIF and PNG text chunks are read; a generator signature such as Stable Diffusion parameters is decisive.",
  },
]

const STEPS = [
  ["Upload", "The file is hashed (MD5, SHA-256) and decoded to real pixels. Nothing is sent to third-party services."],
  ["Measure", "Both networks and the four signal checks run. Videos are sampled at 16 frames."],
  ["Decide", "The highest model probability wins. Between 40% and 60% the result is reported as inconclusive."],
  ["Explain", "Grad-CAM marks the regions that drove the score, next to every measurement behind it."],
]

export default function Home() {
  return (
    <div className="min-h-screen bg-paper">
      <SiteHeader />

      <main>
        <section className="mx-auto grid max-w-7xl gap-12 px-5 pb-16 pt-14 lg:grid-cols-12 lg:pt-20">
          <div className="lg:col-span-7">
            <h1 className="display max-w-[14ch] text-[clamp(2.75rem,7vw,5.25rem)] text-ink">
              Was this made by a camera or a generator?
            </h1>
            <p className="mt-6 max-w-xl text-lg leading-relaxed text-graphite">
              Upload an image or a video. Two trained neural networks and four signal tests return a verdict, a heatmap
              of the suspicious regions and every measurement behind it.
            </p>
            <div className="mt-8 max-w-2xl">
              <HeroUploader />
              <p className="mt-2 text-sm text-graphite">
                Many files at once? Use{" "}
                <Link href="/batch-processing" className="text-ink underline underline-offset-4">
                  batch analysis
                </Link>
                .
              </p>
            </div>
          </div>
          <div className="lg:col-span-5 lg:pt-2">
            <ExhibitPlate />
          </div>
        </section>

        <section className="border-y border-rule bg-sheet">
          <div className="mx-auto max-w-7xl px-5 py-16">
            <div className="grid gap-8 lg:grid-cols-12">
              <div className="lg:col-span-4">
                <h2 className="display text-4xl text-ink">Six checks on every file</h2>
                <p className="mt-4 max-w-sm text-graphite">
                  The networks give the verdict. The signal checks give independent evidence you can read for yourself.
                </p>
              </div>
              <div className="lg:col-span-8">
                <dl className="divide-y divide-rule border-y border-rule">
                  {CHECKS.map((c) => (
                    <div key={c.name} className="grid gap-1 py-5 md:grid-cols-[11rem_1fr_1fr] md:gap-6">
                      <dt className="font-semibold text-ink">{c.name}</dt>
                      <dd className="text-ink">{c.looks}</dd>
                      <dd className="text-sm text-graphite">{c.how}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-7xl px-5 py-16">
          <h2 className="display text-4xl text-ink">From upload to verdict</h2>
          <ol className="mt-10 grid gap-8 md:grid-cols-4">
            {STEPS.map(([t, d], i) => (
              <li key={t} className="border-t-2 border-ink pt-4">
                <span className="font-mono text-sm text-graphite">{i + 1}</span>
                <h3 className="display-md mt-1 text-2xl text-ink">{t}</h3>
                <p className="mt-2 text-sm leading-relaxed text-graphite">{d}</p>
              </li>
            ))}
          </ol>
        </section>

        <section className="mx-auto max-w-7xl px-5">
          <div className="grid gap-6 rounded-md border border-rule bg-sheet p-8 md:grid-cols-12">
            <h2 className="display text-3xl text-ink md:col-span-4">Read the verdict as evidence, not proof</h2>
            <ul className="space-y-2 text-graphite md:col-span-8">
              <li>Brand-new generators that were not in the training data are harder to catch.</li>
              <li>Old, scanned or very small real photos can be mistaken for AI images.</li>
              <li>Heavy compression, screenshots and social-media re-uploads weaken every forensic trace.</li>
              <li>Face swaps in video are only partly covered; the face model was trained on fully generated faces.</li>
              <li>
                Accuracy figures come from held-out test sets and are shown on the{" "}
                <Link href="/system-status" className="text-ink underline underline-offset-4">
                  system status
                </Link>{" "}
                page.
              </li>
            </ul>
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  )
}
