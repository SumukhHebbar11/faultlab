import type { ComponentProps } from 'react'
import { cn } from '@/lib/utils'

export function Alert({ className, ...props }: ComponentProps<'div'>) {
  return <div data-slot="alert" role="alert" className={cn('scope-banner', className)} {...props} />
}
