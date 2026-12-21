import Link from "next/link"
import { SiteFooter, SiteHeader } from "@/components/site-header"

const TOC = [
  ["pipeline", "The pipeline"],
  ["forensicnet", "ForensicNet"],
  ["facenet", "FaceNet-DF"],
  ["signals", "Signal checks"],
  ["decision", "The decision rule"],
  ["training", "Training and evaluation"],
  ["limits", "Limitations"],
]

function H2({ id, children }: { id: string; children: React.ReactNode }) {
  return (
    <h2 id={id} className="display mt-14 scroll-mt-24 text-3xl text-ink first:mt-0">
      {children}
    </h2>
  )
}

const P = ({ children }: { children: React.ReactNode }) => (
  <p className="mt-4 max-w-[68ch] leading-relaxed text-ink/90">{children}</p>
)

export default function MethodPage() {
  return (
    <div className="min-h-screen bg-paper">
      <SiteHeader />
      <main className="mx-auto max-w-7xl px-5 pt-12">
        <div className="border-b border-rule pb-8">
          <h1 className="display text-5xl text-ink md:text-6xl">How the detection works</h1>
          <p className="mt-4 max-w-2xl text-lg text-graphite">
            The models, datasets and rules behind every verdict, written so you can judge how far to trust one.
          </p>
        </div>

        <div className="mt-10 grid gap-12 lg:grid-cols-12">
          <nav aria-label="On this page" className="lg:col-span-3">
            <ol className="space-y-2 text-sm lg:sticky lg:top-24">
              {TOC.map(([id, label]) => (
                <li key={id}>
                  <a href={`#${id}`} className="text-graphite hover:text-ink">
                    {label}
                  </a>
                </li>
              ))}
            </ol>
          </nav>

          <article className="lg:col-span-9">
            <H2 id="pipeline">The pipeline</H2>
            <P>
              Every upload is hashed (MD5 and SHA-256) and decoded to real pixels by a self-hosted Python service. Two
              neural networks and four deterministic checks then run on the same pixels. Nothing is sent to a
              third-party AI service. Videos are sampled at 16 evenly spaced frames, each scored like a still image.
            </P>

            <H2 id="forensicnet">ForensicNet: is the whole image generated?</H2>
            <P>
              An EfficientNet-B0, pretrained on ImageNet, fine-tuned to separate real photographs and art from images
              made by Stable Diffusion, Midjourney and DALL·E. A second branch reads the image&apos;s frequency
              spectrum, where the up-sampling layers of generators leave periodic traces. Both branches feed one
              classification head.
            </P>
            <P>
              Resizing an image smooths away exactly the fine detail the detector relies on, so the image is not
              shrunk to the network&apos;s input size. It is cut into up to nine 224 × 224 tiles at its own resolution,
              each tile is scored, and the scores are averaged.
            </P>

            <H2 id="facenet">FaceNet-DF: is a face generated?</H2>
            <P>
              Faces are found with OpenCV&apos;s face detector, cropped with a margin around the head and scored by a
              second network with the same architecture, trained on 70,000 real faces from FFHQ and 70,000 faces made
              by StyleGAN. A real photograph with one generated face pasted in is caught here even when the rest of the
              picture is authentic.
            </P>

            <H2 id="signals">Signal checks</H2>
            <dl className="mt-4 max-w-[68ch] divide-y divide-rule border-y border-rule">
              {[
                ["Error level analysis", "The image is re-saved as JPEG and compared with itself. Regions edited after the last save re-compress differently."],
                ["Sensor noise", "Cameras leave a fine, even noise pattern. The residual between the image and a denoised copy is measured block by block; generated images are often too smooth, spliced ones uneven."],
                ["Frequency peaks", "A 2-D Fourier transform exposes repeating patterns invisible in the picture. Isolated spikes are counted against their local background."],
                ["Metadata", "Camera make and model, editing software and generator tags are read from EXIF and PNG text. A Stable Diffusion parameters block, for example, settles the question."],
              ].map(([k, v]) => (
                <div key={k} className="grid gap-1 py-4 sm:grid-cols-[11rem_1fr] sm:gap-6">
                  <dt className="font-semibold text-ink">{k}</dt>
                  <dd className="text-ink/90">{v}</dd>
                </div>
              ))}
            </dl>

            <H2 id="decision">The decision rule</H2>
            <P>The probability of AI generation is the higher of the two network scores, so either one can raise a flag.</P>
            <div className="mt-6 max-w-[68ch] overflow-hidden rounded-md border border-rule bg-sheet">
              <div className="flex h-3">
                <div className="w-[40%] bg-authentic/70" />
                <div className="w-[20%] bg-uncertain/70" />
                <div className="w-[40%] bg-synthetic/70" />
              </div>
              <div className="grid grid-cols-[40%_20%_40%] text-sm">
                <div className="p-4">
                  <span className="font-semibold text-authentic">Likely authentic</span>
                  <span className="block font-mono text-xs text-graphite">below 40%</span>
                </div>
                <div className="border-x border-rule p-4">
                  <span className="font-semibold text-uncertain">Inconclusive</span>
                  <span className="block font-mono text-xs text-graphite">40 to 60%</span>
                </div>
                <div className="p-4">
                  <span className="font-semibold text-synthetic">Likely AI-generated</span>
                  <span className="block font-mono text-xs text-graphite">above 60%</span>
                </div>
              </div>
            </div>
            <P>
              A generator tag in the metadata overrides the networks. Scores are calibrated with temperature scaling,
              so 80% means the model is right about four times in five on held-out data. Grad-CAM then marks the
              regions that pushed the image model&apos;s score up.
            </P>

            <H2 id="training">Training and evaluation</H2>
            <div className="mt-4 max-w-[68ch] overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-ink text-graphite">
                  <tr>
                    <th className="py-2 pr-4 font-normal">Model</th>
                    <th className="py-2 pr-4 font-normal">Dataset</th>
                    <th className="py-2 font-normal">Size</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-rule">
                  <tr>
                    <td className="py-3 pr-4 font-semibold text-ink">ForensicNet</td>
                    <td className="py-3 pr-4 text-ink">AI-Generated Images vs Real Images (Kaggle)</td>
                    <td className="py-3 font-mono text-ink">60k</td>
                  </tr>
                  <tr>
                    <td className="py-3 pr-4 font-semibold text-ink">FaceNet-DF</td>
                    <td className="py-3 pr-4 text-ink">140k Real and Fake Faces (Kaggle)</td>
                    <td className="py-3 font-mono text-ink">140k</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <div className="mt-6 max-w-[68ch] overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-ink text-graphite">
                  <tr>
                    <th className="py-2 pr-4 font-normal">ForensicNet, 12,000 held-out test images</th>
                    <th className="py-2 text-right font-normal">Accuracy</th>
                    <th className="py-2 text-right font-normal">ROC-AUC</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-rule font-mono">
                  <tr><td className="py-2 pr-4 font-sans text-ink">As provided</td><td className="py-2 text-right">94.4%</td><td className="py-2 text-right">0.987</td></tr>
                  <tr><td className="py-2 pr-4 font-sans text-ink">Re-compressed as JPEG (quality 75)</td><td className="py-2 text-right">94.0%</td><td className="py-2 text-right">0.985</td></tr>
                  <tr><td className="py-2 pr-4 font-sans text-ink">Resized to half resolution</td><td className="py-2 text-right">90.5%</td><td className="py-2 text-right">0.968</td></tr>
                </tbody>
              </table>
              <table className="mt-6 w-full text-left text-sm">
                <thead className="border-b border-ink text-graphite">
                  <tr>
                    <th className="py-2 pr-4 font-normal">FaceNet-DF, 20,000 held-out faces</th>
                    <th className="py-2 text-right font-normal">Accuracy</th>
                    <th className="py-2 text-right font-normal">ROC-AUC</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-rule font-mono">
                  <tr><td className="py-2 pr-4 font-sans text-ink">As provided</td><td className="py-2 text-right">99.5%</td><td className="py-2 text-right">1.000</td></tr>
                  <tr><td className="py-2 pr-4 font-sans text-ink">Re-compressed as JPEG (quality 75)</td><td className="py-2 text-right">98.6%</td><td className="py-2 text-right">1.000</td></tr>
                  <tr><td className="py-2 pr-4 font-sans text-ink">Resized to half resolution</td><td className="py-2 text-right">97.8%</td><td className="py-2 text-right">0.999</td></tr>
                </tbody>
              </table>
            </div>
            <P>
              The face score is high because the face test is narrow: real FFHQ photos against StyleGAN faces made by
              the same pipeline. Face swaps and faces from newer diffusion models are not part of it.
            </P>
            <P>
              Training applies random JPEG compression and blur to every image, real or fake, so the network cannot
              learn the shortcut that generated images are PNG files and photographs are JPEGs. Each model is scored on
              a test split it never saw, and again on that split after JPEG compression and after halving the
              resolution. The live numbers for the loaded models are on the{" "}
              <Link href="/system-status" className="underline underline-offset-4">
                system status
              </Link>{" "}
              page.
            </P>

            <H2 id="limits">Limitations</H2>
            <ul className="mt-4 max-w-[68ch] space-y-3 text-ink/90">
              <li>Generators released after training are harder to catch; expect lower accuracy than the test score.</li>
              <li>
                The real photos in the training set are high-resolution and modern. Old scans, very small images and
                scientific imagery can be wrongly flagged as AI-generated.
              </li>
              <li>Screenshots, heavy compression and social-media re-uploads weaken every trace the engine measures.</li>
              <li>The face model learned fully generated faces. Face swaps in video are only partly covered.</li>
              <li>A verdict is evidence for a person to weigh, not proof.</li>
            </ul>

            <Link href="/" className="mt-10 inline-block rounded-md bg-ink px-4 py-2 text-sm text-white">
              Analyse a file
            </Link>
          </article>
        </div>
      </main>
      <SiteFooter />
    </div>
  )
}
