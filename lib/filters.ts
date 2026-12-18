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
  '': 'Anytime',
  '24': 'Last day',
  '168': 'Last 7 days',
  '360': 'Last 15 days',
  '720': 'Last month',
}
export const periodKeys = (Object.keys(periods) as (keyof typeof periods)[]).sort(
  (a, b) => Number(a) - Number(b),
)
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
  posted: z.enum(periodKeys).default(''),
  order: z.enum(['posted', 'discovered']).default('posted'),
  view: z.enum(['all', 'new']).default('all'),
  showDismissed: z.boolean().default(false),
  hideApplied: z.boolean().default(false),
  showBlacklisted: z.boolean().default(false),
  unknownCountry: z.boolean().default(false),
  unknownDate: z.boolean().default(false),
})
export type Filters = z.infer<typeof filterSchema>
export const defaults = filterSchema.parse({})
export function readFilters(params: URLSearchParams) {
  const view = params.get('view') ?? defaults.view
  const savedPeriod = params.get('posted') ?? defaults.posted
  const posted = ['12', '48', 'yesterday'].includes(savedPeriod) ? '' : savedPeriod
  return filterSchema.safeParse({
    ...Object.fromEntries(params),
    ...Object.fromEntries(groups.map((key) => [key, params.getAll(key)])),
    posted,
    view: view === 'hidden' ? 'all' : view,
    showDismissed: view === 'hidden' || params.get('showDismissed') === '1',
    hideApplied: params.get('hideApplied') === '1',
    showBlacklisted: params.get('showBlacklisted') === '1',
    unknownCountry: params.has('country') && params.get('unknownCountry') === '1',
    unknownDate: !!posted && params.get('unknownDate') === '1',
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
