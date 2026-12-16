'use client'

import Image from 'next/image'
import { useCallback, useEffect, useRef, useState } from 'react'
import {
  ArrowLeft,
  BriefcaseBusiness,
  Compass,
  EyeOff,
  History,
  Search,
  SearchX,
  Settings,
  X,
} from 'lucide-react'
import type { Command } from '@/lib/model'
import type { Job, HistoryRun, Workspace } from '@/lib/workspace'
import type { Reply } from '@/lib/actions'
import { Button } from '@/components/ui/button'
import { AlertContext } from '@/components/common'
import { SearchForm } from '@/components/search'
import { JobResults } from '@/components/job'
import { Landscape } from '@/components/landscape'
import { Settings as SettingsDialog } from '@/components/preferences'
import { Progress, RunSummary } from '@/components/progress'
import { Unmatched } from '@/components/unmatched'

const nav = {
  Discover: Compass,
  Applications: BriefcaseBusiness,
  History: History,
}
type Section = keyof typeof nav
type Selection = { run: number } | { batch: string } | null

function discoverJobs(jobs: Job[], group: HistoryRun[]) {
  const runIds = new Set(group.map((run) => run.id))
  const fresh: Job[] = []
  const known: Job[] = []
  const dismissed: Job[] = []
  for (const job of jobs) {
    if (job.dismissed) {
      dismissed.push(job)
      continue
    }
    const matches = job.results.filter((result) => runIds.has(result.runId))
    if (matches.some((result) => result.fresh)) fresh.push(job)
    else if (matches.length) known.push(job)
  }
  return { fresh, known, dismissed }
}

