import { z } from 'zod'
import { link, split, type Posting } from '../model'
import {
  date,
  description,
  epoch,
  hour,
  id,
  keywords,
  list,
  plain,
  unique,
  value,
  words,
  type Adapter,
} from './shared'

// Job boards search many employers by role keyword or through one shared feed.
export type BoardCode = 'himalayas' | 'getonboard' | 'jobicy' | 'remotive' | 'remoteok'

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
const remotive = z.object({
  id,
  url: link,
  title: value,
  company_name: value,
  tags: list,
  job_type: description,
  publication_date: date,
  candidate_required_location: description,
  salary: description,
  description,
})
const remoteok = z.object({
  id,
  url: link,
  position: value,
  company: value,
  location: description,
  tags: list,
  date,
  epoch,
  salary_min: z.number().nullish(),
  salary_max: z.number().nullish(),
  description,
})
const salary = (min?: number | null, max?: number | null) =>
  min || max ? 'Salary ' + (min || '?') + ' – ' + (max || '?') : ''

export const boards: Record<BoardCode, Adapter> = {
  himalayas: {
    interval: 1300,
    reuse: hour,
    pages: 3,
    // Himalayas returns the same results for every spelling. With a country, it returns only
    // jobs open there, including worldwide ones.
    queries: (terms) =>
      keywords(terms, [' ']).map((q) =>
        new URLSearchParams(terms.country ? { q, country: terms.country } : { q }).toString(),
      ),
    url(query, page) {
      const params = new URLSearchParams(query)
      params.set('sort', 'recent')
      params.set('page', page)
      return new URL('https://himalayas.app/jobs/api/search?' + params)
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
    reuse: hour,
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
            terms: [mode, salary(a.min_salary, a.max_salary)].filter(Boolean).join(' · '),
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
    reuse: hour,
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
  remotive: {
    // Remotive advises at most four requests a day and blocks more than two a minute.
    interval: 30000,
    reuse: 6 * hour,
    pages: 1,
    queries: () => [''],
    url: () => new URL('https://remotive.com/api/remote-jobs'),
    parse(raw) {
      const { jobs } = z.object({ jobs: z.array(remotive) }).parse(raw)
      return {
        jobs: jobs.map((p) => ({
          key: p.id?.toString(),
          url: p.url,
          title: plain(p.title),
          employer: plain(p.company_name),
          location: unique([p.candidate_required_location]),
          arrangement: 'Remote',
          terms: [words(p.job_type), p.salary?.trim()].filter(Boolean).join(' · '),
          description: plain(p.description),
          tags: p.tags ?? undefined,
          posted: p.publication_date,
        })),
      }
    },
  },
  remoteok: {
    interval: 2000,
    reuse: hour,
    pages: 1,
    queries: () => [''],
    url: () => new URL('https://remoteok.com/api'),
    parse(raw) {
      // The first entry is the API's legal notice.
      const entries = z.array(z.union([z.object({ legal: z.string() }), remoteok])).parse(raw)
      return {
        jobs: entries
          .filter((entry) => 'position' in entry)
          .map((p) => ({
            key: p.id?.toString(),
            url: p.url,
            title: plain(p.position),
            employer: plain(p.company),
            location: unique([p.location]),
            arrangement: 'Remote',
            terms: salary(p.salary_min, p.salary_max),
            description: plain(p.description),
            tags: p.tags ?? undefined,
            posted: p.date ?? p.epoch,
          })),
      }
    },
  },
}
