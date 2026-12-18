import type { DB } from './db'
import { blacklist } from './blacklist'
import { employerKey } from './model'
import { groups, periodKeys, pageSize, type Filters, type Group } from './filters'
import type { Card, Facts } from './catalog'
import { eligible } from './location'
import { hour } from './providers/shared'

type Match = {
  id: number
  board: string
  sourceKey: string
  seen: number
  discovered: number
  posted: number | null
}
type Row = Match & {
  employer: string
  expires: number | null
  roles: string
  levels: string
  skills: string
  mode: string
  geo: string
  dismissed: number
  applied: number
}

// Cache only the compact filter columns. The job list, reviews and imports share
// one SQLite connection. Its temporary triggers track committed changes, including
// retirements and rollbacks, without a persistent change log.
const indexes = new WeakMap<DB, Map<number, Row[]>>()
function searchRows(db: DB) {
  const conn = db.$client
  let index = indexes.get(db)
  const initial = !index
  if (!index) {
    index = new Map()
    conn.exec(`
      CREATE TEMP TABLE IF NOT EXISTS changed_job(id INTEGER PRIMARY KEY);
      CREATE TEMP TRIGGER IF NOT EXISTS added AFTER INSERT ON search_listing BEGIN
        INSERT INTO changed_job VALUES (NEW.job_id) ON CONFLICT DO NOTHING;
      END;
      CREATE TEMP TRIGGER IF NOT EXISTS removed AFTER DELETE ON search_listing BEGIN
        INSERT INTO changed_job VALUES (OLD.job_id) ON CONFLICT DO NOTHING;
      END;
      CREATE TEMP TRIGGER IF NOT EXISTS reviewed AFTER UPDATE OF dismissed,applied ON job BEGIN
        INSERT INTO changed_job VALUES (NEW.id) ON CONFLICT DO NOTHING;
      END;`)
  } else {
    for (const id of conn
      .prepare('SELECT id FROM changed_job')
      .pluck()
      .iterate() as Iterable<number>)
      index.delete(id)
  }
  const changed = initial ? '' : 'changed_job c CROSS JOIN'
  const condition = initial ? '' : 'WHERE c.id=l.job_id'
  const rows = conn
    .prepare(
      `
    SELECT l.job_id AS id,j.discovered,j.dismissed,j.applied,l.board,l.source_key AS sourceKey,
      l.seen,l.expires,l.posted,l.roles,l.levels,l.skills,l.mode,l.geo,l.employer
    FROM ${changed} search_listing l CROSS JOIN job j ON j.id=l.job_id ${condition}`,
    )
    .iterate() as Iterable<Row>
  // Common facet combinations and country lists repeat across many employers.
  const strings = new Map<string, string>()
  function intern(key: string) {
    if (strings.size < 20000 && !strings.has(key)) strings.set(key, key)
    return strings.get(key) ?? key
  }
  for (const row of rows) {
    const compact: Row = {
      id: row.id,
      discovered: row.discovered,
      applied: row.applied,
      dismissed: row.dismissed,
      seen: row.seen,
      posted: row.posted,
      expires: row.expires,
      sourceKey: row.sourceKey,
      board: intern(row.board),
      employer: intern(employerKey(row.employer)),
      geo: intern(row.geo),
      roles: intern(row.roles),
      levels: intern(row.levels),
      skills: intern(row.skills),
      mode: intern(row.mode),
    }
    const previous = index.get(row.id)
    if (previous) previous.push(compact)
    else index.set(row.id, [compact])
  }
  conn.exec('DELETE FROM changed_job')
  indexes.set(db, index)
  return index.values()
}