function Brand() {
  return (
    <div className="flex items-center gap-2 text-[22px] font-[800] tracking-[-1px]">
      <Image src="/icon.svg" width={36} height={36} alt="" unoptimized />
      FindChamba
    </div>
  )
}
async function post(body: Command | { type: 'execute'; batch: string }): Promise<Reply> {
  const res = await fetch('/api', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  const data = await res.json()
  if (!res.ok) throw new Error(data.error)
  return data
}
export default function Home() {
  const [data, setData] = useState<Workspace>()
  const [section, setSection] = useState<Section>('Discover')
  const [showDismissed, setShowDismissed] = useState(false)
  const [showUnmatched, setShowUnmatched] = useState(false)
  const [newOnly, setNewOnly] = useState(false)
  const [selected, select] = useState<Selection>(null)
  const [preferencesOpen, setPreferencesOpen] = useState(false)
  // Sign in with ChatGPT returns to /?chatgpt=<outcome> and reopens Settings.
  const [outcome, setOutcome] = useState<string>()
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)
  const sequence = useRef(0)
  const running = data?.runs.find((r) => r.outcome === 'running')?.batch
  const busy = !!running || pending
  const refresh = useCallback(async () => {
    const seq = ++sequence.current
    const res = await fetch('/api', { cache: 'no-store' })
    if (!res.ok) throw new Error('Could not open the local database.')
    const snapshot: Workspace = await res.json()
    if (seq !== sequence.current) return
    setData(snapshot)
  }, [])
  const report = (e: unknown) =>
    setError(e instanceof Error ? e.message : 'Could not reach FindChamba.')
  useEffect(() => {
    const load = () => refresh().catch(report)
    void Promise.resolve()
      .then(() => refresh())
      .catch(report)
    const interval = setInterval(load, 30000)
    window.addEventListener('focus', load)
    return () => {
      clearInterval(interval)
      window.removeEventListener('focus', load)
    }
  }, [refresh])
  useEffect(() => {
    const result = new URLSearchParams(window.location.search).get('chatgpt')
    if (!result) return
    window.history.replaceState(null, '', window.location.pathname)
    void Promise.resolve().then(() => {
      setOutcome(result)
      setPreferencesOpen(true)
    })
  }, [])
  useEffect(() => {
    if (!running) return
    const interval = setInterval(() => refresh().catch(report), 500)
    return () => clearInterval(interval)
  }, [running, refresh])
  function showResults(selection: Selection) {
    select(selection)
    setShowDismissed(false)
    setShowUnmatched(false)
    setSection('Discover')
    window.scrollTo(0, 0)
  }
  function showRun(id: number) {
    showResults({ run: id })
  }
  async function execute(batch: string) {
    const leave = () =>
      navigator.sendBeacon(
        '/api',
        new Blob([JSON.stringify({ type: 'cancel', batch })], { type: 'application/json' }),
      )
    window.addEventListener('pagehide', leave)
    try {
      await post({ type: 'execute', batch })
    } catch (e) {
      report(e)
      await post({ type: 'cancel', batch }).catch(report)
    } finally {
      window.removeEventListener('pagehide', leave)
      await refresh().catch(report)
    }
  }
  async function send(c: Command) {
    setError('')
    const starts = c.type === 'adhoc' || c.type === 'retry'
    if (starts) setPending(true)
    try {
      const reply = await post(c)
      if (reply.batch) {
        showResults({ batch: reply.batch })
        void execute(reply.batch)
      }
      await refresh()
      return reply
    } catch (e) {
      report(e)
    } finally {
      if (starts) setPending(false)
    }
  }
  function close() {
    setPreferencesOpen(false)
    setOutcome(undefined)
    setError('')
  }
  const notice = error && (
    <div role="alert" className="flex gap-2 items-center rounded-lg p-3 bg-red-50 mb-3">
      {error}
      <button className="ml-auto" aria-label="Dismiss error" onClick={() => setError('')}>
        <X size={16} />
      </button>
    </div>
  )
  if (!data) return <main className="mt-20">{notice || 'Opening FindChamba…'}</main>
  const ready = !!data.profile.country
  const discover = section === 'Discover'
  const batch = selected && 'batch' in selected ? selected.batch : data.runs[0]?.batch
  const group = data.runs.filter((r) =>
    selected && 'run' in selected ? r.id === selected.run : r.batch === batch,
  )
  const { fresh, known, dismissed } = discoverJobs(data.jobs, group)
  const total = fresh.length + known.length
  const unmatched = group.reduce((n, run) => n + run.unmatched, 0)
  const reviewing = showDismissed || showUnmatched
  const showingResults = discover && !reviewing
  const welcome = showingResults && !group.length
  const resultsKey = showingResults ? group.map((run) => run.id).join(',') : section
  const visible = !discover
    ? data.jobs.filter((job) => job.attempts.length || job.title)
    : showUnmatched
      ? []
      : showDismissed
        ? dismissed
        : newOnly
          ? fresh
          : [...fresh, ...known]

  function emptyState() {
    if (!discover) return ['No applications yet', 'Open a job in Discover and mark it Applied.']
    if (showDismissed)
      return ['No jobs set aside', 'Jobs you mark Not interested will appear here.']
    if (welcome)
      return ready
        ? [
            'Run your first search',
            'Enter target roles or technologies, adjust the filters, then select Search jobs.',
          ]
        : ['Find your next role', 'Add your country to your profile to start searching.']
    if (busy) return ['Searching job boards…', 'Results will appear as each source responds.']
    if (newOnly && known.length)
      return ['No new jobs', 'You’ve already found these jobs in earlier searches.']
    if (group.some((run) => run.matched))
      return ['All jobs set aside', 'Open Not interested to review or restore them.']
    return ['No matches', 'Adjust your filters or check the search details in History.']
  }
  const [title, empty] = emptyState()
  const count = newOnly ? fresh.length : total
  const label = count === 1 ? 'job' : 'jobs'
  return (
    <>
      <header>
        <div className="shell topbar">
          <Brand />
          <nav>
            {(Object.keys(nav) as Section[]).map((name) => {
              const Icon = nav[name]
              return (
                <button
                  key={name}
                  aria-current={name === section ? 'page' : undefined}
                  onClick={() => {
                    if (name === 'Discover') showResults(null)
                    else {
                      setSection(name)
                      setNewOnly(false)
                    }
                  }}
                >
                  <Icon size={17} />
                  {name}
                </button>
              )
            })}
          </nav>
          <Button variant="ghost" className="ml-auto px-2" onClick={() => setPreferencesOpen(true)}>
            <Settings />
            Settings
          </Button>
        </div>
      </header>
      <main className="shell">
        {!discover && <h1 className="intro">{section}</h1>}
        {!preferencesOpen && notice}
        {section === 'History' ? (
          <div className="stack">
            {!data.runs.length && (
              <div className="panel empty">
                <History size={30} />
                <h2>No searches yet</h2>
                <p>Start a search in Discover.</p>
              </div>
            )}
            {Array.from(new Set(data.runs.map((r) => r.batch))).map((batch) => {
              const items = data.runs.filter((r) => r.batch === batch)
              return (
                <div key={batch}>
                  {items.length > 1 && (
                    <button className="link mb-2" onClick={() => showResults({ batch })}>
                      View combined results
                    </button>
                  )}
                  <Progress runs={items} send={send} busy={busy} select={showRun} />
                </div>
              )
            })}
          </div>
        ) : (
          <div className={discover ? 'workspace discover' : 'workspace'}>
            {discover && (
              <>
                <h1>Discover</h1>
                <SearchForm
                  initial={{ ...data.defaults, ...data.preferences }}
                  years={data.profile.years}
                  ready={ready}
                  openSettings={() => setPreferencesOpen(true)}
                  send={send}
                  busy={busy}
                />
              </>
            )}
            <div className="stack min-w-0">
              {discover && (
                <>
                  <div className="results-bar">
                    {reviewing ? (
                      <>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            setShowDismissed(false)
                            setShowUnmatched(false)
                          }}
                        >
                          <ArrowLeft />
                          Back to results
                        </Button>
                        <h2>
                          {showUnmatched
                            ? `Not matched (${unmatched})`
                            : `Not interested (${dismissed.length})`}
                        </h2>
                      </>
                    ) : (
                      <>
                        {group.length > 0 && (
                          <h2 aria-live="polite">
                            {newOnly ? `${count} new ${label}` : `${count} ${label} found`}
                            {!newOnly && (
                              <span className="text-secondary font-medium">{` · ${fresh.length} new`}</span>
                            )}
                          </h2>
                        )}
                        <RunSummary runs={group} send={send} busy={busy} select={showRun} />
                        {(group.length > 0 || dismissed.length > 0) && (
                          <div className="results-tools">
                            {group.length > 0 && (
                              <label className="check">
                                <input
                                  type="checkbox"
                                  checked={newOnly}
                                  onChange={(e) => setNewOnly(e.target.checked)}
                                />
                                New jobs only
                              </label>
                            )}
                            {unmatched > 0 && (
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => setShowUnmatched(true)}
                              >
                                <SearchX />
                                Not matched ({unmatched})
                              </Button>
                            )}
                            {dismissed.length > 0 && (
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => setShowDismissed(true)}
                              >
                                <EyeOff />
                                Not interested ({dismissed.length})
                              </Button>
                            )}
                          </div>
                        )}
                      </>
                    )}
                  </div>
                </>
              )}
              {visible.length > 0 && (
                <JobResults
                  key={resultsKey}
                  jobs={visible}
                  group={showingResults ? group : []}
                  send={send}
                  showRun={showRun}
                />
              )}
              {discover && showUnmatched && (
                <Unmatched
                  key={group.map((run) => run.id).join(',')}
                  runs={group.map((run) => run.id)}
                  send={send}
                />
              )}
              {!visible.length && !(discover && showUnmatched) && (
                <div className={welcome ? 'panel empty welcome' : 'panel empty'}>
                  {welcome ? <Landscape /> : <Search className="text-primary" size={30} />}
                  <h2>{title}</h2>
                  <p>{empty}</p>
                  {showingResults && newOnly && known.length > 0 && (
                    <Button className="mt-4" variant="outline" onClick={() => setNewOnly(false)}>
                      Show all jobs
                    </Button>
                  )}
                  {welcome && !ready && (
                    <Button className="mt-4" onClick={() => setPreferencesOpen(true)}>
                      <Settings />
                      Set up profile
                    </Button>
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </main>
      <AlertContext.Provider value={notice}>
        {preferencesOpen && (
          <SettingsDialog initial={data} send={send} close={close} outcome={outcome} />
        )}
      </AlertContext.Provider>
    </>
  )
}
