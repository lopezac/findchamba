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
    { title: 'Backend Developer', outcome: 'location', detail: 'Not open to Argentina' },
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

it('lists near misses by default, filters by reason and text, and leaves out matches', async () => {
  const { db } = temporary()
  await scan(db, feed)
  const near = unmatched(db, query([1]))
  expect(near.recorded).toBe(true)
  expect(near.counts).toEqual({
    role: 1,
    excluded: 1,
    location: 1,
    seniority: 1,
    age: 1,
    experience: 1,
    closed: 1,
  })
  expect(near.items.map((i) => i.miss).sort()).toEqual(
    ['age', 'excluded', 'experience', 'location', 'seniority'].sort(),
  )
  expect(near.items[0]).toMatchObject({ code: 'jobicy', tracked: false })
  expect(near.items[0].details).not.toHaveProperty('description')
  expect(unmatched(db, query([1], { miss: 'role' })).items).toMatchObject([
    { title: 'Product Designer', url: url + '-2', detail: 'Title has none of Backend' },
  ])
  const found = unmatched(db, query([1], { miss: 'all', q: 'senior' }))
  expect(found.items.map((i) => i.title)).toEqual(['Senior Backend Engineer'])
  expect(found.counts).toEqual({ seniority: 1 })
  expect(unmatched(db, query([1], { miss: 'all', q: '%' })).items).toEqual([])

  // A posting matched by any run of the selection is not listed.
  await scan(db, feed, { levels: [] })
  const both = unmatched(db, query([1, 2], { miss: 'seniority' }))
  expect(both.items).toEqual([])
  expect(unmatched(db, query([1], { miss: 'seniority' })).items).toHaveLength(1)
})

it('pages through long lists and explains searches from before postings were kept', async () => {
  const { db } = temporary()
  const designers = Array.from({ length: 55 }, (_, i) =>
    posting(100 + i, { jobTitle: 'Designer ' + i }),
  )
  await scan(db, designers)
  const first = unmatched(db, query([1], { miss: 'role' }))
  expect(first).toMatchObject({ more: true })
  expect(first.items).toHaveLength(50)
  const rest = unmatched(db, query([1], { miss: 'role', offset: '50' }))
  expect(rest).toMatchObject({ more: false })
  expect(new Set([...first.items, ...rest.items].map((i) => i.id)).size).toBe(55)
  expect(unmatched(db, query([99]))).toMatchObject({ recorded: false, items: [] })
  expect(unmatchedQuery.safeParse({ runs: '1;DROP' }).success).toBe(false)
  expect(unmatchedQuery.safeParse({ runs: '1', miss: 'matched' }).success).toBe(false)
})

it('tracks an unmatched posting in Applications once, with its link and details', async () => {
  const { db } = temporary()
  await scan(db, feed)
  const [senior] = unmatched(db, query([1], { miss: 'seniority' })).items
  const key = crypto.randomUUID()
  const track = { type: 'track', posting: senior.id, key, date: '2026-12-16' } as const
  act(db, track)
  act(db, track)
  expect(() => act(db, { ...track, key: crypto.randomUUID() })).toThrow(
    'This job is already in Applications',
  )
  const tracked = workspace(db).jobs.find((j) => j.attempts.length)!
  expect(tracked).toMatchObject({
    results: [],
    links: [{ url: url + '-5', facts: { title: 'Senior Backend Engineer' }, evidence: [] }],
    attempts: [{ events: [{ status: 'Applied', date: '2026-12-16', origin: 'web' }] }],
  })
  expect(unmatched(db, query([1], { miss: 'seniority' })).items[0].tracked).toBe(true)
  expect(() => act(db, { ...track, posting: 999, key: crypto.randomUUID() })).toThrow(
    'Record no longer available',
  )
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
