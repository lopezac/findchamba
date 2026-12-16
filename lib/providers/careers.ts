import { z } from 'zod'
import { careerPages, link, type CareerCode, type Posting } from '../model'
import { parseHiringRoom } from './hiringroom'
import {
  arrangementIn,
  clean,
  date,
  description,
  employer,
  hour,
  id,
  plain,
  unique,
  value,
  words,
  type Adapter,
  type Terms,
} from './shared'

// Career pages list one employer's openings. Each query is a board name from the search.
const boards =
  (code: CareerCode) =>
  ({ careerPages: text }: Terms) =>
    careerPages(text ?? '')
      .pages.filter((page) => page.code === code)
      .map((page) => page.board)
const path = encodeURIComponent
// None of these platforms publishes request limits for its public listings.
const common = { interval: 1000, reuse: hour }
const workplaces: Record<string, Posting['arrangement']> = {
  remote: 'Remote',
  hybrid: 'Hybrid',
  onsite: 'On-site',
}
// Lever writes on-site and Ashby OnSite. Unspecified types stay unknown.
const arrangement = (type?: string | null) =>
  workplaces[(type ?? '').toLowerCase().replace(/[^a-z]/g, '')]

const greenhouse = z.object({
  id,
  title: value,
  absolute_url: link,
  company_name: description,
  location: z.object({ name: description }).nullish(),
  first_published: date,
  updated_at: date,
  content: description,
})
const leverPage = 100
const lever = z.object({
  id,
  text: value,
  hostedUrl: link,
  categories: z
    .object({
      location: description,
      allLocations: z.array(z.string()).nullish(),
      commitment: description,
    })
    .nullish(),
  country: description,
  workplaceType: description,
  createdAt: z.number().nullish(),
  descriptionPlain: description,
  lists: z.array(z.object({ text: description, content: description })).nullish(),
  additionalPlain: description,
  // Some employers write the whole posting in the salary section.
  salaryDescriptionPlain: description,
  salaryRange: z
    .object({
      currency: description,
      interval: description,
      min: z.number().nullish(),
      max: z.number().nullish(),
    })
    .nullish(),
})
const ashby = z.object({
  id,
  title: value,
  jobUrl: link,
  isListed: z.boolean().nullish(),
  location: description,
  secondaryLocations: z.array(z.object({ location: description })).nullish(),
  address: z
    .object({ postalAddress: z.object({ addressCountry: description }).nullish() })
    .nullish(),
  workplaceType: description,
  employmentType: description,
  publishedAt: date,
  descriptionPlain: description,
  descriptionHtml: description,
  compensation: z.object({ compensationTierSummary: description }).nullish(),
})
const workable = z.object({
  shortcode: id,
  title: value,
  url: link,
  telecommuting: z.boolean().nullish(),
  employment_type: description,
  experience: description,
  city: description,
  state: description,
  country: description,
  locations: z
    .array(
      z.object({
        city: description,
        region: description,
        country: description,
        hidden: z.boolean().nullish(),
      }),
    )
    .nullish(),
  published_on: date,
  created_at: date,
  description,
})

