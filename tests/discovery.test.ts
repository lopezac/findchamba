import { expect, it, vi } from 'vitest'
import { act } from '../lib/actions'
import { openDatabase, expire } from '../lib/db'
import { codes, command } from '../lib/model'
import { adapters, hour } from '../lib/providers'
import { execute, stop } from '../lib/runner'
import { workspace } from '../lib/workspace'
import {
  job,
  him,
  gob,
  temporary,
  start,
  profile,
  preferences,
  criteria,
  run,
  url,
} from './helpers'

it('counts distinct matches across a restart, keeps original discovery, and admits only C next', async () => {
  const { db, file } = temporary()
  const b = { ...job, id: 2, url: url + 'b' },
    c = { ...job, id: 3, url: url + 'c' }
  await run(db, { jobs: [job, b, job, { ...c, jobTitle: 'Designer' }] })
  expect(workspace(db).runs[0]).toMatchObject({
    matched: 2,
    fresh: 2,
    outcome: 'completed',
    sources: [{ scanned: 4, matched: 2, fresh: 2 }],
  })
  db.$client.close()
  const reopened = openDatabase(file)
  try {
    const batch = act(reopened, { type: 'repeat', id: 1, failedOnly: false }).batch!
    const fetcher = vi.fn<typeof fetch>()
    await execute(reopened, batch, fetcher)
    expect(fetcher).not.toHaveBeenCalled()
    reopened.$client.exec('DELETE FROM page_cache; UPDATE provider SET next_request=0')
    await run(reopened, { jobs: [c, b, job] })
    const state = workspace(reopened)
    expect(state.jobs).toHaveLength(3)
    expect(state.runs.map((r) => [r.matched, r.fresh])).toEqual([
      [3, 1],
      [2, 0],
      [2, 2],
    ])
    expect(state.jobs.every((j) => !j.viewed && !j.attempts.length)).toBe(true)
  } finally {
    reopened.$client.close()
  }
})
it('preserves saved criteria, combines shared queries and merges only reliable identities', async () => {
  const { db } = temporary()
  act(db, { type: 'profile', profile, preferences })
  act(db, {
    type: 'save',
    name: 'One',
    criteria: { ...criteria, sources: ['jobicy', 'getonboard'] },
  })
  act(db, { type: 'save', name: 'Two', criteria: { ...criteria, sources: ['jobicy'] } })
  const fetcher = vi.fn<typeof fetch>(async (input) =>
    String(input).includes('getonbrd')
      ? Response.json({ data: [gob] })
      : Response.json({ jobs: [job, { ...job, id: 2, url: url + 'different' }] }),
  )
  await execute(db, act(db, { type: 'run' }).batch!, fetcher)
  expect(fetcher).toHaveBeenCalledTimes(2)
  act(db, {
    type: 'save',
    id: 1,
    name: 'Changed',
    criteria: { ...criteria, technologies: 'Go' },
  })
  const state = workspace(db)
  expect(state.runs.map((r) => r.input.name)).toEqual(['Two', 'One'])
  expect(state.runs[1].input.criteria.roles).toBe('Backend')
  expect(state.runs[1].sources.map((s) => s.matched)).toEqual([1, 2])
  expect(state.jobs).toHaveLength(2)
  expect(state.jobs.find((j) => j.links.length === 2)?.results).toHaveLength(2)
  expect(state.runs.reduce((n, r) => n + r.fresh, 0)).toBe(2)
  expect(state.jobs.flatMap((j) => j.results).filter((r) => r.fresh)).toHaveLength(2)
})
it('persists rate limits, retries failed sources only, and leaves other results usable', async () => {
  const { db } = temporary()
  const fetcher = vi.fn<typeof fetch>(async (input) =>
    String(input).includes('jobicy')
      ? Response.json({ jobs: [job] })
      : new Response(null, { status: 429, headers: { 'Retry-After': '300' } }),
  )
  await execute(db, start(db, ['jobicy', 'himalayas']), fetcher)
  const retry = () => act(db, { type: 'repeat', id: 1, failedOnly: true }).batch!
  await execute(db, retry(), fetcher)
  expect(fetcher).toHaveBeenCalledTimes(2)
  expect(
    workspace(db).runs.map((r) => [r.outcome, r.matched, r.input.criteria.sources.length]),
  ).toEqual([
    ['failed', 0, 1],
    ['partial', 1, 2],
  ])
  const time = workspace(db).runs[0].sources[0].retry!
  expect(time).toBeGreaterThan(Date.now() + 295000)
  vi.useFakeTimers({ toFake: ['Date'] })
  try {
    vi.setSystemTime(time + 1)
    await execute(db, retry(), async () => Response.json({ jobs: [] }))
    expect(workspace(db).runs[0].outcome).toBe('completed')
  } finally {
    vi.useRealTimers()
  }
})
it('keeps partial pages on cancellation and ignores late cancellation', async () => {
  const { db } = temporary()
  const batch = start(db)
  const fetcher = vi.fn<typeof fetch>(async () =>
    Response.json({ jobs: [job], nextCursor: 'next' }),
  )
  const pending = execute(db, batch, fetcher)
  await vi.waitFor(() => expect(workspace(db).jobs).toHaveLength(1))
  stop(db, batch)
  await pending
  expect(fetcher).toHaveBeenCalledOnce()
  expect(workspace(db).runs[0]).toMatchObject({ outcome: 'cancelled', matched: 1 })
  const other = start(db, ['getonboard'])
  await execute(db, other, async () => Response.json({ data: [] }))
  stop(db, other)
  expect(workspace(db).runs[0].outcome).toBe('completed')
})
it('limits pagination and keeps a successful empty source separate from failures', async () => {
  const { db } = temporary()
  let pages = 0
  await execute(db, start(db, [...codes]), async (input) => {
    if (String(input).includes('himalayas')) throw new DOMException('Timeout', 'TimeoutError')
    if (String(input).includes('getonbrd')) return Response.json({ data: [] })
    return Response.json({ jobs: [], nextCursor: 'cursor' + ++pages })
  })
  expect(pages).toBe(adapters.jobicy.pages)
  expect(workspace(db).runs[0]).toMatchObject({
    outcome: 'partial',
    matched: 0,
    sources: [{ error: 'Request timed out' }, { status: 'completed' }, { status: 'completed' }],
  })
})
it('keeps matching evidence and history when one listing expires and purges restricted copies', async () => {
  const { db } = temporary()
  await execute(db, start(db, ['jobicy', 'getonboard']), async (input) =>
    Response.json(String(input).includes('jobicy') ? { jobs: [job] } : { data: [gob] }),
  )
  act(db, { type: 'review', id: 1, view: true, dismissed: true, notes: 'Keep' })
  expire(db, Date.now() + 25 * hour)
  const [first, second] = workspace(db).jobs[0].links
  expect(first).toMatchObject({ url: null, facts: null, evidence: [{ evidence: null }] })
  expect(second.url).toBe(url)
  expire(db, Date.now() + 31 * 24 * hour)
  expect(workspace(db).jobs[0]).toMatchObject({
    notes: 'Keep',
    dismissed: true,
    links: [{ facts: null }, { facts: null }],
  })
  expect(db.$client.prepare('SELECT count(*) FROM page_cache').pluck().get()).toBe(0)
})
it('rejects manual entries and bookmark changes', () => {
  const entry = { type: 'manual', title: 'Referral', employer: 'A', url, notes: '' }
  expect(command.safeParse(entry).success).toBe(false)
  expect(command.safeParse({ type: 'review', id: 1, saved: true }).success).toBe(false)
})
it('matches across tracking parameters and never moves an existing listing', async () => {
  const { db } = temporary()
  await execute(db, start(db, ['himalayas']), async (input) =>
    Response.json({ jobs: String(input).endsWith('page=1') ? [him] : [] }),
  )
  act(db, { type: 'review', id: 1, notes: 'hello' })
  await run(db, { jobs: [job] })
  expect(workspace(db).runs[0].fresh).toBe(0)
  db.$client.exec('DELETE FROM page_cache; UPDATE provider SET next_request=0')
  await run(db, { jobs: [{ ...job, url: url + 'other' }] })
  expect(workspace(db).runs[0].outcome).toBe('failed')
  expect(workspace(db).jobs).toMatchObject([
    { notes: 'hello', links: [{ url: him.applicationLink }, { url }] },
  ])
})
it.each(codes)('checks valid, empty, malformed and throttled %s responses', async (code) => {
  const { db } = temporary()
  const adapter = adapters[code]
  const valid = { himalayas: { jobs: [him] }, jobicy: { jobs: [job] }, getonboard: { data: [gob] } }
  expect(adapter.parse(valid[code], '1').jobs[0].title).toBe(job.jobTitle)
  expect(adapter.parse(code === 'getonboard' ? { data: [] } : { jobs: [] }, '1').jobs).toEqual([])
  expect(() => adapter.parse({ jobs: [{}], data: [{}] }, '1')).toThrow()
  await execute(db, start(db, [code]), async () => new Response(null, { status: 429 }))
  expect(workspace(db).runs[0]).toMatchObject({
    outcome: 'failed',
    sources: [{ error: 'Provider rate limit reached' }],
  })
})
it('refuses unusable responses and leaves the original link intact', async () => {
  const { db } = temporary()
  await run(db, { jobs: [{}] })
  expect(workspace(db).runs[0].outcome).toBe('failed')
  await execute(db, start(db, ['himalayas']), async (input) =>
    Response.json({ jobs: String(input).endsWith('page=1') ? [him] : [] }),
  )
  expect(workspace(db).jobs[0].links[0].url).toBe(him.applicationLink)
})

