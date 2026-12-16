import { setTimeout as sleep } from 'node:timers/promises'
import { eq } from 'drizzle-orm'
import { ZodError } from 'zod'
import { cancel } from './actions'
import { recordPage, type Run } from './catalog'
import { expire, type DB } from './db'
import { activeSources, codes, isCareer, providerId, type Code, InputError } from './model'
import { adapters, type Page } from './providers'
import { runs } from './tables'

type Cached = { page: Page; seen: number }
type Gate = { retry_after: number; next_request: number }
type Context = { db: DB; request: typeof fetch; signal: AbortSignal }
class RateLimit extends Error {
  constructor(public until: number) {
    super('Provider rate limit reached')
  }
}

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
  { db, signal, request }: Context,
  code: Code,
  query: string,
  cursor: string,
): Promise<Cached> {
  const adapter = adapters[code],
    id = providerId(code),
    url = adapter.url(query, cursor)
  const conn = db.$client
  const cached = conn
    .prepare(
      'SELECT fetched_at,page FROM page_cache WHERE provider_id=? AND query=? AND expires_at>?',
    )
    .get(id, url.href, Date.now()) as { fetched_at: number; page: string } | undefined
  if (cached) return { page: JSON.parse(cached.page), seen: cached.fetched_at }
  const gate = conn
    .prepare('SELECT retry_after,next_request FROM provider WHERE id=?')
    .get(id) as Gate
  if (gate.retry_after > Date.now()) throw new RateLimit(gate.retry_after)
  await sleep(
    Math.max(0, gate.next_request - Date.now()) + Math.floor(Math.random() * 100),
    undefined,
    { signal },
  )
  signal.throwIfAborted()
  const seen = Date.now()
  conn.prepare('UPDATE provider SET next_request=? WHERE id=?').run(seen + adapter.interval, id)
  const timeout = AbortSignal.timeout(10000)
  const response = await request(url, {
    cache: 'no-store',
    redirect: adapter.redirectCursor ? 'manual' : 'error',
    headers: { Accept: adapter.html ? 'text/html' : 'application/json' },
    signal: AbortSignal.any([signal, timeout]),
  })
  if (response.status === 429 || (!response.ok && response.headers.has('Retry-After'))) {
    const retry = response.headers.get('Retry-After')?.trim()
    const now = Date.now()
    const time = retry && /^\d+$/.test(retry) ? now + Number(retry) * 1000 : Date.parse(retry ?? '')
    const until = Math.max(now + 1000, time || now + 60000) + Math.floor(Math.random() * 1000)
    conn.prepare('UPDATE provider SET retry_after=? WHERE id=?').run(until, id)
    throw new RateLimit(until)
  }
  if (response.status === 404 && isCareer(code)) throw new InputError('Career page not found')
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
  signal.throwIfAborted()
  // A portal can still advertise expired jobs. Pass them to recordPage for cleanup,
  // but keep only current listings in the reusable copy.
  const now = Date.now()
  const jobs = page.jobs.filter((job) => (job.expires ?? Infinity) > now)
  const expires = Math.min(seen + adapter.reuse, ...jobs.map((j) => j.expires ?? Infinity))
  if (expires > Date.now())
    conn
      .prepare('INSERT OR REPLACE INTO page_cache VALUES(?,?,?,?,?)')
      .run(id, url.href, seen, expires, JSON.stringify({ ...page, jobs }))
  return { page, seen }
}

