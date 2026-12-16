import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, vi } from 'vitest'
import * as companies from '../lib/companies'
import { migrations, openDatabase, type DB } from '../lib/db'
import { act } from '../lib/actions'
import { defaults, emptyPreferences, emptyProfile, type Code } from '../lib/model'
import { execute } from '../lib/runner'

const cleanup: (() => void)[] = []
afterEach(() => {
  while (cleanup.length) cleanup.pop()!()
})
export function temporary(version = migrations.length) {
  const dir = mkdtempSync(join(tmpdir(), 'findchamba-'))
  const file = join(dir, 'test.sqlite')
  const db = openDatabase(file, version)
  cleanup.push(() => {
    db.$client.close()
    rmSync(dir, { recursive: true })
  })
  return { db, file }
}
export const profile = { ...emptyProfile, country: 'Argentina', skills: 'Python', years: 2 }
export const preferences = { ...emptyPreferences, roles: 'Backend' }
export const criteria = defaults
export const search = { ...criteria, ...preferences }
export const url = 'https://example.org/vacancies/123'
export const job = {
  id: 1,
  url,
  companyName: 'Example',
  jobTitle: 'Backend Engineer',
  jobGeo: 'LATAM',
}
export const him = {
  guid: 'xyz',
  applicationLink: url + '?utm_source=board',
  companyName: 'Example',
  title: job.jobTitle,
}
export const gob = {
  id: 'gob',
  attributes: {
    title: job.jobTitle,
    company: { data: { attributes: { name: 'Example' } } },
    countries: ['Argentina'],
  },
  links: { public_url: url },
}
export const careerPages = [
  'https://boards.greenhouse.io/example',
  'https://jobs.lever.co/example',
  'https://jobs.ashbyhq.com/example',
  'https://apply.workable.com/example',
  'https://example.hiringroom.com/jobs',
].join('\n')
export const hiringRoomLink =
  'https://example.hiringroom.com/jobs/get_vacancy/0123456789abcdef01234567'
export function hiringRoomPage(items: unknown[], total = items.length) {
  return `<script type="application/ld+json">${JSON.stringify({
    '@type': 'ItemList',
    numberOfItems: total,
    itemListElement: items.map((item) => ({ item })),
  })}</script>`
}
export const hiringRoomJob = {
  '@type': 'JobPosting',
  url: hiringRoomLink,
  title: job.jobTitle,
  hiringOrganization: { name: 'Example' },
  jobLocation: { address: 'Buenos Aires, Argentina' },
}
// One page per provider with an eligible Backend Engineer vacancy.
export const samples: Record<Code, unknown> = {
  hiringroom: hiringRoomPage([hiringRoomJob]),
  himalayas: { jobs: [him] },
  getonboard: { data: [gob] },
  jobicy: { jobs: [job] },
  remotive: {
    jobs: [
      {
        id: 7,
        url: 'https://remotive.com/remote-jobs/software-development/backend-engineer-7',
        title: job.jobTitle,
        company_name: 'Example',
        candidate_required_location: 'LATAM',
      },
    ],
  },
  remoteok: [
    { legal: 'Synthetic notice' },
    {
      id: '8',
      url: 'https://remoteok.com/remote-jobs/backend-engineer-8',
      position: job.jobTitle,
      company: 'Example',
      location: 'Worldwide',
    },
  ],
  greenhouse: {
    jobs: [
      {
        id: 9,
        title: job.jobTitle,
        absolute_url: 'https://job-boards.greenhouse.io/example/jobs/9',
        location: { name: 'Remote - LATAM' },
      },
    ],
  },
  lever: [
    {
      id: 'lever-1',
      text: job.jobTitle,
      hostedUrl: 'https://jobs.lever.co/example/lever-1',
      categories: { location: 'Buenos Aires, Argentina' },
      workplaceType: 'hybrid',
    },
  ],
  ashby: {
    jobs: [
      {
        id: 'ashby-1',
        title: job.jobTitle,
        jobUrl: 'https://jobs.ashbyhq.com/example/ashby-1',
        location: 'Remote, AMER',
        workplaceType: 'Remote',
        isListed: true,
      },
    ],
  },
  workable: {
    name: 'Example',
    jobs: [
      {
        shortcode: 'W1',
        title: job.jobTitle,
        url: 'https://apply.workable.com/j/W1',
        telecommuting: true,
        locations: [{ country: 'Argentina', countryCode: 'AR' }],
      },
    ],
  },
}
export const empty: Record<Code, unknown> = {
  hiringroom: hiringRoomPage([]),
  himalayas: { jobs: [] },
  getonboard: { data: [] },
  jobicy: { jobs: [] },
  remotive: { jobs: [] },
  remoteok: [{ legal: 'Synthetic notice' }],
  greenhouse: { jobs: [] },
  lever: [],
  ashby: { jobs: [] },
  workable: { name: 'Example', jobs: [] },
}
export const start = (
  db: DB,
  sources: Code[] = ['jobicy'],
  roles = preferences.roles,
  links = '',
) => {
  act(db, { type: 'profile', profile })
  const catalog = links ? vi.spyOn(companies, 'companyLinks').mockReturnValue(links) : undefined
  try {
    return act(db, { type: 'adhoc', criteria: { ...search, roles, sources } }).batch!
  } finally {
    catalog?.mockRestore()
  }
}
/** The saved inputs of a run, read without the current workspace for older schemas. */
export const inputOf = (db: DB, id = 1) =>
  JSON.parse(
    db.$client
      .prepare('SELECT input_snapshot FROM search_run WHERE id=?')
      .pluck()
      .get(id) as string,
  )
export const run = (db: DB, raw: unknown) => execute(db, start(db), async () => Response.json(raw))
