import { z } from 'zod'

// Only these synthetic values may be rendered, including under a custom override.
// Do not echo response bodies or custom field values into evidence.
export const samples = {
  '/catalogue': [{ name: 'Field notebook', price: 12 }, { name: 'Canvas tote', price: 24 }, { name: 'Desk lamp', price: 48 }],
  '/profile': { name: 'Avery Finch', plan: 'Studio', workspace: 'Northstar Design' },
  '/analytics': { visits: 1248, orders: 86, conversion: '6.9%' },
} as const

export const productList = z.array(z.union([
  z.strictObject({ name: z.literal('Field notebook'), price: z.literal(12) }),
  z.strictObject({ name: z.literal('Canvas tote'), price: z.literal(24) }),
  z.strictObject({ name: z.literal('Desk lamp'), price: z.literal(48) }),
])).max(3)
export const profile = z.strictObject({
  name: z.literal(samples['/profile'].name), plan: z.literal(samples['/profile'].plan),
  workspace: z.literal(samples['/profile'].workspace),
})
export const analytics = z.strictObject({
  visits: z.literal(samples['/analytics'].visits), orders: z.literal(samples['/analytics'].orders),
  conversion: z.literal(samples['/analytics'].conversion),
})
