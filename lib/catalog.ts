import { createHash } from 'node:crypto'
import { eq, sql } from 'drizzle-orm'
import { sqliteTable, integer, text } from 'drizzle-orm/sqlite-core'
import { classify } from './match'
import {
  boardKey,
  isBlocked,
  InputError,
  type Company,
  type Posting,
  type ReviewAction,
} from './model'
import type { DB } from './db'

const jobs = sqliteTable('job', {
  id: integer().primaryKey(),
  vacancy: text(),
  discovered: integer().notNull(),
  opened: integer({ mode: 'boolean' }).notNull().default(false),
  dismissed: integer({ mode: 'boolean' }).notNull().default(false),
  applied: integer({ mode: 'boolean' }).notNull().default(false),
})
export type Facts = Omit<Posting, 'description' | 'key' | 'url' | 'expires'> &
  ReturnType<typeof classify>
export type Card = Facts & {
  id: number
  board: string
  sourceKey: string
  discovered: number
  opened: boolean
  dismissed: boolean
  applied: boolean
  seen: number
}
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

// Commit small groups so browsing can continue even during a large board refresh.
export function recordBatch(db: DB, run: number, company: Company, posts: Posting[], seen: number) {
  writeBatch(
    db,
    run,
    boardKey(company),
    posts
      .filter((p) => !isBlocked(p.employer))
      .map((post) => ({
        post: { ...post, employer: company.name },
        seen,
      })),
  )
}

export type Listing = { post: Posting; seen: number; fingerprint?: string }
export function writeBatch(db: DB, run: number, board: string, batch: Listing[]) {
  const conn = db.$client
  const lookup = conn.prepare('SELECT job_id FROM listing WHERE board=? AND source_key=?').pluck()
  const find = conn.prepare('SELECT id FROM job WHERE vacancy=?').pluck()
  const create = conn.prepare('INSERT INTO job(vacancy,discovered) VALUES (?,?)')
  const write =
    conn.prepare(`INSERT INTO listing(board,source_key,job_id,url,facts,description,seen,expires,refresh_id,fingerprint)
    VALUES (?,?,?,?,?,?,?,?,?,?) ON CONFLICT(board,source_key) DO UPDATE SET
    url=excluded.url, facts=excluded.facts, description=excluded.description,
    seen=excluded.seen, expires=excluded.expires,refresh_id=excluded.refresh_id,fingerprint=excluded.fingerprint,active=1`)
  const rows = batch.map(({ post: p, seen, fingerprint }) => {
    const { key, url, description, expires, ...data } = p
    const facts: Facts = { ...data, ...classify(p) }
    return {
      seen,
      fingerprint,
      vacancy: vacancyKey(p.postingUrl ?? url),
      key: key ? 'id:' + key : 'url:' + normalizeUrl(url),
      url,
      description,
      expires,
      facts: JSON.stringify(facts),
    }
  })
  conn
    .transaction(() => {
      for (const row of rows) {
        const vacancy = row.vacancy
        const previous = lookup.get(board, row.key) as number | undefined
        const shared = find.get(vacancy) as number | undefined
        if (previous && shared && previous !== shared)
          throw new InputError('Conflicting vacancy identity')
        const id = previous ?? shared ?? create.run(vacancy, Date.now()).lastInsertRowid
        write.run(
          board,
          row.key,
          id,
          row.url,
          row.facts,
          row.description,
          row.seen,
          row.expires ?? null,
          run,
          row.fingerprint ?? null,
        )
      }
    })
    .immediate()
}

const changes = {
  open: { opened: true },
  dismiss: { dismissed: true },
  restore: { dismissed: false },
  apply: { applied: true },
  unapply: { applied: false },
}
export function review(db: DB, id: number, action: ReviewAction) {
  return db.update(jobs).set(changes[action]).where(eq(jobs.id, id)).run().changes
}

export function detail(db: DB, id: number) {
  const job = db.select().from(jobs).where(eq(jobs.id, id)).get()
  if (!job) return null
  const sources = db.all<{
    board: string
    sourceKey: string
    url: string
    description: string
    seen: number
    facts: string
    active: number
  }>(sql`
    SELECT board,source_key AS sourceKey,url,description,seen,facts, active AND (expires IS NULL OR expires > ${Date.now()}) AS active
    FROM listing WHERE job_id=${id} ORDER BY active DESC, seen DESC, board`)
  return {
    ...job,
    sources: sources.map((row) => ({
      ...row,
      active: !!row.active,
      facts: JSON.parse(row.facts) as Facts,
    })),
  }
}
export type Detail = NonNullable<ReturnType<typeof detail>>
