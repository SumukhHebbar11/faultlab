import type { LucideIcon } from 'lucide-react'
import { useId, type ReactNode } from 'react'

export function Empty({ icon: Icon, title, description, children }: {
  icon: LucideIcon
  title: string
  description: string
  children?: ReactNode
}) {
  const headingId = useId()
  return (
    <section data-slot="empty" className="empty-panel" aria-labelledby={headingId}>
      <span className="feature-icon"><Icon aria-hidden="true" /></span>
      <div className="grid gap-1.5">
        <h2 id={headingId}>{title}</h2>
        <p className="text-muted-foreground">{description}</p>
      </div>
      {children}
    </section>
  )
}
