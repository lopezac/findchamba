'use client'
import { useEffect, useState } from 'react'
import { ArrowDown, ArrowUp, ArrowUpRight, ChevronDown, Search } from 'lucide-react'
import type { Source } from '@/lib/runner'
import { get, dateTime } from '@/components/client'

const statuses = ['Failed', 'Partial', 'Successful', 'Unchecked'] as const
function boardStatus({ status }: Source): (typeof statuses)[number] {
  if (status?.error) return 'Failed'
  if (status?.partial) return 'Partial'
  return status?.checked != null ? 'Successful' : 'Unchecked'
}

const sortValue = {
  Source: (c: Source) => c.name,
  Platform: (c: Source) => c.platform,
  Method: (c: Source) => c.method,
  Status: boardStatus,
}
type Column = keyof typeof sortValue
const columns = Object.keys(sortValue) as Column[]
type Sort = { column: Column; direction: 'ascending' | 'descending' }
const collator = new Intl.Collator('en', { sensitivity: 'base', numeric: true })

export default function Sources() {
  const [sources, set] = useState<Source[]>([])
  const [query, search] = useState('')
  const [status, setStatus] = useState('')
  const [sort, setSort] = useState<Sort>()
  const [error, fail] = useState('')
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>
    let active = true
    async function load() {
      try {
        const data = await get<{ sources: Source[]; refreshing: boolean }>('/api/sources')
        if (!active) return
        set(data.sources)
        if (data.refreshing) timer = setTimeout(load, 2500)
      } catch {
        fail('Could not load sources.')
      }
    }
    void load()
    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [])
  const snapshots = sources.filter((c) => c.snapshot).length
  const term = query.trim().toLowerCase()
  const visible = sources.filter((c) => {
    if (status && boardStatus(c) !== status) return false
    if (!term) return true
    return [c.name, c.board, c.platform, c.method].join(' ').toLowerCase().includes(term)
  })
  if (sort) {
    const value = sortValue[sort.column]
    const order = sort.direction === 'ascending' ? 1 : -1
    visible.sort((a, b) => order * collator.compare(value(a), value(b)))
  }
  function toggleSort(column: Column) {
    if (sort?.column !== column) setSort({ column, direction: 'ascending' })
    else if (sort.direction === 'ascending') setSort({ column, direction: 'descending' })
    else setSort(undefined)
  }
  return (
    <main className="sources">
      <div className="title-row">
        <h1>Sources</h1>
      </div>
      <p className="muted">
        {snapshots} daily snapshots from{' '}
        <a href="https://data.stapply.ai/" target="_blank" rel="noreferrer">
          Stapply
        </a>{' '}
        via{' '}
        <a href="https://github.com/kalil0321/ats-scrapers" target="_blank" rel="noreferrer">
          ats-scrapers
        </a>{' '}
        · {sources.length - snapshots} direct HiringRoom boards{' '}
        <a
          className="external"
          href="https://github.com/lopezac/findchamba/tree/main/sources"
          target="_blank"
          rel="noreferrer"
        >
          Contribute <ArrowUpRight size={15} />
        </a>
      </p>
      <p className="muted">
        Refresh jobs downloads only changed snapshots (about 540 MB for all seven). Each file is
        deleted after processing.
      </p>
      <div className="toolbar">
        <label className="lookup">
          <Search size={18} />
          <input
            type="search"
            aria-label="Search sources"
            placeholder="Source, platform or method"
            value={query}
            onChange={(e) => search(e.target.value)}
          />
        </label>
        <label className="source-status">
          <select
            className={status ? 'filter selected' : 'filter'}
            aria-label="Filter by status"
            value={status}
            onChange={(e) => setStatus(e.target.value)}
          >
            <option value="">All statuses</option>
            {statuses.map((value) => (
              <option key={value}>{value}</option>
            ))}
          </select>
          <ChevronDown size={15} />
        </label>
      </div>
      {error && <p role="alert">{error}</p>}
      {!visible.length && !!sources.length && <p>No matching sources.</p>}
      <div className="panel" hidden={!visible.length}>
        <div className="source-header" role="group" aria-label="Sort sources">
          {columns.map((column) => {
            const direction = sort?.column === column ? sort.direction : undefined
            return (
              <button
                key={column}
                aria-label={direction ? column + ', sorted ' + direction : column}
                data-tooltip={
                  direction === 'descending'
                    ? 'Restore original order'
                    : direction
                      ? 'Sort descending'
                      : 'Sort ascending'
                }
                onClick={() => toggleSort(column)}
              >
                {column}
                {direction === 'ascending' && <ArrowUp size={15} />}
                {direction === 'descending' && <ArrowDown size={15} />}
              </button>
            )
          })}
        </div>
        {visible.map((c) => {
          const result = boardStatus(c)
          return (
            <details key={c.key}>
              <summary>
                <strong>{c.name}</strong>
                <span className="source-platform">
                  <span>{c.platform}</span>
                  <small>{c.method}</small>
                </span>
                {result === 'Failed' || result === 'Partial' ? (
                  <em>{result}</em>
                ) : (
                  <span className="muted">{result}</span>
                )}
                <ChevronDown size={16} />
              </summary>
              <div>
                <p>
                  {c.status?.checked
                    ? (c.snapshot ? 'Snapshot published ' : 'Last checked ') +
                      dateTime(c.status.checked)
                    : 'Not checked yet'}
                  {result === 'Partial' ? ' · Some openings may be missing.' : ''}
                </p>
                {c.rows && <p>{c.rows.toLocaleString()} records in the last complete snapshot</p>}
                {c.status?.error && <p className="error">{c.status.error}</p>}
                <a href={c.url} target="_blank" rel="noreferrer">
                  {c.snapshot ? 'Stapply datasets ↗' : 'Company board ↗'}
                </a>
                <a href={c.endpoint} target="_blank" rel="noreferrer">
                  {c.snapshot ? 'Snapshot manifest ↗' : 'Request URL ↗'}
                </a>
                <a href={c.documentation} target="_blank" rel="noreferrer">
                  Documentation ↗
                </a>
              </div>
            </details>
          )
        })}
      </div>
    </main>
  )
}
