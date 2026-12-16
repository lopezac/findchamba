import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach } from 'vitest'
import { openDatabase, type DB } from '../lib/db'
import { act } from '../lib/actions'
import { defaults, emptyPreferences, emptyProfile, type Code } from '../lib/model'
import { execute } from '../lib/runner'

const cleanup: (() => void)[] = []
afterEach(() => {
  while (cleanup.length) cleanup.pop()!()
})
export function temporary(version = 2) {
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
export const start = (db: DB, sources: Code[] = ['jobicy']) => {
  act(db, { type: 'profile', profile, preferences })
  return act(db, { type: 'adhoc', criteria: { ...criteria, sources } }).batch!
}
export const run = (db: DB, raw: unknown) => execute(db, start(db), async () => Response.json(raw))
