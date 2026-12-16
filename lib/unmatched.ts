import { z } from 'zod'
import type { DB } from './db'
import { codes, missCodes, type Miss, type PostingDetails } from './model'

export const pageSize = 50
// Near misses passed the title check and failed a later filter.
export const unmatchedQuery = z.object({
  runs: z
    .string()
    .regex(/^\d{1,12}(?:,\d{1,12}){0,49}$/)
    .transform((s) => [...new Set(s.split(',').map(Number))]),
  miss: z.enum(['near', 'all', ...(missCodes as [Miss, ...Miss[]])]).default('near'),
  q: z.string().trim().max(100).default(''),
  offset: z.coerce.number().int().min(0).max(1_000_000).default(0),
})
export type UnmatchedQuery = z.infer<typeof unmatchedQuery>
type Row = {
  id: number
  provider_id: number
  url: string
  title: string
  employer: string
  details: string
  outcome: Miss
  detail: string | null
  last_seen_at: number
  tracked: number
}

/** Postings the selected runs scanned and none of them matched, with each one's latest outcome. */
export function unmatched(db: DB, { runs, miss, q, offset }: UnmatchedQuery) {
  const like = '%' + q.replace(/[\\%_]/g, '\\$&') + '%'
  const latest = `
    WITH latest AS (
      SELECT o.posting_id, o.outcome, o.detail,
        row_number() OVER (PARTITION BY o.posting_id ORDER BY o.run_id DESC) AS n,
        max(o.outcome='matched') OVER (PARTITION BY o.posting_id) AS hit
      FROM observation o WHERE o.run_id IN (SELECT value FROM json_each(:runs))
    )
    SELECT p.id, p.provider_id, p.source_key, p.url, p.title, p.employer, p.last_seen_at,
      json_remove(p.details,'$.description','$.tags','$.key') AS details, l.outcome, l.detail
    FROM latest l JOIN posting p ON p.id=l.posting_id
    WHERE l.n=1 AND NOT l.hit AND (:q='' OR p.title LIKE :like ESCAPE '\\'
      OR p.employer LIKE :like ESCAPE '\\')`
  const params = { runs: JSON.stringify(runs), q, like }
  const conn = db.$client
  const counts = Object.fromEntries(
    (
      conn
        .prepare(`SELECT outcome, count(*) AS n FROM (${latest}) GROUP BY outcome`)
        .all(params) as { outcome: Miss; n: number }[]
    ).map((c) => [c.outcome, c.n]),
  ) as Partial<Record<Miss, number>>
  const rows = conn
    .prepare(
      `SELECT u.*, EXISTS (
        SELECT 1 FROM listing li JOIN application a ON a.job_id=li.job_id
        WHERE li.provider_id=u.provider_id AND li.source_key=u.source_key
      ) AS tracked
      FROM (${latest}) u
      WHERE :miss='all' OR (:miss='near' AND u.outcome NOT IN ('role','technology','closed')) OR u.outcome=:miss
      ORDER BY coalesce(json_extract(u.details,'$.posted'),0) DESC, u.title COLLATE NOCASE, u.id
      LIMIT :limit OFFSET :offset`,
    )
    .all({ ...params, miss, limit: pageSize + 1, offset }) as Row[]
  const recorded = !!conn
    .prepare('SELECT 1 FROM observation WHERE run_id IN (SELECT value FROM json_each(?)) LIMIT 1')
    .get(params.runs)
  return {
    recorded,
    counts,
    more: rows.length > pageSize,
    items: rows.slice(0, pageSize).map((r) => ({
      id: r.id,
      code: codes[r.provider_id - 1],
      url: r.url,
      title: r.title,
      employer: r.employer,
      details: JSON.parse(r.details) as Omit<PostingDetails, 'description' | 'tags' | 'key'>,
      miss: r.outcome,
      detail: r.detail,
      seen: r.last_seen_at,
      tracked: !!r.tracked,
    })),
  }
}
export type Unmatched = ReturnType<typeof unmatched>
export type UnmatchedPosting = Unmatched['items'][number]
