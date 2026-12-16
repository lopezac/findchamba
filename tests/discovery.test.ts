import { expect, it, vi } from 'vitest'
import { act } from '../lib/actions'
import { suggestedLinks } from '../lib/companies'
import { openDatabase, expire } from '../lib/db'
import { codes, command, emptyPreferences, jobBoards, rangeMessage, type Code } from '../lib/model'
import { adapters, hour } from '../lib/providers'
import { execute, stop } from '../lib/runner'
import { workspace } from '../lib/workspace'
import {
  job,
  him,
  gob,
  samples,
  empty,
  careerPages,
  temporary,
  start,
  profile,
  preferences,
  criteria,
  search,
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
    const batch = start(reopened)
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
it('expands role queries and merges only reliable identities', async () => {
  const { db } = temporary()
  act(db, { type: 'profile', profile })
  const fetcher = vi.fn<typeof fetch>(async (input) =>
    String(input).includes('getonbrd')
      ? Response.json({ data: [gob] })
      : Response.json({ jobs: [job, { ...job, id: 2, url: url + 'different' }] }),
  )
  const sources: Code[] = ['jobicy', 'getonboard']
  await execute(db, act(db, { type: 'adhoc', criteria: { ...search, sources } }).batch!, fetcher)
  const queries = fetcher.mock.calls.map(([input]) =>
    new URL(String(input)).searchParams.get('query'),
  )
  expect(queries).toEqual(expect.arrayContaining(['backend', 'back end', 'back-end', null]))
  expect(fetcher).toHaveBeenCalledTimes(4)
  const state = workspace(db)
  expect(state.runs.map((r) => r.input.name)).toEqual(['Quick search'])
  expect(state.runs[0].input.criteria.roles).toBe('Backend')
  expect(state.runs[0].sources.map((s) => s.matched)).toEqual([1, 2])
  expect(state.jobs).toHaveLength(2)
  expect(state.jobs.find((j) => j.links.length === 2)?.results).toHaveLength(1)
  expect(state.runs[0].fresh).toBe(2)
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
  const retry = () => act(db, { type: 'retry', id: 1 }).batch!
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
  await execute(db, start(db, ['himalayas', 'getonboard', 'jobicy']), async (input) => {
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
  act(db, { type: 'review', id: 1, view: true, dismissed: true })
  expire(db, Date.now() + 25 * hour)
  const [first, second] = workspace(db).jobs[0].links
  expect(first).toMatchObject({ url: null, facts: null, evidence: [{ evidence: null }] })
  expect(second.url).toBe(url)
  expire(db, Date.now() + 31 * 24 * hour)
  expect(workspace(db).jobs[0]).toMatchObject({
    dismissed: true,
    links: [{ facts: null }, { facts: null }],
  })
  expect(db.$client.prepare('SELECT count(*) FROM page_cache').pluck().get()).toBe(0)
})
it('rejects manual entries, bookmarks, notes and new Pending attempts', () => {
  const entry = { type: 'manual', title: 'Referral', employer: 'A', url }
  expect(command.safeParse(entry).success).toBe(false)
  expect(command.safeParse({ type: 'review', id: 1, saved: true }).success).toBe(false)
  expect(command.safeParse({ type: 'review', id: 1, notes: 'Call back' }).success).toBe(false)
  const event = { type: 'event', job: 1, key: crypto.randomUUID(), date: '2026-01-02' }
  expect(command.safeParse({ ...event, status: 'Applied' }).success).toBe(true)
  expect(command.safeParse({ ...event, status: 'Pending' }).success).toBe(false)
})
it('matches across tracking parameters and never moves an existing listing', async () => {
  const { db } = temporary()
  await execute(db, start(db, ['himalayas'], 'Engineer'), async (input) =>
    Response.json({ jobs: String(input).endsWith('page=1') ? [him] : [] }),
  )
  act(db, { type: 'review', id: 1, dismissed: true })
  await run(db, { jobs: [job] })
  expect(workspace(db).runs[0].fresh).toBe(0)
  db.$client.exec('DELETE FROM page_cache; UPDATE provider SET next_request=0')
  await run(db, { jobs: [{ ...job, url: url + 'other' }] })
  expect(workspace(db).runs[0].outcome).toBe('failed')
  expect(workspace(db).jobs).toMatchObject([
    { dismissed: true, links: [{ url: him.applicationLink }, { url }] },
  ])
})
it.each(codes)('checks valid, empty, malformed and throttled %s responses', async (code) => {
  const { db } = temporary()
  const adapter = adapters[code]
  expect(adapter.parse(samples[code], '1', 'example').jobs[0].title).toBe(job.jobTitle)
  expect(adapter.parse(empty[code], '1', 'example').jobs).toEqual([])
  expect(() => adapter.parse({ jobs: [{}], data: [{}] }, '1', 'example')).toThrow()
  await execute(
    db,
    start(db, [code], 'Backend', careerPages),
    async () => new Response(null, { status: 429 }),
  )
  expect(workspace(db).runs[0]).toMatchObject({
    outcome: 'failed',
    sources: [{ error: 'Provider rate limit reached' }],
  })
})
it('refuses unusable responses and leaves the original link intact', async () => {
  const { db } = temporary()
  await run(db, { jobs: [{}] })
  expect(workspace(db).runs[0].outcome).toBe('failed')
  await execute(db, start(db, ['himalayas'], 'Engineer'), async (input) =>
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

it('remembers the last search, uses the current profile and keeps the original inputs for retries', () => {
  const { db } = temporary()
  expect(() => act(db, { type: 'adhoc', criteria: search })).toThrow(/Settings/)
  act(db, { type: 'profile', profile })
  const weekly = { ...search, days: 7 }
  act(db, { type: 'adhoc', criteria: weekly })
  act(db, { type: 'profile', profile: { ...profile, country: 'Chile' } })
  expect(workspace(db)).toMatchObject({ defaults: { ...criteria, days: 7 }, preferences })
  const changed = {
    ...preferences,
    roles: 'Designer',
    exclude: 'casino',
    maxYears: 3,
    levels: ['Junior' as const],
  }
  act(db, { type: 'adhoc', criteria: { ...weekly, ...changed } })
  db.$client.exec("UPDATE run_source SET status='failed' WHERE run_id=1")
  act(db, { type: 'retry', id: 1 })
  const state = workspace(db)
  expect(state.runs[0].input).toEqual(state.runs[2].input)
  expect(state.runs[1].input).toMatchObject({
    profile: { country: 'Chile' },
    criteria: { ...changed, days: 7 },
  })
  expect(state.defaults).toEqual({ ...criteria, days: 7 })
  expect(state.preferences).toEqual(changed)
})

it('saves a profile before the first search and checks the range against its experience', () => {
  const { db } = temporary()
  const initial = { ...emptyPreferences, careerPages: suggestedLinks }
  expect(workspace(db).preferences).toEqual(initial)
  act(db, { type: 'profile', profile })
  expect(workspace(db)).toMatchObject({
    profile,
    preferences: initial,
    defaults: criteria,
  })
  expect(() => act(db, { type: 'adhoc', criteria: { ...search, minYears: 3 } })).toThrow(
    rangeMessage,
  )
  expect(workspace(db).runs).toHaveLength(0)
  expect(workspace(db).preferences).toEqual(initial)
  act(db, { type: 'adhoc', criteria: { ...search, minYears: 3, maxYears: 4 } })
  expect(workspace(db).runs[0].input.criteria).toMatchObject({ minYears: 3, maxYears: 4 })
})

it('keeps the last exclusions as a preference and drops desired technologies', () => {
  const { db } = temporary()
  const { country, ...background } = profile
  const current = { ...criteria, ...preferences, exclude: 'casino' }
  db.$client
    .prepare('INSERT INTO profile VALUES(1,?,?,?)')
    .run(country, JSON.stringify(background), JSON.stringify({ ...current, technologies: 'Go' }))
  const state = workspace(db)
  expect(state.preferences).toEqual({ ...preferences, exclude: 'casino' })
  expect(state.defaults).toEqual(criteria)
  act(db, { type: 'profile', profile })
  const row = db.$client.prepare('SELECT preferences FROM profile').pluck().get() as string
  expect(JSON.parse(row)).toEqual(current)
  act(db, { type: 'adhoc', criteria: { ...state.defaults, ...state.preferences } })
  // Career pages without links stay selected but do not run.
  expect(workspace(db).runs[0].input.criteria).toEqual({ ...current, sources: jobBoards })
})

it('reads older defaults and drops obsolete per-search overrides without changing history', async () => {
  const { db } = temporary()
  const legacy = {
    ...criteria,
    technologies: 'Go',
    exclude: 'casino',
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
  const old = { name: 'Earlier', profile, criteria: legacy }
  db.$client
    .prepare(
      "INSERT INTO search_run(batch,input_snapshot,started_at,finished_at,outcome) VALUES('old',?,1,1,'failed')",
    )
    .run(JSON.stringify(old))
  db.$client
    .prepare("INSERT INTO run_source(run_id,provider_id,status) VALUES(1,?,'failed')")
    .run(codes.indexOf('jobicy') + 1)
  const state = workspace(db)
  expect(state.preferences).toMatchObject({
    roles: 'Backend',
    exclude: 'casino',
    arrangements: ['Remote'],
    levels: ['Trainee', 'Entry-level', 'Junior'],
  })
  expect(state.defaults).toEqual({ ...criteria, sources: ['jobicy'] })
  const fetcher = async () =>
    Response.json({
      jobs: [
        {
          ...job,
          jobGeo: 'US',
          jobLevel: 'Junior',
          jobDescription: '5 years of experience with Go',
        },
      ],
    })
  await execute(
    db,
    act(db, { type: 'adhoc', criteria: { ...state.defaults, ...state.preferences } }).batch!,
    fetcher,
  )
  await execute(db, act(db, { type: 'retry', id: 1 }).batch!, fetcher)
  const runs = workspace(db).runs
  expect(runs[1].input.criteria).toMatchObject(state.preferences)
  expect(runs[1].input.criteria).not.toHaveProperty('technologies')
  expect(runs[1].matched).toBe(0)
  expect(runs[0].input).toEqual(old)
  expect(runs[0].matched).toBe(1)
})
