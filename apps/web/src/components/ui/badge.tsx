import { cva, type VariantProps } from 'class-variance-authority'
import type { ComponentProps } from 'react'
import { cn } from '@/lib/utils'

const badgeVariants = cva('inline-flex w-fit items-center gap-1.5 rounded-md border px-2 py-0.5 text-xs font-semibold [&>svg]:size-3.5', {
  variants: {
    variant: {
      outline: 'border-border bg-card text-muted-foreground',
      warning: 'border-warning-border bg-warning-surface text-warning',
      success: 'border-success-border bg-success-surface text-success',
      destructive: 'border-destructive-border bg-destructive-surface text-destructive',
    },
  },
  defaultVariants: { variant: 'outline' },
})

export function Badge({ className, variant, ...props }: ComponentProps<'span'> & VariantProps<typeof badgeVariants>) {
  return <span data-slot="badge" className={cn(badgeVariants({ variant }), className)} {...props} />
}
