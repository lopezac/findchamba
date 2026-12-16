import { expect, it, vi } from 'vitest'
import { act } from '../lib/actions'
import { openDatabase } from '../lib/db'
import { codes, type Code } from '../lib/model'
import { adapters } from '../lib/providers'
import { execute } from '../lib/runner'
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
  // Blank technologies search the profile skills as well.
  expect(queries).toEqual(
    expect.arrayContaining(['backend', 'back end', 'back-end', 'python', null]),
  )
  expect(fetcher).toHaveBeenCalledTimes(5)
  const state = workspace(db)
  expect(state.runs.map((r) => r.input.name)).toEqual(['Quick search'])
  expect(state.runs[0].input.criteria).toMatchObject({ roles: 'Backend', technologies: 'Python' })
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
