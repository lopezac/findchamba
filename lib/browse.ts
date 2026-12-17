import type { DB } from './db'
import { groups, periods, pageSize, type Filters, type Group } from './filters'
import type { Card, Facts } from './catalog'
import { eligible } from './location'
import { hour } from './providers/shared'

type Row = {
  id: number
  board: string
  facts: string
  seen: number
  discovered: number
  opened: number
  dismissed: number
  applied: number
}
const values = (v: string[]) => (v.length ? v : ['Unknown'])
export function browse(db: DB, filters: Filters, since: number, offset: number, limit = pageSize) {
  const now = Date.now()
  const yesterday = new Date(now)
  yesterday.setDate(yesterday.getDate() - 1)
  yesterday.setHours(0, 0, 0, 0)
  const cutoffs = Object.entries(periods)
    .filter(([key]) => key)
    .map(
      ([key]) =>
        [key, key === 'yesterday' ? yesterday.getTime() : now - Number(key) * hour] as const,
    )
  const cutoff = cutoffs.find(([key]) => key === filters.posted)?.[1]
  const conn = db.$client
  const first = conn.prepare('SELECT finished FROM refresh WHERE id=1').pluck().get() as
    number | null | undefined
  const boundary = first && since ? Math.max(first, since) : Infinity
  const rows = conn
    .prepare(
      `SELECT j.id,j.discovered,j.opened,j.dismissed,j.applied,l.board,l.seen,l.facts
    FROM listing l JOIN job j ON j.id=l.job_id
    WHERE l.active=1 AND (l.expires IS NULL OR l.expires>?) ORDER BY l.seen DESC,l.board`,
    )
    .iterate(now) as Iterable<Row>
  const results = new Map<number, Card>()
  const counts = new Map<string, Map<string, Set<number>>>()
  const count = (group: string, key: string, id: number) => {
    if (!counts.has(group)) counts.set(group, new Map())
    const options = counts.get(group)!
    if (!options.has(key)) options.set(key, new Set())
    options.get(key)!.add(id)
  }
  const hidden = new Set<number>(),
    applied = new Set<number>(),
    fresh = new Set<number>()
  let available = 0
  for (const row of rows) {
    available++
    const facts: Facts = JSON.parse(row.facts)
    const options: Record<Group, string[]> = {
      role: facts.roles,
      level: values(facts.levels),
      skill: values(facts.skills),
      mode: [facts.arrangement ?? 'Unknown'],
    }
    // Count each option with the other filters applied, once per distinct job.
    const misses: string[] = []
    for (const group of groups) {
      if (filters[group].length) {
        if (!options[group].some((v) => filters[group].includes(v))) misses.push(group)
      } else if (group === 'role' && ['Unrelated', 'Unclassified'].includes(facts.roles[0]))
        misses.push(group)
    }
    const open = filters.country ? eligible(facts.geo, filters.country) : true
    if (!open && !(open === null && filters.unknownCountry)) misses.push('country')
    if (cutoff !== undefined && (facts.posted ? facts.posted < cutoff : !filters.unknownDate))
      misses.push('posted')
    const isNew = row.discovered > boundary
    if (row.dismissed || row.applied) {
      if (!misses.length && (filters.view !== 'new' || isNew)) {
        if (row.dismissed) hidden.add(row.id)
        if (row.applied) applied.add(row.id)
      }
      if (!(row.dismissed && filters.showDismissed) && !(row.applied && filters.showApplied))
        continue
    }
    if (!misses.length && isNew) fresh.add(row.id)
    if (filters.view === 'new' && !isNew) continue
    if (misses.length > 1) continue
    for (const group of groups) {
      if (!misses.length || misses[0] === group)
        for (const value of options[group]) count(group, value, row.id)
    }
    if (open === null && (!misses.length || misses[0] === 'country'))
      count('country', 'Unknown', row.id)
    if (!misses.length || misses[0] === 'posted') {
      if (!facts.posted) count('posted', 'Unknown', row.id)
      else for (const [key, time] of cutoffs) if (facts.posted >= time) count('posted', key, row.id)
    }
    if (!misses.length && !results.has(row.id))
      results.set(row.id, {
        id: row.id,
        board: row.board,
        seen: row.seen,
        discovered: row.discovered,
        ...facts,
        opened: !!row.opened,
        dismissed: !!row.dismissed,
        applied: !!row.applied,
      })
  }
  const sorted = [...results.values()].sort(
    (a, b) =>
      (filters.order === 'posted' ? (b.posted ?? 0) - (a.posted ?? 0) : 0) ||
      b.discovered - a.discovered ||
      b.id - a.id,
  )
  const facets = Object.fromEntries(
    [...counts].map(([group, options]) => [
      group,
      Object.fromEntries([...options].map(([value, ids]) => [value, ids.size])),
    ]),
  ) as Record<string, Record<string, number>>
  return {
    items: sorted
      .slice(offset, offset + limit)
      .map((job) => ({ ...job, fresh: job.discovered > boundary })),
    total: results.size,
    available,
    fresh: fresh.size,
    hidden: hidden.size,
    applied: applied.size,
    facets,
  }
}
export type Results = ReturnType<typeof browse>
