'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  Eye,
  EyeOff,
  MapPin,
  RefreshCw,
  Undo2,
  X,
  Building2,
} from 'lucide-react'
import Link from 'next/link'
import { defaults, pageSize, readFilters, serialize, type Filters } from '@/lib/filters'
import type { Progress } from '@/lib/runner'
import type { Results } from '@/lib/browse'
import { get, review, age, dateTime } from '@/components/client'
import { Job, Mark } from '@/components/job'
import { Toolbar } from '@/components/filters'
import { Lookout } from '@/components/lookout'

export default function Jobs() {
  const [filters, set] = useState<Filters>()
  const [offset, page] = useState(0)
  const [status, progress] = useState<Progress>()
  const [starting, start] = useState(false)
  const [data, load] = useState<Results>()
  const [selected, select] = useState<Results['items'][number]>()
  const [notice, notify] = useState<{ id: number; hidden: boolean }>()
  const [error, fail] = useState('')
  const [revision, update] = useState(0)
  const since = useRef(0)
  const sequence = useRef(0)
  const run = status?.run
  const busy = starting || (!!run && !run.finished)

  const check = useCallback(async () => {
    try {
      progress(await get<Progress>('/api/sync'))
    } catch {
      fail('Could not check refresh progress.')
    }
  }, [])
  useEffect(() => {
    let query = location.search
    try {
      if (!query) query = localStorage.getItem('findchamba.filters') ?? ''
      const key = 'findchamba.lastVisit'
      const now = Date.now()
      // Keep a stable cutoff across reloads and the Sources page in this tab.
      const previous = Number(localStorage.getItem(key))
      const session = Number(sessionStorage.getItem(key))
      const idle = now - previous > 30 * 60 * 1000
      since.current = (!idle && session) || previous || now
      sessionStorage.setItem(key, String(since.current))
      localStorage.setItem(key, String(now))
    } catch {}
    const initial = readFilters(new URLSearchParams(query)).data ?? defaults
    void Promise.resolve().then(() => {
      set(initial)
      void check()
    })
    const focus = () => {
      void check()
      update((n) => n + 1)
    }
    window.addEventListener('focus', focus)
    return () => window.removeEventListener('focus', focus)
  }, [check])
  useEffect(() => {
    if (!busy) return
    const timer = setInterval(check, 1200)
    return () => clearInterval(timer)
  }, [busy, check])
  useEffect(() => {
    if (!filters) return
    const params = serialize(filters)
    history.replaceState(null, '', params.size ? '/?' + params : '/')
    try {
      localStorage.setItem('findchamba.filters', serialize({ ...filters, view: 'all' }).toString())
    } catch {}
  }, [filters])
  useEffect(() => {
    if (!filters) return
    const params = serialize(filters)
    params.set('since', String(since.current))
    params.set('offset', String(offset))
    const token = ++sequence.current
    get<Results>('/api/jobs?' + params)
      .then((result) => {
        if (sequence.current !== token) return
        if (offset && offset >= result.total) {
          page(Math.max(0, offset - pageSize))
          return
        }
        load(result)
      })
      .catch((e) => fail(e.message))
  }, [filters, offset, run?.done, run?.finished, revision])
  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => notify(undefined), 6000)
    return () => clearTimeout(timer)
  }, [notice])
  async function refresh() {
    start(true)
    fail('')
    try {
      progress(
        await get<Progress>('/api/sync', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
        }),
      )
    } catch {
      fail('Could not start refresh. Please try again.')
    } finally {
      start(false)
    }
  }
  function changed(id: number, hidden: boolean) {
    select(undefined)
    notify({ id, hidden })
    update((n) => n + 1)
  }
  async function toggle(id: number, hidden: boolean, undo = false) {
    try {
      await review(id, hidden ? 'dismiss' : 'restore')
      changed(id, hidden)
      if (undo) notify(undefined)
    } catch {
      fail('Could not save this change.')
    }
  }
  function move(next: number) {
    page(next)
    window.scrollTo(0, 0)
  }
  const refreshButton = (
    <button className="primary" disabled={busy} onClick={refresh}>
      <RefreshCw size={16} className={busy ? 'spin' : ''} />
      {busy ? 'Refreshing' : 'Refresh jobs'}
    </button>
  )
  if (!filters || !data || !status)
    return (
      <main className="jobs">
        <p className="loading">{error || 'Loading jobs…'}</p>
      </main>
    )
  const first = !run && !data.available
  const change = (next: Filters) => {
    page(0)
    set(next)
  }
  const hidden = filters.view === 'hidden'
  const showNew = !hidden && (data.fresh > 0 || filters.view === 'new')
  const noHiddenJobs = hidden && !data.hidden
  return (
    <main className="jobs">
      <div className="title-row">
        <div className="jobs-heading">
          <h1>
            {hidden ? 'Not interested' : 'Jobs'}
            {!first && <span className="job-count"> ({data.total.toLocaleString()})</span>}
          </h1>
          <div className="sub" aria-live="polite">
            {busy ? (
              <>
                <span className="dot" />
                Checking boards · {run?.done ?? 0} of {status.total}
              </>
            ) : (
              <>
                <Building2 size={15} />
                {status.total} company boards
                {!!run?.checked && (
                  <span tabIndex={0} data-tooltip={dateTime(run.checked)}>
                    {' '}
                    · Updated {age(run.checked).toLowerCase()}
                  </span>
                )}
              </>
            )}
            {run && !!(run.failed || run.partial || run.interrupted) && (
              <Link href="/sources" className="error">
                {run.interrupted
                  ? 'Interrupted'
                  : run.failed
                    ? run.failed + ' failed'
                    : run.partial + ' partial'}
              </Link>
            )}
          </div>
        </div>
        {!first && (
          <button
            className="hidden-jobs"
            onClick={() => change({ ...filters, view: hidden ? 'all' : 'hidden' })}
          >
            {hidden ? (
              <>
                <ArrowLeft size={15} />
                Back to jobs
              </>
            ) : (
              <>
                <EyeOff size={15} />
                Not interested{data.hidden > 0 && ' (' + data.hidden.toLocaleString() + ')'}
              </>
            )}
          </button>
        )}
        {!first && refreshButton}
      </div>
      {error && <p role="alert">{error}</p>}
      <Toolbar filters={filters} set={change} results={data} />
      {first ? (
        <section className="panel empty first">
          <Lookout />
          <h2>Find your next role</h2>
          <p>Refresh to load tech jobs directly from company career pages.</p>
          {refreshButton}
        </section>
      ) : (
        <>
          {showNew && (
            <div className="summary">
              <button
                className={'new ' + (filters.view === 'new' ? 'on' : '')}
                aria-pressed={filters.view === 'new'}
                onClick={() => change({ ...filters, view: filters.view === 'new' ? 'all' : 'new' })}
              >
                {data.fresh} new since your last visit{filters.view === 'new' && <X size={14} />}
              </button>
            </div>
          )}
          <section className="panel">
            {!data.total && (
              <div className="empty">
                <h2>
                  {noHiddenJobs
                    ? 'No hidden jobs'
                    : busy
                      ? 'Checking company boards…'
                      : !data.available
                        ? 'No jobs loaded yet'
                        : 'No matching jobs'}
                </h2>
                <p>
                  {noHiddenJobs
                    ? 'Jobs you mark as not interested will appear here.'
                    : busy
                      ? 'You can browse as soon as jobs arrive.'
                      : !data.available
                        ? 'Check Sources for details or refresh again.'
                        : 'Try a different combination of filters.'}
                </p>
                {!busy && !!data.available && !noHiddenJobs && (
                  <button
                    className="text"
                    onClick={() => change(hidden ? { ...defaults, view: 'hidden' } : defaults)}
                  >
                    Reset filters
                  </button>
                )}
              </div>
            )}
            {data.items.map((item) => (
              <div className={'row ' + (item.opened ? 'opened' : '')} key={item.id}>
                <a
                  className="job"
                  href={'/jobs/' + item.id + '?board=' + encodeURIComponent(item.board)}
                  onClick={(e) => {
                    if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return
                    e.preventDefault()
                    select(item)
                    load({
                      ...data,
                      items: data.items.map((i) => (i.id === item.id ? { ...i, opened: true } : i)),
                    })
                  }}
                >
                  <Mark name={item.employer} />
                  <div className="info">
                    <h3>
                      {item.title}
                      {item.fresh && !item.opened && <em className="fresh">New</em>}
                    </h3>
                    <div className="meta">
                      <span>{item.employer}</span>
                      <span className="place">
                        <MapPin size={14} />
                        {item.location[0] || 'Location unknown'}
                        {item.location.length > 1 ? ' +' + (item.location.length - 1) : ''}
                      </span>
                    </div>
                    <div className="tags">
                      {[...item.roles, ...item.levels, item.arrangement]
                        .filter(Boolean)
                        .map((v) => (
                          <span key={v}>{v}</span>
                        ))}
                    </div>
                  </div>
                  <div className="when">
                    <span data-tooltip={dateTime(item.posted ?? item.discovered)}>
                      {!item.posted && 'Found '}
                      {age(item.posted ?? item.discovered)}
                    </span>
                    {item.opened && (
                      <span>
                        <Eye size={14} />
                        Opened
                      </span>
                    )}
                  </div>
                </a>
                <button
                  className="icon hide"
                  onClick={() => toggle(item.id, !hidden)}
                  aria-label={(hidden ? 'Restore ' : 'Not interested in ') + item.title}
                  data-tooltip={hidden ? 'Restore' : 'Not interested'}
                >
                  {hidden ? <Undo2 /> : <X />}
                </button>
              </div>
            ))}
          </section>
          {data.total > pageSize && (
            <div className="pages">
              <button disabled={!offset} onClick={() => move(offset - pageSize)}>
                <ArrowLeft />
                Previous
              </button>
              {offset + 1}–{Math.min(data.total, offset + pageSize)} of {data.total}
              <button
                disabled={offset + pageSize >= data.total}
                onClick={() => move(offset + pageSize)}
              >
                Next
                <ArrowRight />
              </button>
            </div>
          )}
        </>
      )}
      {selected && (
        <Job
          id={selected.id}
          board={selected.board}
          close={() => {
            select(undefined)
            update((n) => n + 1)
          }}
          updated={(hidden) => changed(selected.id, hidden)}
        />
      )}
      {notice && (
        <div className="toast" role="status">
          {notice.hidden ? 'Job hidden' : 'Job restored'}
          <button onClick={() => toggle(notice.id, !notice.hidden, true)}>Undo</button>
        </div>
      )}
    </main>
  )
}
