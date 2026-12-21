/* eslint-disable @next/next/no-img-element */

/**
 * Hero visual: the 2-D Fourier spectrum of the same photo, as captured and after
 * adding the periodic pattern a generator's up-sampling layers leave behind.
 * Both images were computed with the engine's own FFT code (see
 * forensics_engine/classical.py); the four circled spikes are exactly the
 * points its peak detector reports.
 */
const PEAKS = [
  [25, 25],
  [75, 25],
  [25, 75],
  [75, 75],
]

function Spectrum({ src, label, note, peaks }: { src: string; label: string; note: string; peaks?: boolean }) {
  return (
    <figure className="min-w-0">
      <div className="relative aspect-square overflow-hidden rounded-sm border border-rule bg-sheet">
        <img src={src} alt={`Fourier spectrum: ${label}`} className="h-full w-full" />
        {peaks && (
          <svg viewBox="0 0 100 100" className="absolute inset-0 h-full w-full" aria-hidden>
            {PEAKS.map(([x, y]) => (
              <circle key={`${x}-${y}`} cx={x} cy={y} r="5" fill="none" stroke="var(--synthetic)" strokeWidth="1.2" />
            ))}
          </svg>
        )}
      </div>
      <figcaption className="mt-2">
        <span className="block text-sm font-semibold text-ink">{label}</span>
        <span className="block text-xs leading-snug text-graphite">{note}</span>
      </figcaption>
    </figure>
  )
}

export function ExhibitPlate() {
  return (
    <div className="crop-marks grid-paper rounded-sm border border-rule p-5 md:p-6">
      <div className="mb-4 flex items-baseline justify-between gap-4">
        <h2 className="display-md text-xl text-ink">What the frequency test sees</h2>
        <span className="text-xs text-graphite">Exhibit A</span>
      </div>
      <div className="grid grid-cols-2 gap-4">
        <Spectrum src="/spectrum-camera.jpg" label="Camera photo" note="Energy fades smoothly from the centre. No spikes found." />
        <Spectrum
          src="/spectrum-upsampled.jpg"
          label="Same photo, up-sampled"
          note="A generator-style pattern adds four isolated spikes."
          peaks
        />
      </div>
      <p className="mt-4 border-t border-rule pt-3 text-xs leading-relaxed text-graphite">
        Computed by the engine on a public-domain (CC0) photo of a coffee cup. The spikes are invisible in the picture itself; in the
        spectrum they stand out. This is one of six checks; the trained networks do most of the work.
      </p>
    </div>
  )
}
