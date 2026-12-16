import { createHash } from 'node:crypto'
import { and, eq, isNull, sql } from 'drizzle-orm'
import type { DB } from './db'
import { jobs, listings, postings, results, runs, sources, support } from './tables'
import { type Facts, type Posting, type Rejection, InputError } from './model'
import { assess, isMatch } from './match'

const hash = (value: string) => createHash('sha256').update(value).digest('hex')
export function normalizeUrl(raw: string) {
  const url = new URL(raw)
  for (const k of [...url.searchParams.keys()]) {
    if (/^(utm_.+|gclid|fbclid|gh_src)$/i.test(k)) url.searchParams.delete(k)
  }
  url.searchParams.sort()
  url.pathname = url.pathname.replace(/\/+$/, '')
  return url.toString()
}
function vacancyKey(raw: string) {
  const url = new URL(normalizeUrl(raw))
  // A company homepage, generic board, or application form cannot identify a vacancy.
  const generic = /(?:^|\/)(?:jobs?|positions?|careers?|openings?|apply|vacancies)?$/i.test(
    url.pathname,
  )
  if (
    generic &&
    !/[?&](?:id|job(?:_?id)?|gh_jid|position|vacancy|posting|requisition)=.+/i.test(url.search) &&
    !/\d/.test(url.hash)
  )
    return null
  return hash(url.toString())
}
function byVacancy(db: DB, key: string | null) {
  return key ? db.select().from(jobs).where(eq(jobs.vacancy, key)).get() : undefined
}
function listingKey(p: Posting) {
  return p.key ? 'id:' + hash(p.key) : 'url:' + hash(normalizeUrl(p.url))
}
function identify(db: DB, providerId: number, p: Posting, seen: number) {
  const key = listingKey(p)
  const vacancy = vacancyKey(p.url)
  const old = db
    .select()
    .from(listings)
    .where(and(eq(listings.providerId, providerId), eq(listings.key, key)))
    .get()
  let job = byVacancy(db, vacancy)
  if (old) {
    if (job && job.id !== old.jobId) throw new InputError('Conflicting vacancy identity')
    job = db.select().from(jobs).where(eq(jobs.id, old.jobId)).get()
    if (job?.vacancy && vacancy && job.vacancy !== vacancy)
      throw new InputError('Vacancy URL changed for an existing listing')
    if (job && !job.vacancy && vacancy)
      db.update(jobs).set({ vacancy }).where(eq(jobs.id, job.id)).run()
  }
  job ??= db.insert(jobs).values({ vacancy }).returning().get()
  const { title, employer, location, offsets, arrangement, seniority, posted, terms } = p
  const facts: Facts = { title, employer, location, offsets, arrangement, seniority, posted, terms }
  const data = { facts, url: p.url, seen }
  if (old && old.seen <= seen) db.update(listings).set(data).where(eq(listings.id, old.id)).run()
  return (
    old ??
    db
      .insert(listings)
      .values({ ...data, jobId: job.id, providerId, key })
      .returning()
      .get()
  )
}

export type Run = typeof runs.$inferSelect
/** Records every posting of a page once per source, and the run's outcome for each. */
export function recordPage(db: DB, run: Run, providerId: number, page: Posting[], seen: number) {
  const running = and(
    eq(sources.runId, run.id),
    eq(sources.providerId, providerId),
    eq(sources.status, 'running'),
  )
  const now = Date.now()
  const conn = db.$client
  // A cached page never overwrites details from a later request.
  const keep = conn.prepare(`
    INSERT INTO posting(provider_id,source_key,url,title,employer,details,first_seen_at,last_seen_at)
    VALUES (?,?,?,?,?,?,?,?)
    ON CONFLICT(provider_id,source_key) DO UPDATE SET url=excluded.url, title=excluded.title,
      employer=excluded.employer, details=excluded.details, last_seen_at=excluded.last_seen_at
    WHERE excluded.last_seen_at>posting.last_seen_at`)
  const find = conn.prepare('SELECT id FROM posting WHERE provider_id=? AND source_key=?').pluck()
  const observe = conn.prepare(
    'INSERT INTO observation(run_id,posting_id,outcome,detail) VALUES (?,?,?,?) ON CONFLICT DO NOTHING',
  )
  conn
    .transaction(() => {
      if (
        !db
          .update(sources)
          .set({ scanned: sql`${sources.scanned}+${page.length}` })
          .where(running)
          .run().changes
      )
        return
      for (const posting of page) {
        const result = assess(posting, run.input, run.started)
        if (!result) continue
        const key = listingKey(posting)
        const { url, title, employer, ...details } = posting
        keep.run(providerId, key, url, title, employer, JSON.stringify(details), seen, seen)
        const postingId = find.get(providerId, key)
        // Sources may still list a vacancy after its closing date.
        const outcome: typeof result =
          (posting.expires ?? Infinity) <= now
            ? ({ miss: 'closed', detail: 'Closed ' + day(posting.expires!) } satisfies Rejection)
            : result
        if (!isMatch(outcome)) {
          observe.run(run.id, postingId, outcome.miss, outcome.detail)
          continue
        }
        observe.run(run.id, postingId, 'matched', null)
        const { id: listingId, jobId } = identify(db, providerId, posting, seen)
        const fresh =
          db
            .update(jobs)
            .set({ discovered: now })
            .where(and(eq(jobs.id, jobId), isNull(jobs.discovered)))
            .run().changes > 0
        db.insert(results).values({ runId: run.id, jobId, fresh }).onConflictDoNothing().run()
        db.insert(support)
          .values({ runId: run.id, jobId, listingId, providerId, evidence: outcome })
          .onConflictDoNothing()
          .run()
      }
    })
    .immediate()
}
const day = (time: number) => new Date(time).toISOString().slice(0, 10)

/** The job of a recorded posting, created with its listing when it never matched. */
export function promote(db: DB, postingId: number) {
  const row = db.select().from(postings).where(eq(postings.id, postingId)).get()
  if (!row) throw new InputError('Record no longer available')
  const { url, title, employer, details, providerId, lastSeen } = row
  return identify(db, providerId, { ...details, url, title, employer }, lastSeen).jobId
}
