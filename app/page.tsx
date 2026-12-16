'use client'

import Image from 'next/image'
import { useCallback, useEffect, useRef, useState } from 'react'
import { BriefcaseBusiness, Compass, History, Play, Search, Settings, X } from 'lucide-react'
import type { Command, Saved } from '@/lib/model'
import type { Workspace } from '@/lib/workspace'
import type { Reply } from '@/lib/actions'
import { Button } from '@/components/ui/button'
import { AlertContext } from '@/components/common'
import { SavedList, SearchForm } from '@/components/search'
import { JobResults } from '@/components/job'
import { Landscape } from '@/components/landscape'
import { Preferences } from '@/components/preferences'
import { Progress } from '@/components/progress'

const nav = {
  Discover: Compass,
  Applications: BriefcaseBusiness,
  History: History,
}
type Section = keyof typeof nav
const tabs = ['New jobs', 'All results', 'Dismissed'] as const
type Tab = (typeof tabs)[number]
type Selection = { run: number } | { batch: string } | null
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
  const [tab, setTab] = useState<Tab>('New jobs')
  const [selected, select] = useState<Selection>(null)
  const [preferencesOpen, setPreferencesOpen] = useState(false)
  const [error, setError] = useState('')
  const [editing, edit] = useState<Saved>()
  const [version, bump] = useState(0)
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
  function close() {
    setPreferencesOpen(false)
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
  const ready = !!data.preferences.roles && !!data.profile.country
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
            ? ready
              ? 'Run your first search'
              : 'Find your next role'
            : busy
              ? 'Searching job boards…'
              : tab === 'New jobs'
                ? 'No new jobs'
                : 'No matches',
        tab === 'Dismissed'
          ? 'Jobs you dismiss will appear here.'
          : !group.length
            ? ready
              ? 'Choose your filters and sources, then select Search jobs.'
              : 'Set your country and target roles to start searching.'
            : busy
              ? 'Results will appear as each source responds.'
              : results.length
                ? 'Switch to All results to revisit known jobs.'
                : 'Review the run details or adjust your filters.',
      ]
    : [
        data.jobs.filter((j) => j.attempts.length || j.title),
        'No applications yet',
        'Open a job in Discover and mark it Pending or Applied.',
      ]
  const welcome = discover && !group.length && tab !== 'Dismissed'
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
          <Button variant="ghost" className="ml-auto px-2" onClick={() => setPreferencesOpen(true)}>
            <Settings />
            Preferences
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
          <div className={discover ? 'workspace discover' : 'workspace'}>
            {discover && (
              // The heading shares a row with the tabs on wide screens.
              <div className="side">
                <h1>Discover</h1>
                <aside className="sidebar" aria-label="Search controls">
                  <SearchForm
                    key={editing?.id ? 'edit' + editing.id : 'new' + version}
                    initial={data.defaults}
                    ready={ready}
                    preferences={() => setPreferencesOpen(true)}
                    send={send}
                    busy={busy}
                    editing={editing}
                    reset={reset}
                  />
                </aside>
              </div>
            )}
            <div className="stack min-w-0">
              {discover && (
                <>
                  <div className="tabs-bar">
                    <div className="tabs">
                      {tabs.map((t) => (
                        <button key={t} aria-pressed={t === tab} onClick={() => setTab(t)}>
                          {t}
                          <span className="count">{lists[t].length}</span>
                        </button>
                      ))}
                    </div>
                    {data.searches.length > 0 && (
                      <div className="search-shortcuts">
                        <SavedList data={data} send={send} edit={edit} busy={busy} />
                        <Button
                          variant="outline"
                          disabled={busy || !ready}
                          onClick={() => send({ type: 'run' })}
                        >
                          <Play fill="currentColor" />
                          Run all searches
                        </Button>
                      </div>
                    )}
                  </div>
                  {group.length > 0 && tab !== 'Dismissed' && (
                    <Progress runs={group} send={send} busy={busy} select={showRun} />
                  )}
                </>
              )}
              {visible.length > 0 && (
                <JobResults
                  key={discover ? tab + ':' + group.map((r) => r.id).join(',') : section}
                  jobs={visible}
                  group={discover && tab !== 'Dismissed' ? group : []}
                  send={send}
                  showRun={showRun}
                />
              )}
              {!visible.length && (
                <div className={welcome ? 'panel empty welcome' : 'panel empty'}>
                  {welcome ? <Landscape /> : <Search className="text-primary" size={30} />}
                  <h2>{title}</h2>
                  <p>{empty}</p>
                  {welcome && !ready && (
                    <Button className="mt-4" onClick={() => setPreferencesOpen(true)}>
                      <Settings />
                      Set up preferences
                    </Button>
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </main>
      <AlertContext.Provider value={notice}>
        {preferencesOpen && <Preferences initial={data} send={send} close={close} />}
      </AlertContext.Provider>
    </>
  )
}
