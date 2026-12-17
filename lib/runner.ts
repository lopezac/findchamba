import { setTimeout as sleep } from 'node:timers/promises'
import { ZodError } from 'zod'
import { recordBatch } from './catalog'
import type { DB } from './db'
import { companies } from './companies'
import {
  boardKey,
  careerCodes,
  careerLink,
  providers,
  snapshotCodes,
  snapshotBoard,
  snapshotPlatforms,
  type SnapshotCode,
  type CareerCode,
  type Company,
  InputError,
} from './model'
import { careers as adapters } from './providers/careers'
import { manifestUrl, syncSnapshots } from './providers/stapply'
import type { Page } from './providers/shared'
type Cached = { page: Page; seen: number }
type Gate = { retry_after: number; next_request: number }
type Context = { db: DB; request: typeof fetch }
const rateLimit = () => new InputError('Provider rate limit reached')

async function readHtml(response: Response) {
  if (!response.body) throw new InputError('Empty provider response')
  const chunks: Uint8Array[] = []
  let size = 0
  const reader = response.body.getReader()
  while (true) {
    const { done, value: chunk } = await reader.read()
    if (done) break
    size += chunk.length
    if (size > 4 * 1024 * 1024) {
      await reader.cancel()
      throw new InputError('Career page too large')
    }
    chunks.push(chunk)
  }
  return Buffer.concat(chunks).toString('utf8')
}

async function pageFor(
  { db, request }: Context,
  code: CareerCode,
  query: string,
  cursor: string,
): Promise<Cached> {
  const adapter = adapters[code],
    url = adapter.url(query, cursor)
  const conn = db.$client
  const cached = conn
    .prepare(
      'SELECT fetched AS fetched_at,page FROM page_cache WHERE provider=? AND url=? AND expires>?',
    )
    .get(code, url.href, Date.now()) as { fetched_at: number; page: string } | undefined
  if (cached) return { page: JSON.parse(cached.page), seen: cached.fetched_at }
  const gate = conn
    .prepare('SELECT retry_after,next_request FROM provider WHERE code=?')
    .get(code) as Gate
  if (gate.retry_after > Date.now()) throw rateLimit()
  await sleep(Math.max(0, gate.next_request - Date.now()) + Math.floor(Math.random() * 100))
  const seen = Date.now()
  conn.prepare('UPDATE provider SET next_request=? WHERE code=?').run(seen + adapter.interval, code)
  const timeout = AbortSignal.timeout(20000)
  const response = await request(url, {
    cache: 'no-store',
    redirect: adapter.redirectCursor ? 'manual' : 'error',
    headers: { Accept: adapter.html ? 'text/html' : 'application/json' },
    signal: timeout,
  })
  if (response.status === 429 || (!response.ok && response.headers.has('Retry-After'))) {
    const retry = response.headers.get('Retry-After')?.trim()
    const now = Date.now()
    const time = retry && /^\d+$/.test(retry) ? now + Number(retry) * 1000 : Date.parse(retry ?? '')
    const until = Math.max(now + 1000, time || now + 60000) + Math.floor(Math.random() * 1000)
    conn.prepare('UPDATE provider SET retry_after=? WHERE code=?').run(until, code)
    throw rateLimit()
  }
  if (response.status === 404) throw new InputError('Career page not found')
  let page: Page
  if (!response.ok) {
    const location = response.headers.get('location')
    const next =
      location && [301, 302, 303, 307, 308].includes(response.status)
        ? adapter.redirectCursor?.(url, location)
        : undefined
    if (!next) throw new InputError('Provider returned HTTP ' + response.status)
    page = { jobs: [], next }
  } else {
    const raw = adapter.html ? await readHtml(response) : await response.json()
    page = adapter.parse(raw, cursor, query)
  }
  // A portal can still advertise expired jobs. Record them for review,
  // but keep only current listings in the reusable copy.
  const now = Date.now()
  const jobs = page.jobs.filter((job) => (job.expires ?? Infinity) > now)
  const expires = Math.min(seen + adapter.reuse, ...jobs.map((j) => j.expires ?? Infinity))
  if (expires > Date.now())
    conn
      .prepare('INSERT OR REPLACE INTO page_cache VALUES(?,?,?,?,?)')
      .run(code, url.href, seen, expires, JSON.stringify({ ...page, jobs }))
  return { page, seen }
}

export function start(db: DB) {
  const conn = db.$client
  conn.prepare('DELETE FROM page_cache WHERE expires<=?').run(Date.now())
  const result = conn.prepare('INSERT OR IGNORE INTO refresh(started) VALUES (?)').run(Date.now())
  return result.changes ? Number(result.lastInsertRowid) : null
}

