import { z } from 'zod'
import { link, split, type Code, type Posting } from '../model'

export const hour = 3600000
export type Page = { jobs: Posting[]; next?: string }
export type Adapter = {
  queries: (roles: string) => string[]
  url: (query: string, cursor: string) => URL
  parse: (raw: unknown, cursor: string) => Page
  interval: number
  retention: number
  pages: number
}
const value = z.string().trim().min(1)
const id = z.union([value, z.number()]).nullish()
const list = z.array(z.string()).nullish()
const description = z.string().nullish()
const epoch = z
  .number()
  .nullish()
  .transform((n) => (n ? n * 1000 : undefined))
const date = z
  .string()
  .nullish()
  .transform((s) =>
    s
      ? Date.parse(s.replace(/^(\d{4}-\d\d-\d\d) (\d\d:\d\d:\d\d)$/, '$1T$2Z')) || undefined
      : undefined,
  )
const plain = (s?: string | null) =>
  (s ?? '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim()
const keywords = (roles: string) => [...new Set(split(roles).map((s) => s.toLowerCase()))]
const named = z.object({ attributes: z.object({ name: value }) })
const relation = z
  .object({ data: z.array(named) })
  .nullish()
  .transform((rel) => rel?.data.map((r) => r.attributes.name) ?? [])

const himalaya = z.object({
  guid: id,
  title: value,
  companyName: value,
  applicationLink: link,
  locationRestrictions: list,
  timezoneRestrictions: z.array(z.number()).nullish(),
  seniority: list,
  description,
  excerpt: description,
  pubDate: epoch,
  expiryDate: epoch,
})
const board = z.object({
  id,
  links: z.object({ public_url: link }),
  attributes: z.object({
    title: value,
    company: z.object({ data: named }),
    countries: list,
    remote_modality: description,
    remote: z.boolean().nullish(),
    remote_zone: description,
    location_tenants: relation,
    location_regions: relation,
    description,
    functions: description,
    published_at: epoch,
    tags: relation,
    seniority: z.object({ data: named.nullish() }).nullish(),
    min_salary: z.number().nullish(),
    max_salary: z.number().nullish(),
  }),
})
const jobicy = z.object({
  id,
  url: link,
  jobTitle: value,
  companyName: value,
  jobDescription: description,
  jobExcerpt: description,
  jobGeo: description,
  jobLevel: description,
  pubDate: date,
  expiryDate: date,
})

export const adapters: Record<Code, Adapter> = {
  himalayas: {
    interval: 1300,
    retention: 24 * hour,
    pages: 3,
    queries: keywords,
    url(q, page) {
      return new URL(
        'https://himalayas.app/jobs/api/search?' + new URLSearchParams({ q, sort: 'recent', page }),
      )
    },
    parse(raw, cursor) {
      const { jobs } = z.object({ jobs: z.array(himalaya) }).parse(raw)
      return {
        jobs: jobs.map((p) => ({
          key: p.guid?.toString(),
          url: p.applicationLink,
          title: p.title,
          employer: p.companyName,
          location:
            p.locationRestrictions?.length === 0 ? ['Worldwide'] : (p.locationRestrictions ?? []),
          offsets:
            p.timezoneRestrictions?.length &&
            !Array.from({ length: 26 }, (_, i) => i - 11).every((offset) =>
              p.timezoneRestrictions?.includes(offset),
            )
              ? p.timezoneRestrictions
              : undefined,
          arrangement: 'Remote',
          seniority: p.seniority ?? undefined,
          description: plain(p.description ?? p.excerpt),
          posted: p.pubDate,
          expires: p.expiryDate,
        })),
        next: jobs.length ? String(Number(cursor) + 1) : undefined,
      }
    },
  },
  getonboard: {
    interval: 500,
    retention: 24 * hour,
    pages: 3,
    queries: keywords,
    url(query, page) {
      const expand = JSON.stringify([
        'company',
        'seniority',
        'tags',
        'location_tenants',
        'location_regions',
      ])
      return new URL(
        'https://www.getonbrd.com/api/v0/search/jobs?' +
          new URLSearchParams({ expand, query, per_page: '50', page }),
      )
    },
    parse(raw, cursor) {
      const { data, meta } = z
        .object({ data: z.array(board), meta: z.object({ total_pages: z.number() }).optional() })
        .parse(raw)
      return {
        jobs: data.map(({ id, attributes: a, links }): Posting => {
          const mode = a.remote_modality
          const locations = [
            ...a.location_tenants,
            ...a.location_regions,
            ...(a.countries ?? []).filter((c) => c !== 'Remote'),
          ]
          if (a.remote_zone) locations.push(a.remote_zone)
          if (!locations.length && mode === 'fully_remote') locations.push('Worldwide')
          const salary =
            a.min_salary || a.max_salary
              ? 'Salary ' + (a.min_salary ?? '?') + ' – ' + (a.max_salary ?? '?')
              : ''
          return {
            key: id?.toString(),
            url: links.public_url,
            title: a.title,
            employer: a.company.data.attributes.name,
            location: [...new Set(locations)],
            arrangement:
              mode === 'hybrid'
                ? 'Hybrid'
                : mode === 'no_remote'
                  ? 'On-site'
                  : a.remote || mode === 'fully_remote' || mode === 'remote_local'
                    ? 'Remote'
                    : undefined,
            seniority: a.seniority?.data ? [a.seniority.data.attributes.name] : undefined,
            terms: [mode, salary].filter(Boolean).join(' · '),
            description: plain(a.description) + ' ' + plain(a.functions),
            tags: a.tags,
            posted: a.published_at,
          }
        }),
        next:
          data.length && meta && Number(cursor) < meta.total_pages
            ? String(Number(cursor) + 1)
            : undefined,
      }
    },
  },
  jobicy: {
    interval: 1000,
    retention: 30 * 24 * hour,
    pages: 3,
    queries: () => [''],
    url(_, cursor) {
      const url = new URL('https://jobicy.com/api/jobs?count=100')
      if (cursor !== '1') url.searchParams.set('cursor', cursor)
      return url
    },
    parse(raw) {
      const { jobs, nextCursor } = z
        .object({
          success: z.literal(true).optional(),
          jobs: z.array(jobicy),
          nextCursor: value.nullish(),
        })
        .parse(raw)
      return {
        jobs: jobs.map((p) => ({
          key: p.id?.toString(),
          url: p.url,
          title: plain(p.jobTitle),
          employer: plain(p.companyName),
          description: plain(p.jobDescription ?? p.jobExcerpt),
          posted: p.pubDate,
          expires: p.expiryDate,
          location: split(p.jobGeo ?? ''),
          seniority: p.jobLevel ? [p.jobLevel] : undefined,
          arrangement: 'Remote',
        })),
        next: nextCursor ?? undefined,
      }
    },
  },
}