export function browse(db: DB, filters: Filters, since: number, offset: number, limit = pageSize) {
  const companies = blacklist(db)
  const excluded = new Set(companies.map((company) => company.key))
  const now = Date.now()
  const cutoffs = periodKeys.filter(Boolean).map((key) => [key, now - Number(key) * hour] as const)
  const cutoff = cutoffs.find(([key]) => key === filters.posted)?.[1]
  const conn = db.$client
  const first = conn.prepare('SELECT finished FROM refresh WHERE id=1').pluck().get() as
    number | null | undefined
  const boundary = first && since ? Math.max(first, since) : Infinity
  // Adjacent listings share a job. Count it once per facet without storing a set of
  // every matching ID for each option. Only load full facts for the requested page.
  const results: Match[] = []
  const counts = new Map<string, Map<string, { last: number; total: number }>>()
  const count = (group: string, key: string, id: number) => {
    if (!counts.has(group)) counts.set(group, new Map())
    const options = counts.get(group)!
    const entry = options.get(key)
    if (!entry) options.set(key, { last: id, total: 1 })
    else if (entry.last !== id) {
      entry.last = id
      entry.total++
    }
  }
  const locations = new Map<string, boolean | null>()
  const labels = new Map<string, string[]>([['[]', ['Unknown']]])
  function values(json: string): string[] {
    const cached = labels.get(json)
    if (cached) return cached
    const v = JSON.parse(json)
    if (labels.size < 10000) labels.set(json, v)
    return v
  }
  let available = 0,
    hidden = 0,
    applied = 0,
    blacklisted = 0,
    fresh = 0
  let lastHidden, lastApplied, lastBlacklisted, lastFresh
  for (const listings of searchRows(db))
    for (const row of listings) {
      if (row.expires !== null && row.expires <= now) continue
      available++
      const isNew = row.discovered > boundary
      if (filters.view === 'new' && !isNew) continue
      const misses: string[] = []
      let open: boolean | null = true
      if (filters.country) {
        const cached = locations.get(row.geo)
        if (cached === undefined) {
          open = eligible(JSON.parse(row.geo), filters.country)
          locations.set(row.geo, open)
        } else open = cached
        if (!open && !(open === null && filters.unknownCountry)) misses.push('country')
      }
      if (cutoff !== undefined && (row.posted ? row.posted < cutoff : !filters.unknownDate))
        misses.push('posted')
      const roles = values(row.roles)
      if (!filters.role.length && ['Unclassified', 'Unrelated'].includes(roles[0]))
        misses.push('role')
      if (misses.length > 1) continue
      const options: Record<Group, string[]> = {
        role: roles,
        level: values(row.levels),
        skill: values(row.skills),
        mode: [row.mode],
      }
      for (const group of groups) {
        if (filters[group].length && !options[group].some((v) => filters[group].includes(v)))
          misses.push(group)
      }
      const flagged = excluded.has(row.employer)
      const hideDismissed = row.dismissed && !filters.showDismissed
      const hideApplied = row.applied && filters.hideApplied
      if (!misses.length && (!flagged || filters.showBlacklisted)) {
        if (row.dismissed && !hideApplied && lastHidden !== row.id) {
          hidden++
          lastHidden = row.id
        }
        if (row.applied && !hideDismissed && lastApplied !== row.id) {
          applied++
          lastApplied = row.id
        }
      }
      if (hideDismissed || hideApplied) continue
      if (flagged) {
        if (!misses.length && lastBlacklisted !== row.id) {
          blacklisted++
          lastBlacklisted = row.id
        }
        if (!filters.showBlacklisted) continue
      }
      if (!misses.length && isNew && lastFresh !== row.id) {
        fresh++
        lastFresh = row.id
      }
      if (misses.length > 1) continue
      for (const group of groups) {
        if (!misses.length || misses[0] === group)
          for (const value of options[group]) count(group, value, row.id)
      }
      if (open === null && (!misses.length || misses[0] === 'country'))
        count('country', 'Unknown', row.id)
      if (!misses.length || misses[0] === 'posted') {
        if (!row.posted) count('posted', 'Unknown', row.id)
        else for (const [key, time] of cutoffs) if (row.posted >= time) count('posted', key, row.id)
      }
      if (!misses.length) {
        const last = results.at(-1)
        if (
          last?.id === row.id &&
          (last.seen > row.seen || (last.seen === row.seen && last.board <= row.board))
        )
          continue
        if (last?.id === row.id) results[results.length - 1] = row
        else results.push(row)
      }
    }
  results.sort(
    (a, b) =>
      (filters.order === 'posted' ? (b.posted ?? 0) - (a.posted ?? 0) : 0) ||
      b.discovered - a.discovered ||
      b.id - a.id,
  )
  const facets = Object.fromEntries(
    [...counts].map(([group, options]) => [
      group,
      Object.fromEntries([...options].map(([value, entry]) => [value, entry.total])),
    ]),
  ) as Record<string, Record<string, number>>
  const fetchCard =
    conn.prepare(`SELECT l.facts,j.opened,j.dismissed,j.applied FROM listing l JOIN job j
    ON j.id=l.job_id WHERE board=? AND source_key=?`)
  const items = results
    .slice(offset, offset + limit)
    .map(({ id, board, sourceKey, seen, discovered }) => {
      const row = fetchCard.get(board, sourceKey) as {
        facts: string
        opened: number
        dismissed: number
        applied: number
      }
      const facts: Facts = JSON.parse(row.facts)
      return {
        id,
        board,
        sourceKey,
        seen,
        discovered,
        ...facts,
        opened: !!row.opened,
        dismissed: !!row.dismissed,
        applied: !!row.applied,
        fresh: discovered > boundary,
      } satisfies Card & { fresh: boolean }
    })
  return {
    items,
    total: results.length,
    available,
    fresh,
    hidden,
    applied,
    blacklisted,
    blacklist: companies,
    facets,
  }
}
export type Results = ReturnType<typeof browse>
