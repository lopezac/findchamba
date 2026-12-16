import { asc, desc } from 'drizzle-orm'
import type { DB } from './db'
import { expire } from './db'
import { settings } from './actions'
import { jobs, listings, attempts, events, runs, results, sources, support } from './tables'
import { codes } from './model'

function groupBy<T>(items: T[], key: (item: T) => number) {
  const map = new Map<number, T[]>()
  for (const item of items) {
    const id = key(item)
    if (!map.has(id)) map.set(id, [])
    map.get(id)!.push(item)
  }
  return (id: number) => map.get(id) ?? []
}
export function workspace(db: DB) {
  expire(db)
  return db.$client.transaction(() => {
    const allResults = db.select().from(results).all()
    const forRun = groupBy(allResults, (r) => r.runId)
    const forJob = groupBy(allResults, (r) => r.jobId)
    const byRun = groupBy(
      db.select().from(sources).orderBy(sources.providerId).all(),
      (s) => s.runId,
    )
    const evidence = groupBy(
      db.select().from(support).orderBy(desc(support.runId)).all(),
      (s) => s.listingId,
    )
    const links = groupBy(
      db
        .select()
        .from(listings)
        .orderBy(asc(listings.providerId))
        .all()
        .map((l) => ({
          id: l.id,
          url: l.url,
          code: codes[l.providerId - 1],
          facts: l.facts,
          seen: l.seen,
          jobId: l.jobId,
          evidence: evidence(l.id),
        })),
      (l) => l.jobId,
    )
    const history = groupBy(
      db.select().from(events).orderBy(asc(events.id)).all(),
      (e) => e.attempt,
    )
    const tracking = groupBy(
      db
        .select()
        .from(attempts)
        .orderBy(desc(attempts.id))
        .all()
        .map((a) => ({
          ...a,
          events: history(a.id),
        })),
      (a) => a.jobId,
    )
    const counts = groupBy(
      db.$client
        .prepare(
          `
    SELECT rl.run_id,rl.provider_id,count(DISTINCT rl.job_id) AS matched,
      count(DISTINCT CASE WHEN r.was_new THEN r.job_id END) AS fresh
    FROM result_listing rl JOIN result r USING(run_id,job_id)
    GROUP BY rl.run_id,rl.provider_id`,
        )
        .all() as { run_id: number; provider_id: number; matched: number; fresh: number }[],
      (s) => s.run_id,
    )
    const unmatched = new Map(
      db.$client
        .prepare(
          "SELECT run_id, count(*) FROM observation WHERE outcome<>'matched' GROUP BY run_id",
        )
        .raw()
        .all() as [number, number][],
    )
    return {
      ...settings(db),
      runs: db
        .select()
        .from(runs)
        .orderBy(desc(runs.id))
        .all()
        .map((r) => ({
          ...r,
          matched: forRun(r.id).length,
          fresh: forRun(r.id).filter((v) => v.fresh).length,
          unmatched: unmatched.get(r.id) ?? 0,
          sources: byRun(r.id).map((s) => {
            const count = counts(r.id).find((v) => v.provider_id === s.providerId)
            return {
              ...s,
              code: codes[s.providerId - 1],
              matched: count?.matched ?? 0,
              fresh: count?.fresh ?? 0,
            }
          }),
        })),
      jobs: db
        .select()
        .from(jobs)
        .orderBy(desc(jobs.id))
        .all()
        .map((j) => ({
          ...j,
          results: forJob(j.id),
          links: links(j.id),
          attempts: tracking(j.id),
        })),
    }
  })()
}
export type Workspace = ReturnType<typeof workspace>
export type Job = Workspace['jobs'][number]
export type HistoryRun = Workspace['runs'][number]
