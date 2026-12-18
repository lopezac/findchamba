import { expect, it, vi } from 'vitest'
import { temporary } from './helpers'
import { start, execute, progress } from '../lib/runner'
import { detail, review } from '../lib/catalog'
import { browse } from '../lib/browse'
import { changeBlacklist } from '../lib/blacklist'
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

it('filters current and future listings by normalized employer without changing job state', async () => {
  const { db, file } = temporary()
  const query = (filters: Partial<Filters> = {}) => browse(db, { ...defaults, ...filters }, 0, 0)
  const company = { ...directory[0], name: 'Chelsea-Labs' }
  await execute(db, start(db)!, async () => Response.json({ jobs: [job] }), [company])
  expect(query()).toMatchObject({ total: 0, blacklisted: 1, facets: {} })
  const shown = { showBlacklisted: true }
  const { id, discovered } = query(shown).items[0]
  expect(query(shown).facets.level).toEqual({ Junior: 1 })
  expect(query({ country: 'DE' }).blacklisted).toBe(0)
  review(db, id, 'dismiss')
  expect(query(shown)).toMatchObject({ total: 0, hidden: 1, blacklisted: 0 })
  expect(query({ showDismissed: true })).toMatchObject({ total: 0, blacklisted: 1 })
  changeBlacklist(db, { action: 'remove', name: 'CHELSEA LABS' })
  expect(query({ showDismissed: true }).items).toMatchObject([{ id, discovered, dismissed: true }])

  changeBlacklist(db, { action: 'save', name: 'Example', reason: 'Sample reason' })
  changeBlacklist(db, { action: 'save', name: 'EX.AMPLE', reason: 'Updated reason' })
  const boards = [
    { ...directory[0], name: 'Ex. ample', board: 'first' },
    { ...directory[0], name: 'Example Plus', board: 'second', provider: 'ashby' as const },
  ]
  db.$client.exec('UPDATE provider SET next_request=0')
  await execute(
    db,
    start(db)!,
    async (url) =>
      Response.json({
        jobs: String(url).includes('ashby')
          ? [{ id: 'other', title: 'Backend Engineer', jobUrl: 'https://example.org/jobs/4' }]
          : [jobs[1]],
      }),
    boards,
  )
  expect(query()).toMatchObject({ total: 1, blacklisted: 1, items: [{ employer: 'Example Plus' }] })
  const rename = { action: 'rename', name: 'Example' } as const
  expect(changeBlacklist(db, { ...rename, newName: 'PAV.AGO' })).toBe(false)
  expect(changeBlacklist(db, { ...rename, newName: 'Example Plus' })).toBe(true)
  expect(query()).toMatchObject({ total: 1, blacklisted: 1, items: [{ employer: 'Ex. ample' }] })
  expect(query().blacklist).toContainEqual({
    key: 'exampleplus',
    name: 'Example Plus',
    reason: 'Updated reason',
  })
  changeBlacklist(db, { action: 'reason', name: 'Example Plus', reason: 'New reason' })
  changeBlacklist(db, { action: 'rename', name: 'Example Plus', newName: 'Example+' })
  db.$client.close()
  const reopened = openDatabase(file)
  try {
    const results = browse(reopened, { ...defaults, showDismissed: true }, 0, 0)
    expect(results).toMatchObject({ total: 2, blacklisted: 1 })
    expect(results.blacklist).toEqual([
      { key: 'anyoneai', name: 'Anyone AI', reason: '' },
      { key: 'bairesdev', name: 'BairesDev', reason: '' },
      { key: 'example', name: 'Example+', reason: 'New reason' },
      { key: 'pasito', name: 'Pasito', reason: '' },
      { key: 'pavago', name: 'Pavago', reason: '' },
    ])
  } finally {
    reopened.$client.close()
  }
})
