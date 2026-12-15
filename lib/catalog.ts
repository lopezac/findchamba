import { createHash } from 'node:crypto'
import { and, eq, isNull, sql } from 'drizzle-orm'
import type { DB } from './db'
import { jobs, listings, results, runs, sources, support } from './tables'
import { type Command, type Facts, type Posting, InputError } from './model'
import { match } from './match'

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
export function manual(db: DB, c: Extract<Command, { type: 'manual' }>) {
  const vacancy = c.url ? vacancyKey(c.url) : null
  const existing = byVacancy(db, vacancy)
  if (existing) return { job: existing.id, duplicate: true }
  const { id } = db
    .insert(jobs)
    .values({
      title: c.title,
      employer: c.employer,
      notes: c.notes,
      manualUrl: c.url || null,
      vacancy,
      discovered: Date.now(),
    })
    .returning()
    .get()
  return { job: id }
}
function listingKey(p: Posting) {
  return p.key ? 'id:' + hash(p.key) : 'url:' + hash(normalizeUrl(p.url))
}
function identify(db: DB, providerId: number, p: Posting, seen: number, expires: number) {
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
  const data = { facts, url: p.url, seen, expires, availability: 'active' }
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
export function recordPage(
  db: DB,
  run: Run,
  providerId: number,
  page: Posting[],
  seen: number,
  retention: number,
) {
  const running = and(
    eq(sources.runId, run.id),
    eq(sources.providerId, providerId),
    eq(sources.status, 'running'),
  )
  const now = Date.now()
  db.$client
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
        const expires = Math.min(seen + retention, posting.expires ?? Infinity)
        if (expires <= now) {
          // A shorter explicit expiry supersedes earlier facts even when the listing no longer matches.
          db.$client
            .prepare(
              'UPDATE listing SET expires_at=min(expires_at,?) WHERE provider_id=? AND source_key=? AND last_seen_at<=?',
            )
            .run(expires, providerId, listingKey(posting), seen)
          continue
        }
        const evidence = match(posting, run.input, run.started)
        if (!evidence) continue
        const { id: listingId, jobId } = identify(db, providerId, posting, seen, expires)
        const fresh =
          db
            .update(jobs)
            .set({ discovered: now })
            .where(and(eq(jobs.id, jobId), isNull(jobs.discovered)))
            .run().changes > 0
        db.insert(results).values({ runId: run.id, jobId, fresh }).onConflictDoNothing().run()
        db.insert(support)
          .values({ runId: run.id, jobId, listingId, providerId, evidence, evidenceUntil: expires })
          .onConflictDoNothing()
          .run()
      }
    })
    .immediate()
}
