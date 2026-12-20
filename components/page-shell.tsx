import { SiteFooter, SiteHeader } from "@/components/site-header"

/** Standard page frame: site header, left-aligned title block, content, footer. */
export function PageShell({
  title,
  subtitle,
  actions,
  children,
}: {
  title: string
  subtitle?: string
  back?: string
  actions?: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <div className="min-h-screen bg-paper">
      <SiteHeader />
      <main className="mx-auto max-w-7xl px-5 pt-10">
        <div className="mb-8 flex flex-wrap items-end justify-between gap-4 border-b border-rule pb-6">
          <div>
            <h1 className="display text-4xl text-ink md:text-5xl">{title}</h1>
            {subtitle && <p className="mt-2 max-w-2xl text-graphite">{subtitle}</p>}
          </div>
          {actions}
        </div>
        {children}
      </main>
      <SiteFooter />
    </div>
  )
}
