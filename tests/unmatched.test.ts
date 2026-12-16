import { expect, it } from 'vitest'
import { act } from '../lib/actions'
import { openDatabase, type DB } from '../lib/db'
import { type Search } from '../lib/model'
import { execute } from '../lib/runner'
import { unmatched, unmatchedQuery } from '../lib/unmatched'
import { workspace } from '../lib/workspace'
import { job, profile, search, temporary, url } from './helpers'

const posting = (id: number, fields: Record<string, unknown>) => ({
  ...job,
  id,
  url: url + '-' + id,
  ...fields,
})
// One Jobicy feed with a match, a posting failing each filter, a closed one and a blocked one.
const feed = [
  job,
  posting(2, { jobTitle: 'Product Designer' }),
  posting(3, { jobDescription: 'Build our crypto exchange' }),
  posting(4, { jobTitle: 'Backend Developer', jobGeo: 'Germany' }),
  posting(5, { jobTitle: 'Senior Backend Engineer' }),
  posting(6, { pubDate: '2000-01-01 00:00:00' }),
  posting(7, { jobDescription: '5+ years of experience with Python' }),
  posting(8, { expiryDate: '2000-01-02 00:00:00' }),
  posting(9, { companyName: 'BairesDev' }),
]
const filters: Search = {
  ...search,
  sources: ['jobicy'],
  exclude: 'crypto',
  levels: ['Junior', 'Mid-level'],
  days: 30,
}
async function scan(db: DB, jobs: unknown[], criteria: Partial<Search> = {}) {
  act(db, { type: 'profile', profile })
  const { batch } = act(db, { type: 'adhoc', criteria: { ...filters, ...criteria } })
  await execute(db, batch!, async () => Response.json({ jobs }))
}
const query = (runs: number[], options: Record<string, string> = {}) =>
  unmatchedQuery.parse({ runs: runs.join(','), ...options })
const outcomes = (db: DB, run: number) =>
  db.$client
    .prepare(
      `SELECT p.title, o.outcome, o.detail FROM observation o JOIN posting p ON p.id=o.posting_id
       WHERE o.run_id=? ORDER BY p.id`,
    )
    .all(run)

it('records every scanned posting once per source with the first filter each one failed', async () => {
  const { db } = temporary()
  await scan(db, feed)
  expect(outcomes(db, 1)).toEqual([
    { title: 'Backend Engineer', outcome: 'matched', detail: null },
    { title: 'Product Designer', outcome: 'role', detail: 'Title has none of Backend' },
    { title: 'Backend Engineer', outcome: 'excluded', detail: 'Mentions crypto' },
    {
      title: 'Backend Developer',
      outcome: 'location',
      detail: 'Not open to Argentina (Germany)',
    },
    { title: 'Senior Backend Engineer', outcome: 'seniority', detail: 'Senior' },
    {
      title: 'Backend Engineer',
      outcome: 'age',
      detail: expect.stringMatching(/^[\d.]+ days old at search$/),
    },
    { title: 'Backend Engineer', outcome: 'experience', detail: 'Requires 5+ years' },
    { title: 'Backend Engineer', outcome: 'closed', detail: 'Closed 2000-01-02' },
  ])
  const details = db.$client
    .prepare("SELECT details FROM posting WHERE url LIKE '%-3'")
    .pluck()
    .get() as string
  expect(JSON.parse(details)).toMatchObject({ description: 'Build our crypto exchange' })
  expect(
    db.$client.prepare("SELECT count(*) FROM posting WHERE employer='BairesDev'").pluck().get(),
  ).toBe(0)
  expect(workspace(db).runs[0]).toMatchObject({ matched: 1, unmatched: 6 + 1 })
  expect(workspace(db).jobs).toHaveLength(1)

  // A later search reuses the cached page and keeps one copy of each posting.
  const seen = db.$client.prepare('SELECT first_seen_at FROM posting').pluck().all()
  await scan(db, feed, { levels: [] })
  expect(db.$client.prepare('SELECT count(*) FROM posting').pluck().get()).toBe(8)
  expect(db.$client.prepare('SELECT first_seen_at FROM posting').pluck().all()).toEqual(seen)
  expect(outcomes(db, 2)).toContainEqual({
    title: 'Senior Backend Engineer',
    outcome: 'matched',
    detail: null,
  })
})

it('upgrades version 6 keeping listings, explanations and applications without expiry', () => {
  const { db, file } = temporary(6)
  act(db, { type: 'profile', profile })
  act(db, { type: 'adhoc', criteria: filters })
  const facts = JSON.stringify({ title: 'Backend Engineer', employer: 'Example', location: [] })
  const evidence = JSON.stringify({ reasons: ['Title matches “Backend”'], gaps: [], unknown: [] })
  db.$client.exec("INSERT INTO job(id,vacancy_key,discovered_at) VALUES (1,'v1',1)")
  db.$client
    .prepare(
      `INSERT INTO listing(id,provider_id,job_id,source_key,original_url,facts,last_seen_at,
        expires_at,availability) VALUES (1,3,1,'url:1',?,?,1,2,'active')`,
    )
    .run(url, facts)
  db.$client.exec('INSERT INTO result(run_id,job_id,was_new) VALUES (1,1,1)')
  db.$client
    .prepare(
      `INSERT INTO result_listing(run_id,job_id,listing_id,provider_id,evidence,evidence_until)
       VALUES (1,1,1,3,?,2)`,
    )
    .run(evidence)
  act(db, {
    type: 'event',
    job: 1,
    key: crypto.randomUUID(),
    date: '2026-12-15',
    status: 'Applied',
  })
  db.$client.close()
  const upgraded = openDatabase(file)
  try {
    const conn = upgraded.$client
    expect(conn.pragma('user_version', { simple: true })).toBe(7)
    expect(conn.pragma('foreign_key_check')).toEqual([])
    const columns = (table: string) =>
      (conn.pragma(`table_info(${table})`) as { name: string }[]).map((c) => c.name)
    expect(columns('listing')).not.toContain('expires_at')
    expect(columns('result_listing')).not.toContain('evidence_until')
    expect(workspace(upgraded).jobs[0]).toMatchObject({
      links: [
        {
          url,
          facts: { title: 'Backend Engineer' },
          evidence: [{ evidence: JSON.parse(evidence) }],
        },
      ],
      attempts: [{ events: [{ status: 'Applied' }] }],
    })
    expect(unmatched(upgraded, query([1])).recorded).toBe(false)
  } finally {
    upgraded.$client.close()
  }
})
