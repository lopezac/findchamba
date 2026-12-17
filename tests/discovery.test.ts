import { expect, it, vi } from 'vitest'
import { temporary } from './helpers'
import { start, execute, progress } from '../lib/runner'
import { detail, review } from '../lib/catalog'
import { browse } from '../lib/browse'
import { defaults, type Filters } from '../lib/filters'
import { openDatabase } from '../lib/db'
import { type Company } from '../lib/model'
const directory: Company[] = [{ name: 'Example', provider: 'greenhouse', board: 'example' }]
const job = {
  id: 1,
  title: 'Junior Backend Developer',
  location: { name: 'Argentina' },
  absolute_url: 'https://example.org/jobs/1?utm_source=original',
  content: 'TypeScript',
}
const jobs = [
  job,
  { ...job, id: 2, title: 'Full Stack Developer', absolute_url: 'https://example.org/jobs/2' },
  { ...job, id: 3, title: 'Sales Director', absolute_url: 'https://example.org/jobs/3' },
]
it('syncs without filters, reuses pages, and keeps discovery independent of opening or dismissal', async () => {
  const { db, file } = temporary()
  const fetcher = vi.fn(async () => Response.json({ jobs }))
  const run = start(db)!
  expect(start(db)).toBeNull()
  await execute(db, run, fetcher, directory)
  const query = (f: Partial<Filters>) => browse(db, { ...defaults, ...f }, 0, 0)
  expect(query({}).total).toBe(2)
  const filter = {
    level: ['Entry', 'Junior'],
    role: ['Backend', 'Full-stack', 'Software Engineering'],
  }
  const results = query(filter)
  expect(results.total).toBe(1)
  expect(results.facets.level.Unknown).toBe(1)
  expect(query({ ...filter, level: ['Junior', 'Unknown'] }).total).toBe(2)
  expect(query({ role: ['Unrelated'] }).total).toBe(1)
  expect(query({ country: 'DE' }).total).toBe(0)
  const { id, discovered } = results.items[0]
  review(db, id, 'open')
  review(db, id, 'dismiss')
  expect(query({})).toMatchObject({ total: 1, hidden: 1, items: [{ dismissed: false }] })
  expect(query({ showDismissed: true })).toMatchObject({
    total: 2,
    hidden: 1,
    facets: { level: { Junior: 1, Unknown: 1 } },
  })
  expect(query({ ...filter, showDismissed: true }).items).toMatchObject([{ id, dismissed: true }])
  expect(query({ country: 'DE', showDismissed: true })).toMatchObject({ total: 0, hidden: 0 })
  await execute(db, start(db)!, fetcher, directory)
  expect(fetcher).toHaveBeenCalledTimes(1)
  db.$client.close()
  const reopened = openDatabase(file)
  try {
    expect(detail(reopened, id)).toMatchObject({
      opened: true,
      dismissed: true,
      discovered,
      sources: [{ url: job.absolute_url }],
    })
  } finally {
    reopened.$client.close()
  }
})

it('keeps previous results on rate limits and retires absent listings only on a complete response', async () => {
  const { db } = temporary()
  const sync = (response: Response) => execute(db, start(db)!, async () => response, directory)
  await sync(Response.json({ jobs }))
  db.$client.exec('DELETE FROM page_cache;UPDATE provider SET next_request=0')
  await sync(new Response('', { status: 429, headers: { 'Retry-After': '30' } }))
  expect(progress(db).run?.failed).toBe(1)
  expect(browse(db, defaults, 0, 0).total).toBe(2)
  const blocked = vi.fn()
  await execute(db, start(db)!, blocked, directory)
  expect(blocked).not.toHaveBeenCalled()
  db.$client.exec('UPDATE provider SET next_request=0,retry_after=0')
  await sync(Response.json({ jobs: [] }))
  expect(browse(db, defaults, 0, 0).total).toBe(0)
  expect(detail(db, 1)?.sources[0].active).toBe(false)
})

it('counts new vacancies once across boards and never combines their separate filter evidence', async () => {
  const { db } = temporary()
  const boards: Company[] = [...directory, { name: 'Example', board: 'example', provider: 'ashby' }]
  await execute(db, start(db)!, async () => Response.json({ jobs: [] }), boards)
  db.$client.exec(
    'DELETE FROM page_cache;UPDATE provider SET next_request=0;UPDATE refresh SET finished=10',
  )
  const other = {
    id: 'alt',
    title: 'Senior Frontend Engineer',
    jobUrl: 'https://example.org/jobs/1',
  }
  await execute(
    db,
    start(db)!,
    async (url) => Response.json({ jobs: [String(url).includes('ashby') ? other : job] }),
    boards,
  )
  const results = browse(db, defaults, 20, 0)
  expect(results).toMatchObject({ total: 1, fresh: 1 })
  expect(detail(db, results.items[0].id)?.sources).toHaveLength(2)
  expect(browse(db, { ...defaults, role: ['Frontend'], level: ['Junior'] }, 20, 0).total).toBe(0)
  review(db, results.items[0].id, 'dismiss')
  const newJobs = { ...defaults, view: 'new' } as const
  expect(browse(db, newJobs, 20, 0)).toMatchObject({ total: 0, fresh: 0, hidden: 1 })
  expect(browse(db, { ...newJobs, showDismissed: true }, 20, 0)).toMatchObject({
    total: 1,
    fresh: 1,
    hidden: 1,
  })
})

it('leaves legacy databases untouched and recovers an interrupted refresh on restart', () => {
  const { db, file } = temporary()
  start(db)
  db.$client.close()
  const reopened = openDatabase(file)
  try {
    expect(progress(reopened).run?.interrupted).toBe(1)
    reopened.$client.exec('PRAGMA application_id=0;PRAGMA user_version=7')
  } finally {
    reopened.$client.close()
  }
  expect(() => openDatabase(file)).toThrow('compatible')
})
