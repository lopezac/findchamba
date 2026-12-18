'use client'
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ArrowDown, Flag, MapPin, RefreshCw, Undo2, X, Building2 } from 'lucide-react'
import Link from 'next/link'
import { defaults, pageSize, readFilters, serialize, type Filters } from '@/lib/filters'
import type { Progress } from '@/lib/runner'
import type { Results } from '@/lib/browse'
import { BlacklistDialog } from '@/components/blacklist'
import type { BlacklistChange } from '@/lib/blacklist'
import { employerKey, type ReviewAction } from '@/lib/model'
import { get, review, saveBlacklist, age, date, dateTime, platform } from '@/components/client'
import { JobDetails, Mark } from '@/components/job'
import { RelativeTime } from '@/components/relative-time'
import { Toolbar } from '@/components/filters'
import { Lookout } from '@/components/lookout'

type Action = Exclude<ReviewAction, 'open'>
const progressError = 'Could not check refresh progress.'
const notices = {
  dismiss: { message: 'Job dismissed', undo: 'restore' },
  restore: { message: 'Job restored', undo: 'dismiss' },
  apply: { message: 'Marked as applied', undo: 'unapply' },
  unapply: { message: 'Applied mark removed', undo: 'apply' },
} as const

export default function Jobs() {
  const [filters, set] = useState<Filters>()
  const [limit, setLimit] = useState(pageSize)
  const [loadError, setLoadError] = useState('')
  const [status, progress] = useState<Progress>()
  const [starting, start] = useState(false)
  const [data, load] = useState<Results>()
  const list = useRef<HTMLElement>(null)
  const focusIndex = useRef<number | null>(null)
  const [selected, select] = useState<{ id: number; top: number }>()
  const expandedRow = useRef<HTMLButtonElement>(null)
  const [notice, notify] = useState<{ id: number; action: Action }>()
  const [blacklistDialog, manage] = useState<string>()
  const [error, fail] = useState('')
  const [revision, update] = useState(0)
  const since = useRef(0)
  const run = status?.run
  const busy = starting || (!!run && !run.finished)

  const markOpened = useCallback((id: number) => {
    load(
      (current) =>
        current && {
          ...current,
          items: current.items.map((item) => (item.id === id ? { ...item, opened: true } : item)),
        },
    )
  }, [])
  const collapse = useCallback(() => {
    const row = expandedRow.current
    row?.focus({ preventScroll: true })
    row?.scrollIntoView({ block: 'nearest' })
    select(undefined)
  }, [])
  useLayoutEffect(() => {
    const row = expandedRow.current
    if (!selected || !row) return
    // Closing a long description above this row can move it off screen.
    const top = Math.max(0, Math.min(selected.top, window.innerHeight * 0.4))
    window.scrollBy(0, row.getBoundingClientRect().top - top)
  }, [selected])
  useLayoutEffect(() => {
    const index = focusIndex.current
    if (index === null) return
    focusIndex.current = null
    if (document.activeElement === document.body)
      list.current?.children[index]
        ?.querySelector<HTMLButtonElement>('.job')
        ?.focus({ preventScroll: true })
  }, [data?.items.length])
  useEffect(() => {
    if (!selected) return
    function escape(event: KeyboardEvent) {
      if (event.key === 'Escape' && !event.defaultPrevented) collapse()
    }
    window.addEventListener('keydown', escape)
    return () => window.removeEventListener('keydown', escape)
  }, [selected, collapse])

  const check = useCallback(async () => {
    try {
      progress(await get<Progress>('/api/sync'))
      fail((current) => (current === progressError ? '' : current))
    } catch {
      fail(progressError)
    }
  }, [])
  useEffect(() => {
    let query = location.search
    try {
      if (!query) query = localStorage.getItem('findchamba.filters') ?? ''
      const key = 'findchamba.lastVisit'
      const now = Date.now()
      // Keep a stable cutoff across reloads and navigation in this tab.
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
    // Fetch the visible range together so a refresh or dismissal can't shift jobs between batches.
    params.set('limit', String(limit))
    const controller = new AbortController()
    const { signal } = controller
    let timer: ReturnType<typeof setTimeout>
    async function loadJobs() {
      try {
        const result = await get<Results>('/api/jobs?' + params, { signal })
        if (signal.aborted) return
        setLoadError('')
        select((current) =>
          current && result.items.some((item) => item.id === current.id) ? current : undefined,
        )
        load(result)
      } catch (e) {
        if (!signal.aborted) setLoadError(e instanceof Error ? e.message : 'Could not load jobs.')
      } finally {
        // A single source can commit batches for minutes. Let slow searches finish
        // before scheduling the next one, independently of the progress indicator.
        if (!signal.aborted && run?.finished === null) timer = setTimeout(loadJobs, 4000)
      }
    }
    void loadJobs()
    return () => {
      controller.abort()
      clearTimeout(timer)
    }
  }, [filters, limit, run?.done, run?.finished, revision])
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
  async function toggle(id: number, action: Action, undo = false) {
    try {
      await review(id, action)
      if (action === 'dismiss' || action === 'restore')
        select((current) => (current?.id === id ? undefined : current))
      notify(undo ? undefined : { id, action })
      update((n) => n + 1)
    } catch {
      fail('Could not save this change.')
    }
  }
  async function saveCompany(change: BlacklistChange) {
    await saveBlacklist(change)
    update((n) => n + 1)
  }
  const refreshButton = (
    <button
      className="primary"
      disabled={busy}
      onClick={refresh}
      title="Check HiringRoom and download changed snapshots (about 540 MB for all seven)"
    >
      <RefreshCw size={16} className={busy ? 'spin' : ''} />
      {busy ? 'Refreshing' : 'Refresh jobs'}
    </button>
  )
  if (!filters || !data || !status)
    return (
      <main className="jobs">
        <p className="loading">{error || loadError || 'Loading jobs…'}</p>
        {(error || loadError) && (
          <button
            className="show-more"
            onClick={() => {
              fail('')
              setLoadError('')
              void check()
              update((n) => n + 1)
            }}
          >
            Retry
          </button>
        )}
      </main>
    )
  const first = !run && !data.available
  const change = (next: Filters) => {
    select(undefined)
    focusIndex.current = null
    setLimit(pageSize)
    setLoadError('')
    set(next)
  }
  const hasMore = data.items.length < data.total
  const requestedMore = hasMore && data.items.length < limit
  const loadingMore = requestedMore && !loadError
  const showMore = (event: React.MouseEvent<HTMLButtonElement>) => {
    focusIndex.current = event.detail === 0 ? data.items.length : null
    setLoadError('')
    if (requestedMore) update((n) => n + 1)
    else setLimit(limit + pageSize)
  }
  const blacklist = new Map(data.blacklist.map((company) => [company.key, company]))
  return (
    <main className="jobs">
      <div className="title-row">
        <div className="jobs-heading">
          <h1>
            Jobs
            {!first && <span className="job-count"> ({data.total.toLocaleString()})</span>}
          </h1>
          <div className="sub" aria-live="polite">
            {busy ? (
              <>
                <span className="dot" />
                {run?.activity ?? 'Checking sources'} · {run?.done ?? 0} of {status.total} complete
              </>
            ) : (
              <>
                <Building2 size={15} />
                {status.platforms} platforms
                {!!run?.finished && !run.interrupted && run.done > run.failed && (
                  <span>
                    · Refreshed <RelativeTime time={run.finished} />
                  </span>
                )}
              </>
            )}
            {run && !!(run.failed || run.partial || run.interrupted) && (
              <Link
                href="/sources"
                className="error"
                data-tooltip={
                  run.interrupted || run.failed
                    ? undefined
                    : `Results from ${run.partial} ${run.partial === 1 ? 'source' : 'sources'} may be incomplete. See Sources for details.`
                }
              >
                {run.interrupted
                  ? 'Interrupted'
                  : run.failed
                    ? run.failed + ' failed'
                    : run.partial + ' partial'}
              </Link>
            )}
          </div>
        </div>
        {!first && refreshButton}
      </div>
      {error && <p role="alert">{error}</p>}
      {loadError && !requestedMore && <p role="alert">{loadError}</p>}
      <Toolbar filters={filters} set={change} results={data} showResults={!first} />
      {first ? (
        <section className="panel empty first">
          <Lookout />
          <h2>Find your next role</h2>
          <p>Refresh to download seven daily snapshots (about 540 MB) and check HiringRoom.</p>
          {refreshButton}
        </section>
      ) : (
        <>
          <section className="panel" ref={list}>
            {!data.total && (
              <div className="empty">
                <h2>
                  {busy
                    ? 'Checking sources…'
                    : !data.available
                      ? 'No jobs loaded yet'
                      : 'No matching jobs'}
                </h2>
                <p>
                  {busy
                    ? 'You can browse as soon as jobs arrive.'
                    : !data.available
                      ? 'Check Sources for details or refresh again.'
                      : 'Try a different combination of filters.'}
                </p>
                {!busy && !!data.available && (
                  <button className="text" onClick={() => change(defaults)}>
                    Reset filters
                  </button>
                )}
              </div>
            )}
            {data.items.map((item) => {
              const entry = blacklist.get(employerKey(item.employer))
              const expanded = selected?.id === item.id
              const toggleDismissed = () => toggle(item.id, item.dismissed ? 'restore' : 'dismiss')
              const time = item.posted ?? item.discovered
              return (
                <div className="row" key={item.id}>
                  <h2>
                    <button
                      ref={expanded ? expandedRow : null}
                      className={item.opened ? 'job opened' : 'job'}
                      aria-expanded={expanded}
                      aria-controls={expanded ? 'details-' + item.id : undefined}
                      onClick={(event) => {
                        if (expanded) collapse()
                        else
                          select({
                            id: item.id,
                            top: event.currentTarget.getBoundingClientRect().top,
                          })
                      }}
                    >
                      <Mark name={item.employer} />
                      <span className="info">
                        <span className="job-title">
                          {item.title}
                          {item.fresh && !item.opened && <em className="fresh">New</em>}
                        </span>
                        <span className="meta">
                          <span>{item.employer}</span>
                          {entry && (
                            <span className="blacklisted" data-tooltip={entry.reason || undefined}>
                              <Flag size={12} fill="currentColor" /> Blacklisted
                            </span>
                          )}
                          <span className="place">
                            <MapPin size={14} />
                            {(expanded ? item.location.join(' · ') : item.location[0]) ||
                              'Location unknown'}
                            {!expanded && item.location.length > 1
                              ? ' +' + (item.location.length - 1)
                              : ''}
                          </span>
                        </span>
                        <span className="tags">
                          {[...item.roles, ...item.levels, item.arrangement]
                            .filter(Boolean)
                            .map((v) => (
                              <span key={v}>{v}</span>
                            ))}
                        </span>
                      </span>
                      <span className="when">
                        {item.dismissed && 'Dismissed · '}
                        {item.applied ? 'Applied · ' : item.opened && 'Opened · '}
                        <span data-tooltip={dateTime(time)}>
                          {expanded
                            ? (item.posted ? 'Posted ' : 'Found ') + date(time)
                            : (item.posted ? '' : 'Found ') + age(time)}
                        </span>
                        <span className="job-source">via {platform(item.board).source}</span>
                      </span>
                    </button>
                  </h2>
                  <button
                    className="icon hide"
                    onClick={toggleDismissed}
                    aria-label={(item.dismissed ? 'Restore ' : 'Dismiss ') + item.title}
                    data-tooltip={item.dismissed ? 'Restore' : 'Dismiss'}
                  >
                    {item.dismissed ? <Undo2 /> : <X />}
                  </button>
                  {expanded && (
                    <JobDetails
                      key={JSON.stringify([item.board, item.sourceKey, item.seen])}
                      id={item.id}
                      board={item.board}
                      sourceKey={item.sourceKey}
                      blacklistReason={entry?.reason}
                      toggleBlacklist={() => {
                        if (!entry) manage(item.employer)
                        else
                          void saveCompany({ action: 'remove', name: entry.name }).catch(() =>
                            fail('Could not remove this company from your blacklist.'),
                          )
                      }}
                      hidden={item.dismissed}
                      toggle={toggleDismissed}
                      applied={item.applied}
                      onApply={(applied) => toggle(item.id, applied ? 'apply' : 'unapply')}
                      collapse={collapse}
                      onOpened={markOpened}
                    />
                  )}
                </div>
              )
            })}
          </section>
          {requestedMore && loadError && <p role="alert">{loadError}</p>}
          {hasMore && (
            <button className="show-more" disabled={loadingMore} onClick={showMore}>
              {loadingMore ? 'Loading jobs…' : 'Show more jobs'}
              <ArrowDown size={16} />
            </button>
          )}
        </>
      )}
      {blacklistDialog !== undefined && (
        <BlacklistDialog
          initial={blacklistDialog}
          entries={data.blacklist}
          save={saveCompany}
          close={() => manage(undefined)}
        />
      )}
      {notice && (
        <div className="toast" role="status">
          {notices[notice.action].message}
          <button onClick={() => toggle(notice.id, notices[notice.action].undo, true)}>Undo</button>
        </div>
      )}
    </main>
  )
}
