import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach } from 'vitest'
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
].join('\n')
// One page per provider with an eligible Backend Engineer vacancy.
export const samples: Record<Code, unknown> = {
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
  return act(db, { type: 'adhoc', criteria: { ...search, roles, sources, careerPages: links } })
    .batch!
}
export const run = (db: DB, raw: unknown) => execute(db, start(db), async () => Response.json(raw))