export const careers: Record<CareerCode, Adapter> = {
  hiringroom: {
    ...common,
    interval: 2000,
    pages: 3,
    html: true,
    queries: boards('hiringroom'),
    url(board, cursor) {
      const path = cursor === 'legacy' ? '/jobs' : '/portal/jobs'
      const url = new URL(`https://${board}.hiringroom.com${path}`)
      if (Number(cursor) > 1) url.searchParams.set('page', cursor)
      return url
    },
    redirectCursor(url, location) {
      // Legacy boards redirect /portal/jobs to /jobs, sometimes over HTTP.
      const target = URL.parse(location, url)
      if (
        url.pathname === '/portal/jobs' &&
        !url.search &&
        target?.host === url.host &&
        /^https?:$/.test(target.protocol) &&
        /^\/jobs\/?$/.test(target.pathname) &&
        !target.username &&
        !target.password &&
        !target.search &&
        !target.hash
      )
        return 'legacy'
    },
    parse: parseHiringRoom,
  },
  greenhouse: {
    ...common,
    pages: 1,
    queries: boards('greenhouse'),
    url: (board) =>
      new URL(`https://boards-api.greenhouse.io/v1/boards/${path(board)}/jobs?content=true`),
    parse(raw, _, board) {
      const { jobs } = z.object({ jobs: z.array(greenhouse) }).parse(raw)
      return {
        jobs: jobs.map((p) => {
          const place = p.location?.name?.trim()
          return {
            key: p.id?.toString(),
            url: p.absolute_url,
            title: plain(p.title),
            employer: plain(p.company_name) || employer(board),
            location: unique([place]),
            arrangement: arrangementIn(place),
            description: plain(p.content),
            posted: p.first_published ?? p.updated_at,
          }
        }),
      }
    },
  },
  lever: {
    ...common,
    pages: 3,
    queries: boards('lever'),
    url: (board, cursor) =>
      new URL(
        `https://api.lever.co/v0/postings/${path(board)}?` +
          new URLSearchParams({
            mode: 'json',
            limit: String(leverPage),
            skip: String((Number(cursor) - 1) * leverPage),
          }),
      ),
    parse(raw, cursor, board) {
      const postings = z.array(lever).parse(raw)
      return {
        jobs: postings.map((p) => {
          const places = unique(p.categories?.allLocations ?? [p.categories?.location])
          const range = p.salaryRange
          return {
            key: p.id?.toString(),
            url: p.hostedUrl,
            title: plain(p.text),
            employer: employer(board),
            location: places.length ? places : unique([p.country]),
            arrangement: arrangement(p.workplaceType) ?? arrangementIn(...places),
            terms: [
              p.categories?.commitment?.trim(),
              range && (range.min || range.max)
                ? [
                    'Salary',
                    range.min ?? '?',
                    '–',
                    range.max ?? '?',
                    range.currency,
                    range.interval?.replace(/-salary$/, '').replaceAll('-', ' '),
                  ]
                    .filter(Boolean)
                    .join(' ')
                : '',
            ]
              .filter(Boolean)
              .join(' · '),
            description: clean(
              [
                p.descriptionPlain,
                ...(p.lists ?? []).map((l) => (l.text ?? '') + ' ' + plain(l.content)),
                p.additionalPlain,
                p.salaryDescriptionPlain,
              ].join(' '),
            ),
            posted: p.createdAt ?? undefined,
          }
        }),
        next: postings.length === leverPage ? String(Number(cursor) + 1) : undefined,
      }
    },
  },
  ashby: {
    ...common,
    pages: 1,
    queries: boards('ashby'),
    url: (board) =>
      new URL(
        `https://api.ashbyhq.com/posting-api/job-board/${path(board)}?includeCompensation=true`,
      ),
    parse(raw, _, board) {
      const { jobs } = z.object({ jobs: z.array(ashby) }).parse(raw)
      return {
        jobs: jobs
          .filter((p) => p.isListed !== false)
          .map((p) => {
            const places = unique([
              p.location,
              ...(p.secondaryLocations ?? []).map((l) => l.location),
            ])
            return {
              key: p.id?.toString(),
              url: p.jobUrl,
              title: plain(p.title),
              employer: employer(board),
              location: places.length ? places : unique([p.address?.postalAddress?.addressCountry]),
              arrangement: arrangement(p.workplaceType) ?? arrangementIn(...places),
              terms: [words(p.employmentType), p.compensation?.compensationTierSummary?.trim()]
                .filter(Boolean)
                .join(' · '),
              description: clean(p.descriptionPlain) || plain(p.descriptionHtml),
              posted: p.publishedAt,
            }
          }),
      }
    },
  },
  workable: {
    ...common,
    pages: 1,
    queries: boards('workable'),
    // Workable's documented public endpoint www.workable.com/api/accounts redirects here.
    url: (board) =>
      new URL(`https://apply.workable.com/api/v1/widget/accounts/${path(board)}?details=true`),
    parse(raw, _, board) {
      const { name, jobs } = z.object({ name: description, jobs: z.array(workable) }).parse(raw)
      return {
        jobs: jobs.map((p) => {
          const listed = (p.locations ?? []).filter((l) => !l.hidden)
          const places = unique(
            listed.length
              ? listed.map((l) => unique([l.city, l.region, l.country]).join(', '))
              : [unique([p.city, p.state, p.country]).join(', ')],
          )
          return {
            key: p.shortcode?.toString(),
            url: p.url,
            title: plain(p.title),
            employer: plain(name) || employer(board),
            location: places,
            arrangement: p.telecommuting ? 'Remote' : arrangementIn(...places),
            seniority: p.experience ? [p.experience] : undefined,
            terms: p.employment_type?.trim() ?? '',
            description: plain(p.description),
            posted: p.published_on ?? p.created_at,
          }
        }),
      }
    },
  },
}