it('keeps independent forks of generic board URLs separate', async () => {
  const { db } = temporary()
  const shared = 'https://example.org/company/careers'
  await run(db, {
    jobs: [
      { ...job, url: shared },
      { ...job, id: 2, url: shared },
    ],
  })
  expect(workspace(db).jobs).toHaveLength(2)
})
it('does not extend historical evidence past the original retention window on refresh', async () => {
  const { db } = temporary()
  const first = Date.now()
  vi.useFakeTimers({ toFake: ['Date'] })
  try {
    vi.setSystemTime(first)
    const search = () =>
      execute(db, start(db, ['getonboard']), async () => Response.json({ data: [gob] }))
    await search()
    vi.setSystemTime(first + 2 * hour)
    await search()
    vi.setSystemTime(first + 25 * hour)
    const link = workspace(db).jobs[0].links[0]
    expect(link.url).toBe(url)
    expect(link.evidence.map((s) => !!s.evidence)).toEqual([true, false])
  } finally {
    vi.useRealTimers()
  }
})

it('uses current preferences for saved searches and keeps the original inputs for repeats', () => {
  const { db } = temporary()
  expect(() => act(db, { type: 'adhoc', criteria })).toThrow(/Preferences/)
  act(db, { type: 'profile', profile, preferences })
  act(db, { type: 'save', name: 'Weekly', criteria: { ...criteria, days: 7 } })
  act(db, { type: 'run' })
  const changed = { ...preferences, roles: 'Designer', maxYears: 3, levels: ['Junior' as const] }
  act(db, { type: 'profile', profile: { ...profile, country: 'Chile' }, preferences: changed })
  act(db, { type: 'run', id: 1 })
  act(db, { type: 'repeat', id: 1, failedOnly: false })
  const state = workspace(db)
  expect(state.runs[0].input).toEqual(state.runs[2].input)
  expect(state.runs[1].input).toMatchObject({
    profile: { country: 'Chile' },
    criteria: { ...changed, days: 7 },
  })
  expect(state.searches[0].criteria).toEqual({ ...criteria, days: 7 })
  expect(state.preferences).toEqual(changed)
})