async function syncBoard(ctx: Context, run: number, company: Company) {
  const { provider, board } = company
  const adapter = adapters[provider]
  const key = boardKey(company)
  const conn = ctx.db.$client
  let cursor: string | undefined = '1',
    partial = false,
    checked = Infinity,
    error: string | null = null
  try {
    for (let n = 0; cursor && n < adapter.pages; n++) {
      const cached: Cached = await pageFor(ctx, provider, board, cursor)
      checked = Math.min(checked, cached.seen)
      const { jobs, next } = cached.page
      partial ||= !!cached.page.partial
      for (let i = 0; i < jobs.length; i += 20) {
        recordBatch(ctx.db, run, company, jobs.slice(i, i + 20), cached.seen)
        await sleep(0)
      }
      cursor = next
    }
    partial ||= !!cursor
  } catch (e) {
    error =
      e instanceof InputError
        ? e.message
        : e instanceof SyntaxError || e instanceof ZodError
          ? 'Unusable provider response'
          : e instanceof Error && e.name === 'TimeoutError'
            ? 'Request timed out'
            : 'Could not refresh board'
  }
  conn
    .transaction(() => {
      // Absence only means withdrawal after a successful, exhaustive scan.
      if (!error && !partial)
        conn.prepare('UPDATE listing SET active=0 WHERE board=? AND refresh_id<>?').run(key, run)
      conn
        .prepare(
          `INSERT INTO board_status VALUES (?,?,?,?,?) ON CONFLICT(board) DO UPDATE SET
      refresh_id=excluded.refresh_id,checked=coalesce(excluded.checked,board_status.checked),
      error=excluded.error,partial=excluded.partial`,
        )
        .run(key, run, error ? null : checked, error, Number(partial))
    })
    .immediate()
}

export async function execute(
  db: DB,
  run: number,
  request = fetch,
  directory?: Company[],
  snapshots: SnapshotCode[] = directory ? [] : snapshotCodes,
) {
  const ctx = { db, request }
  const results = await Promise.allSettled([
    ...(snapshots.length ? [syncSnapshots(db, run, request, snapshots)] : []),
    ...careerCodes.map(async (code) => {
      for (const c of directory ?? companies) if (c.provider === code) await syncBoard(ctx, run, c)
    }),
  ])
  db.$client
    .prepare('UPDATE refresh SET activity=NULL, finished=?, interrupted=? WHERE id=?')
    .run(Date.now(), Number(results.some((r) => r.status === 'rejected')), run)
}

export function progress(db: DB) {
  const row = db.$client
    .prepare(
      `SELECT r.id,r.finished,r.started,r.activity,r.interrupted,count(b.board) AS done,count(b.error) AS failed,
    coalesce(sum(b.partial),0) AS partial, max(b.checked) AS checked
    FROM refresh r LEFT JOIN board_status b ON b.refresh_id=r.id WHERE r.id=(SELECT max(id) FROM refresh)
    GROUP BY r.id`,
    )
    .get() as
    | {
        id: number
        activity: string | null
        finished: number | null
        started: number
        interrupted: number
        done: number
        failed: number
        partial: number
        checked: number | null
      }
    | undefined
  return {
    run: row ?? null,
    total: companies.length + snapshotCodes.length,
    platforms: new Set([...snapshotCodes, ...companies.map((c) => c.provider)]).size,
  }
}
export type Progress = ReturnType<typeof progress>
export function sources(db: DB) {
  const rows = db.$client.prepare('SELECT board,checked,error,partial FROM board_status').all() as {
    board: string
    checked: number | null
    error: string | null
    partial: number
  }[]
  const byBoard = new Map(rows.map((row) => [row.board, row]))
  const imported = db.$client.prepare('SELECT rows FROM snapshot WHERE provider=?').pluck()
  return [
    ...snapshotCodes.map((code) => ({
      name: 'ats-scrapers',
      board: code,
      platform: snapshotPlatforms[code],
      method: 'Stapply snapshot',
      key: snapshotBoard(code),
      url: 'https://data.stapply.ai/',
      endpoint: manifestUrl,
      documentation: 'https://github.com/kalil0321/ats-scrapers',
      rows: imported.get(code) as number | undefined,
      snapshot: true,
      status: byBoard.get(snapshotBoard(code)),
    })),
    ...companies.map((c) => ({
      name: c.name,
      board: c.board,
      platform: providers[c.provider].name,
      method: providers[c.provider].method,
      key: boardKey(c),
      url: careerLink(c),
      endpoint: adapters[c.provider].url(c.board, '1').href,
      documentation: providers[c.provider].documentation,
      rows: undefined,
      snapshot: false,
      status: byBoard.get(boardKey(c)),
    })),
  ]
}
export type Source = ReturnType<typeof sources>[number]
