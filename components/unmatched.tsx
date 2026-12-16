import { useEffect, useState } from 'react'
import { ArrowUpRight, SearchX } from 'lucide-react'
import { misses, missCodes, providers } from '@/lib/model'
import type { Unmatched as Page, UnmatchedPosting, UnmatchedQuery } from '@/lib/unmatched'
import { Brand, today, type Send } from './common'
import { EmployerMark, locationSummary } from './job'
import { Button } from './ui/button'
import { Input } from './ui/input'

type Filter = UnmatchedQuery['miss']
async function load(runs: number[], miss: Filter, q: string, offset: number, signal?: AbortSignal) {
  const params = new URLSearchParams({ runs: runs.join(','), miss, q, offset: String(offset) })
  const res = await fetch('/api/unmatched?' + params, { cache: 'no-store', signal })
  const data = await res.json()
  if (!res.ok) throw new Error(data.error)
  return data as Page
}

/** Postings the search scanned without matching, to check the filters by hand. */
export function Unmatched({ runs, send }: { runs: number[]; send: Send }) {
  const [miss, setMiss] = useState<Filter>('near')
  const [q, setQ] = useState('')
  const [page, setPage] = useState<Page>()
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const ids = runs.join(',')
  useEffect(() => {
    const controller = new AbortController()
    // Wait for typing to pause before searching.
    const timer = setTimeout(() => {
      load(ids.split(',').map(Number), miss, q, 0, controller.signal)
        .then((data) => {
          setPage(data)
          setError('')
        })
        .catch((e) => {
          if (!controller.signal.aborted) setError(e.message || 'Could not load postings.')
        })
    }, 200)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [ids, miss, q])
  async function more() {
    if (!page) return
    setLoading(true)
    try {
      const next = await load(runs, miss, q, page.items.length)
      setPage({ ...next, items: [...page.items, ...next.items] })
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load postings.')
    } finally {
      setLoading(false)
    }
  }
  function tracked(id: number) {
    if (page)
      setPage({
        ...page,
        items: page.items.map((p) => (p.id === id ? { ...p, tracked: true } : p)),
      })
  }
  const counts = page?.counts ?? {}
  const total = (codes: readonly string[]) =>
    codes.reduce((n, code) => n + (counts[code as keyof typeof counts] ?? 0), 0)
  const near = missCodes.filter((code) => !['role', 'technology', 'closed'].includes(code))
  const filters: [Filter, string, number][] = [
    ['near', 'Near misses', total(near)],
    ...missCodes
      .filter((code) => counts[code])
      .map((code): [Filter, string, number] => [code, misses[code], counts[code]!]),
    ['all', 'All', total(missCodes)],
  ]
  return (
    <div className="stack">
      <div className="panel p-3 space-y-3">
        <p className="text-[13px]">
          Postings this search scanned that failed a filter, with the first filter each one failed.
          Near misses had a matching title. Check them in case a filter got it wrong.
        </p>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Filter that failed">
          {filters.map(([value, label, count]) => (
            <Button
              key={value}
              size="sm"
              variant={miss === value ? 'soft' : 'ghost'}
              aria-pressed={miss === value}
              onClick={() => setMiss(value)}
            >
              {label} ({count})
            </Button>
          ))}
        </div>
        <Input
          type="search"
          aria-label="Search titles and employers"
          placeholder="Search titles and employers"
          maxLength={100}
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
      </div>
      {error && (
        <p role="alert" className="rounded-lg p-3 bg-red-50">
          {error}
        </p>
      )}
      {page && !page.items.length && (
        <div className="panel empty">
          <SearchX className="text-primary" size={30} />
          <h2>{page.recorded ? 'No postings here' : 'Not recorded for this search'}</h2>
          <p>
            {page.recorded
              ? 'Try another filter or clear the search.'
              : 'FindChamba keeps unmatched postings for searches run since this version.'}
          </p>
        </div>
      )}
      {!!page?.items.length && (
        <div className="panel job-list">
          {page.items.map((item) => (
            <Row key={item.id} item={item} send={send} tracked={() => tracked(item.id)} />
          ))}
        </div>
      )}
      {page?.more && (
        <Button variant="outline" className="self-center" disabled={loading} onClick={more}>
          Show more
        </Button>
      )}
    </div>
  )
}

function Row({ item, send, tracked }: { item: UnmatchedPosting; send: Send; tracked: () => void }) {
  const [open, setOpen] = useState(false)
  const [date, setDate] = useState(today)
  const [key] = useState(() => crypto.randomUUID())
  const [busy, setBusy] = useState(false)
  const { details } = item
  async function apply() {
    setBusy(true)
    const reply = await send({ type: 'track', posting: item.id, key, date })
    setBusy(false)
    if (reply) tracked()
  }
  return (
    <article className="job-row">
      <EmployerMark name={item.employer} />
      <div className="min-w-0 space-y-1">
        <a
          className="inline-flex items-center gap-1 font-bold text-[15px] leading-tight hover:text-primary"
          href={item.url}
          target="_blank"
          rel="noreferrer"
        >
          {item.title}
          <ArrowUpRight size={14} className="shrink-0" />
        </a>
        <p className="text-[13px] leading-5">
          {[
            item.employer,
            details.arrangement,
            locationSummary(details.location),
            details.seniority?.join(', '),
            details.terms,
            details.posted && 'Listed ' + new Date(details.posted).toLocaleDateString(),
          ]
            .filter(Boolean)
            .join(' · ')}
        </p>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px]">
          <span className="inline-flex items-center gap-1.5">
            <Brand code={item.code} />
            {providers[item.code]}
          </span>
          <span className="tag">{misses[item.miss]}</span>
          {item.detail && <span>{item.detail}</span>}
        </div>
        {open && !item.tracked && (
          <div className="flex flex-wrap items-end gap-2 pt-1">
            <label className="text-[13px]">
              Applied on
              <Input type="date" value={date} required onChange={(e) => setDate(e.target.value)} />
            </label>
            <Button disabled={busy || !date} onClick={apply}>
              Save
            </Button>
            <Button variant="ghost" onClick={() => setOpen(false)}>
              Cancel
            </Button>
          </div>
        )}
      </div>
      {item.tracked ? (
        <span className="tag">In Applications</span>
      ) : (
        !open && (
          <Button variant="outline" size="sm" onClick={() => setOpen(true)}>
            Applied
          </Button>
        )
      )}
    </article>
  )
}