function finish(db: DB, run: Run, id: number, error?: unknown, boards: string[] = []) {
  const reason =
    error instanceof RateLimit || error instanceof InputError
      ? error.message
      : error instanceof ZodError || error instanceof SyntaxError
        ? 'Unusable provider response'
        : error instanceof Error && error.name === 'TimeoutError'
          ? 'Request timed out'
          : 'Could not load source'
  const message = boards.length
    ? `${reason} (${boards[0]}${boards.length > 1 ? ` and ${boards.length - 1} more` : ''})`
    : reason
  db.$client
    .transaction(() => {
      const update = db.$client.prepare(
        "UPDATE run_source SET status=?,error=?,retry_after=? WHERE run_id=? AND provider_id=? AND status='running'",
      )
      if (
        !update.run(
          error ? 'failed' : 'completed',
          error ? message : null,
          error instanceof RateLimit ? error.until : null,
          run.id,
          id,
        ).changes
      )
        return
      const states = db.$client
        .prepare('SELECT status FROM run_source WHERE run_id=?')
        .pluck()
        .all(run.id)
      if (states.includes('running')) return
      const outcome = states.includes('failed')
        ? states.includes('completed')
          ? 'partial'
          : 'failed'
        : 'completed'
      db.$client
        .prepare(
          "UPDATE search_run SET outcome=?,finished_at=max(started_at,?) WHERE id=? AND outcome='running'",
        )
        .run(outcome, Date.now(), run.id)
    })
    .immediate()
}

async function searchSource(ctx: Context, code: Code, group: Run[]) {
  const adapter = adapters[code],
    id = providerId(code)
  // Share even empty or failed requests within a batch. Only successes persist.
  const fetched = new Map<string, Promise<Cached>>()
  for (const run of group) {
    if (!activeSources(run.input.criteria).includes(code)) continue
    const failed: { query: string; error: unknown }[] = []
    const terms = { ...run.input.criteria, country: run.input.profile.country }
    for (const query of adapter.queries(terms)) {
      try {
        let cursor: string | undefined = '1'
        for (let i = 0; i < adapter.pages && cursor; i++) {
          ctx.signal.throwIfAborted()
          const key: string = adapter.url(query, cursor).href
          if (!fetched.has(key)) fetched.set(key, pageFor(ctx, code, query, cursor))
          const cached: Cached = await fetched.get(key)!
          ctx.signal.throwIfAborted()
          recordPage(ctx.db, run, id, cached.page.jobs, cached.seen)
          cursor = cached.page.next
        }
      } catch (error) {
        if (ctx.signal.aborted) return
        failed.push({ query, error })
        // Career boards are independent, so one missing board must not hide the others.
        if (error instanceof RateLimit || !isCareer(code)) break
      }
    }
    // A rate limit applies to the whole provider, other failures to the boards that had them.
    const error = failed[0]?.error
    const boards = isCareer(code) && !(error instanceof RateLimit) ? failed.map((f) => f.query) : []
    finish(ctx.db, run, id, error, boards)
  }
}

const active = new Map<string, AbortController>()
// Closing the tab between creation and execution must not strand a running batch.
export function watchStart(db: DB, batch: string) {
  setTimeout(() => {
    if (!active.has(batch)) cancel(db, batch)
  }, 30000).unref()
}
const queues = new Map<Code, Promise<void>>()
export function stop(db: DB, batch: string) {
  active.get(batch)?.abort()
  cancel(db, batch)
}
export async function execute(db: DB, batch: string, request = fetch, disconnect?: AbortSignal) {
  if (active.has(batch)) return
  const group = db
    .select()
    .from(runs)
    .where(eq(runs.batch, batch))
    .orderBy(runs.id)
    .all()
    .filter((run) => run.outcome === 'running')
  if (!group.length) return
  const controller = new AbortController()
  active.set(batch, controller)
  const signal = disconnect ? AbortSignal.any([controller.signal, disconnect]) : controller.signal
  const interrupted = () => cancel(db, batch)
  signal.addEventListener('abort', interrupted, { once: true })
  try {
    expire(db)
    const tasks = codes
      .filter((code) => group.some((r) => activeSources(r.input.criteria).includes(code)))
      .map((code) => {
        const task = (queues.get(code) ?? Promise.resolve()).then(() =>
          searchSource({ db, request, signal }, code, group),
        )
        queues.set(
          code,
          task.catch(() => {}),
        )
        return task
      })
    await Promise.all(tasks)
  } finally {
    signal.removeEventListener('abort', interrupted)
    active.delete(batch)
    cancel(db, batch)
  }
}