it('reads older defaults and drops obsolete per-search overrides without changing history', async () => {
  const { db } = temporary()
  const legacy = {
    ...criteria,
    sources: ['jobicy'],
    roles: 'Backend',
    arrangement: 'Remote',
    level: 'Junior',
    eligible: false,
    experience: false,
  }
  const { country, ...background } = profile
  db.$client
    .prepare('INSERT INTO profile VALUES(1,?,?,?)')
    .run(country, JSON.stringify(background), JSON.stringify(legacy))
  db.$client
    .prepare("INSERT INTO saved_search VALUES(1,'Saved',?)")
    .run(JSON.stringify({ ...legacy, roles: 'Designer', level: 'Senior' }))
  const old = { name: 'Earlier', profile, criteria: legacy }
  db.$client
    .prepare(
      "INSERT INTO search_run(batch,input_snapshot,started_at,finished_at,outcome) VALUES('old',?,1,1,'completed')",
    )
    .run(JSON.stringify(old))
  const state = workspace(db)
  expect(state.preferences).toMatchObject({
    roles: 'Backend',
    arrangements: ['Remote'],
    levels: ['Trainee', 'Entry-level', 'Junior'],
  })
  expect(state.searches[0].criteria).toEqual({ ...criteria, sources: ['jobicy'] })
  const fetcher = async () =>
    Response.json({
      jobs: [{ ...job, jobGeo: 'US', jobLevel: 'Junior', jobDescription: '5 years of experience' }],
    })
  await execute(db, act(db, { type: 'run' }).batch!, fetcher)
  await execute(db, act(db, { type: 'repeat', id: 1, failedOnly: false }).batch!, fetcher)
  const runs = workspace(db).runs
  expect(runs[1].input.criteria).toMatchObject(state.preferences)
  expect(runs[1].matched).toBe(0)
  expect(runs[0].input).toEqual(old)
  expect(runs[0].matched).toBe(1)
})
