'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import {
  Bookmark,
  BriefcaseBusiness,
  ChevronDown,
  CircleUserRound,
  Compass,
  History,
  Layers,
  Play,
  Plus,
  Search,
  X,
} from 'lucide-react'
import { emptyProfile, type Command, type Saved } from '@/lib/model'
import type { Workspace } from '@/lib/workspace'
import type { Reply } from '@/lib/actions'
import { Button } from '@/components/ui/button'
import { AlertContext } from '@/components/common'
import { Manual, ProfileForm, SavedList, SearchForm } from '@/components/search'
import { JobCard, JobDetails } from '@/components/job'
import { Landscape } from '@/components/landscape'
import { Progress } from '@/components/progress'

const nav = {
  Discover: Compass,
  'Saved jobs': Bookmark,
  Applications: BriefcaseBusiness,
  History: History,
}
type Section = keyof typeof nav
const tabs = ['New jobs', 'All results', 'Dismissed'] as const
type Tab = (typeof tabs)[number]
type Selection = { run: number } | { batch: string } | null
type Panel = 'profile' | 'manual' | number | null
const descriptions = {
  Discover: 'Search across job boards and see what’s new.',
  'Saved jobs': 'Jobs you bookmarked for later.',
  Applications: 'Review your applications and follow-ups.',
  History: 'Revisit any search or repeat it with the same inputs.',
}
function Brand() {
  return (
    <div className="flex items-center gap-2 text-[22px] font-[800] tracking-[-1px]">
      <svg width="36" height="36" viewBox="0 0 36 36" fill="none" aria-hidden="true">
        <rect width="36" height="36" rx="11" fill="#087869" />
        <path
          d="M10 25V14a4 4 0 0 1 4-4h9M10 18h8"
          stroke="white"
          strokeWidth="3.6"
          strokeLinecap="round"
        />
        <path d="m25 14 2 5 5 2-5 2-2 5-2-5-5-2 5-2Z" fill="#c8f283" />
      </svg>
      <span>
        Find<span className="text-primary">Chamba</span>
      </span>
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
  const [profile, update] = useState(emptyProfile)
  const [section, setSection] = useState<Section>('Discover')
  const [tab, setTab] = useState<Tab>('New jobs')
  const [selected, select] = useState<Selection>(null)
  const [panel, setPanel] = useState<Panel>(null)
  const [error, setError] = useState('')
  const [editing, edit] = useState<Saved>()
  const [version, bump] = useState(0)
  const [pending, setPending] = useState(false)
  const sequence = useRef(0)
  const loaded = useRef(false)
  const running = data?.runs.find((r) => r.outcome === 'running')?.batch
  const busy = !!running || pending
  const refresh = useCallback(async () => {
    const seq = ++sequence.current
    const res = await fetch('/api', { cache: 'no-store' })
    if (!res.ok) throw new Error('Could not open the local database.')
    const snapshot: Workspace = await res.json()
    if (seq !== sequence.current) return
    if (!loaded.current) {
      update(snapshot.profile)
      loaded.current = true
    }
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
    if (!running) return
    const interval = setInterval(() => refresh().catch(report), 500)
    return () => clearInterval(interval)
  }, [running, refresh])
  function showRun(id: number) {
    select({ run: id })
    setTab('New jobs')
    setSection('Discover')
    window.scrollTo(0, 0)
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
    const starts = c.type === 'adhoc' || c.type === 'run' || c.type === 'repeat'
    if (starts) setPending(true)
    try {
      const reply = await post(c)
      if (c.type === 'profile' || c.type === 'save' || c.type === 'adhoc') update(c.profile)
      if (reply.batch) {
        select({ batch: reply.batch })
        setSection('Discover')
        setTab('New jobs')
        void execute(reply.batch)
        window.scrollTo(0, 0)
      }
      await refresh()
      return reply
    } catch (e) {
      report(e)
    } finally {
      if (starts) setPending(false)
    }
  }
  function open(id: number) {
    setPanel(id)
    void send({ type: 'review', id, view: true })
  }
  function close() {
    setPanel(null)
    setError('')
  }
  function reset() {
    edit(undefined)
    bump((v) => v + 1)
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
  const discover = section === 'Discover'
  const batch = selected && 'batch' in selected ? selected.batch : data.runs[0]?.batch
  const group = data.runs.filter((r) =>
    selected && 'run' in selected ? r.id === selected.run : r.batch === batch,
  )
  const results = data.jobs.filter(
    (j) => !j.dismissed && j.results.some((v) => group.some((r) => r.id === v.runId)),
  )
  const lists = {
    'New jobs': results.filter((j) =>
      j.results.some((v) => v.fresh && group.some((r) => r.id === v.runId)),
    ),
    'All results': results,
    Dismissed: data.jobs.filter((j) => j.dismissed),
  }
  const [visible, title, empty] = discover
    ? [
        lists[tab],
        tab === 'Dismissed'
          ? 'No dismissed jobs'
          : !group.length
            ? 'Ready to find your next role?'
            : busy
              ? 'Searching job boards…'
              : tab === 'New jobs'
                ? 'No new jobs'
                : 'No matches',
        tab === 'Dismissed'
          ? 'Jobs you dismiss will appear here.'
          : !group.length
            ? 'Enter your target roles and country, then search to see matching jobs here.'
            : busy
              ? 'Results will appear as each source responds.'
              : results.length
                ? 'Switch to All results to revisit known jobs.'
                : 'Review the run details or adjust your filters.',
      ]
    : section === 'Saved jobs'
      ? [
          data.jobs.filter((j) => j.saved && !j.dismissed),
          'No saved jobs',
          'Bookmark a job to find it here.',
        ]
      : [
          data.jobs.filter((j) => j.attempts.length || j.title),
          'No applications yet',
          'Track a job from its details or add one manually.',
        ]
  const detail = data.jobs.find((j) => j.id === panel)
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
                    setSection(name)
                    if (name === 'Discover') {
                      select(null)
                      setTab('New jobs')
                    }
                  }}
                >
                  <Icon size={17} />
                  {name}
                </button>
              )
            })}
          </nav>
          <Button variant="outline" className="ml-auto" onClick={() => setPanel('profile')}>
            <CircleUserRound />
            My profile
            <ChevronDown />
          </Button>
        </div>
      </header>
      <main className="shell">
        <div className="intro">
          <div>
            <h1>{section}</h1>
            <p>{descriptions[section]}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <Button variant="outline" onClick={() => setPanel('manual')}>
              <Plus />
              Add job
            </Button>
            {discover && (
              <Button
                disabled={busy || !data.searches.length}
                onClick={() => send({ type: 'run' })}
              >
                <Play fill="currentColor" />
                Run all searches
              </Button>
            )}
          </div>
        </div>
        {!panel && notice}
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
                    <button
                      className="link mb-2"
                      onClick={() => {
                        select({ batch })
                        setSection('Discover')
                        setTab('New jobs')
                      }}
                    >
                      View combined results
                    </button>
                  )}
                  <Progress runs={items} send={send} busy={busy} select={showRun} />
                </div>
              )
            })}
          </div>
        ) : (
          <div className={discover ? 'workspace' : ''}>
            {discover && (
              <aside className="stack">
                <SavedList data={data} send={send} edit={edit} busy={busy} />
                <SearchForm
                  key={editing?.id ? 'edit' + editing.id : 'new' + version}
                  initial={data.defaults}
                  profile={profile}
                  update={update}
                  send={send}
                  busy={busy}
                  editing={editing}
                  reset={reset}
                />
                {!data.searches.length && (
                  <p className="flex items-start gap-2 px-2 text-[13px]">
                    <Layers size={16} className="mt-0.5 shrink-0" />
                    Save a search to enable Run all searches.
                  </p>
                )}
              </aside>
            )}
            <div className="stack min-w-0">
              {discover && (
                <>
                  <div className="tabs">
                    {tabs.map((t) => (
                      <button key={t} aria-pressed={t === tab} onClick={() => setTab(t)}>
                        {t}
                        <span className="count">{lists[t].length}</span>
                      </button>
                    ))}
                  </div>
                  {group.length > 0 && tab !== 'Dismissed' && (
                    <Progress runs={group} send={send} busy={busy} select={showRun} />
                  )}
                </>
              )}
              {visible.map((job) => (
                <JobCard
                  job={job}
                  key={job.id}
                  group={discover && tab !== 'Dismissed' ? group : []}
                  open={() => open(job.id)}
                  send={send}
                  showRun={showRun}
                />
              ))}
              {!visible.length && (
                <div className="panel empty">
                  {discover && !group.length && tab !== 'Dismissed' ? (
                    <Landscape />
                  ) : (
                    <Search className="text-primary" size={30} />
                  )}
                  <h2>{title}</h2>
                  <p>{empty}</p>
                </div>
              )}
            </div>
          </div>
        )}
      </main>
      <AlertContext.Provider value={notice}>
        {panel === 'profile' && <ProfileForm initial={profile} send={send} close={close} />}
        {panel === 'manual' && <Manual send={send} close={close} open={open} />}
        {detail && (
          <JobDetails
            job={detail}
            key={detail.id}
            group={discover ? group : []}
            send={send}
            close={close}
          />
        )}
      </AlertContext.Provider>
    </>
  )
}
