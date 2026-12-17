import { z } from 'zod'
import { countryNames } from './model'

export const groups = ['role', 'level', 'skill', 'mode'] as const
export type Group = (typeof groups)[number]
export const titles = {
  role: 'Role',
  level: 'Seniority',
  skill: 'Skills',
  mode: 'Work mode',
  posted: 'Posted',
  country: 'Country',
}
export const periods = {
  '': 'Any time',
  '12': 'Last 12 hours',
  '24': 'Last 24 hours',
  yesterday: 'Since yesterday',
  '48': 'Last 2 days',
  '168': 'Last week',
  '720': 'Last 30 days',
}
export const orders = { posted: 'Newest first', discovered: 'Recently found' }
const choices = z.array(z.string().min(1).max(80)).max(150).default([])
export const filterSchema = z.object({
  role: choices,
  level: choices,
  skill: choices,
  mode: choices,
  country: z
    .string()
    .refine((c) => !c || Object.hasOwn(countryNames, c))
    .default(''),
  posted: z.enum(Object.keys(periods) as (keyof typeof periods)[]).default(''),
  order: z.enum(['posted', 'discovered']).default('posted'),
  view: z.enum(['all', 'new']).default('all'),
  showDismissed: z.boolean().default(false),
  showApplied: z.boolean().default(false),
  unknownCountry: z.boolean().default(false),
  unknownDate: z.boolean().default(false),
})
export type Filters = z.infer<typeof filterSchema>
export const defaults = filterSchema.parse({})
export function readFilters(params: URLSearchParams) {
  const view = params.get('view') ?? defaults.view
  return filterSchema.safeParse({
    ...Object.fromEntries(params),
    ...Object.fromEntries(groups.map((key) => [key, params.getAll(key)])),
    view: view === 'hidden' ? 'all' : view,
    showDismissed: view === 'hidden' || params.get('showDismissed') === '1',
    showApplied: params.get('showApplied') === '1',
    unknownCountry: params.has('country') && params.get('unknownCountry') === '1',
    unknownDate: params.has('posted') && params.get('unknownDate') === '1',
  })
}
export function serialize(f: Filters) {
  const params = new URLSearchParams()
  for (const [k, v] of Object.entries(f)) {
    if (Array.isArray(v)) v.forEach((item) => params.append(k, item))
    else if (v && v !== defaults[k as keyof Filters]) params.set(k, v === true ? '1' : v)
  }
  return params
}
export const pageSize = 50
