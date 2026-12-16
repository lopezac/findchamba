import { useRef, useState, type ReactNode } from 'react'
import { ArrowUpRight, CalendarDays, ChevronDown, EyeOff, X, RotateCcw, Undo2 } from 'lucide-react'
import { providers, transitions, type Facts } from '@/lib/model'
import type { Job, HistoryRun } from '@/lib/workspace'
import { Brand, today, type Send } from './common'
import { Button } from './ui/button'
import { Input } from './ui/input'

type Attempt = Job['attempts'][number]
export const latest = (a?: Attempt) => a?.events.findLast((e) => !e.undone)
type Link = Job['links'][number]
function Source({ link }: { link: Link }) {
  if (!link.url) return <span className="tag">{providers[link.code]} · Unavailable</span>
  return (
    <span className="inline-flex items-center gap-1.5 text-[13px]">
      <Brand code={link.code} />
      {link.code === 'himalayas' ? (
        <>
          <a className="link" href="https://himalayas.app" target="_blank" rel="noreferrer">
            Himalayas
          </a>
          <a
            className="link inline-flex items-center"
            href={link.url}
            target="_blank"
            rel="noreferrer"
          >
            Apply
            <ArrowUpRight size={14} />
          </a>
        </>
      ) : (
        <a
          className="link inline-flex items-center"
          href={link.url}
          target="_blank"
          rel="noreferrer"
        >
          {providers[link.code]}
          <ArrowUpRight size={14} />
        </a>
      )}
    </span>
  )
}
function heading(job: Job, links: Link[]) {
  const facts = (links.find((l) => l.facts) ?? job.links.find((l) => l.facts))?.facts
  return {
    title: job.title ?? facts?.title ?? 'Unavailable opportunity #' + job.id,
    employer: job.employer ?? facts?.employer,
    facts,
  }
}
export function locationSummary(locations: string[]) {
  return locations.length > 2 ? `${locations.length} locations` : locations.join(', ')
}

function Location({ facts, unknown }: { facts: Facts; unknown: boolean }) {
  const { arrangement, location, offsets } = facts
  const summary = [
    arrangement,
    locationSummary(location) || 'Unknown location',
    offsets?.length && 'UTC offsets ' + offsets.join(', '),
    location.length && unknown && 'Eligibility unknown',
  ]
    .filter(Boolean)
    .join(' · ')
  if (location.length <= 2) return <p>{summary}</p>
  return (
    <details>
      <summary className="flex items-center gap-1 text-primary">
        <ChevronDown size={15} className="shrink-0" />
        {summary}
      </summary>
      <p className="mt-1">{location.join(', ')}</p>
    </details>
  )
}
function Original({ job }: { job: Job }) {
  return job.manualUrl ? (
    <a
      href={job.manualUrl}
      className="link inline-flex items-center"
      target="_blank"
      rel="noreferrer"
    >
      Original link
      <ArrowUpRight size={14} />
    </a>
  ) : null
}
function Review({ job, send }: { job: Job; send: Send }) {
  return (
    <Button
      size={job.dismissed ? 'sm' : 'icon'}
      variant="ghost"
      aria-label={job.dismissed ? 'Restore' : 'Not interested'}
      title={job.dismissed ? 'Restore' : 'Not interested'}
      onClick={() => send({ type: 'review', id: job.id, dismissed: !job.dismissed })}
    >
      {job.dismissed ? (
        <>
          <RotateCcw />
          Restore
        </>
      ) : (
        <EyeOff />
      )}
    </Button>
  )
}
export function EmployerMark({ name }: { name?: string | null }) {
  const initials = name
    ?.trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word[0])
    .join('')
  return (
    <span aria-hidden="true" className="employer-mark">
      {initials || '?'}
    </span>
  )
}

export function JobResults({
  jobs,
  group,
  send,
  showRun,
}: {
  jobs: Job[]
  group: HistoryRun[]
  send: Send
  showRun: (id: number) => void
}) {
  // Preview without recording a view until the user selects a row.
  const [selection, select] = useState<number | null>()
  const details = useRef<HTMLElement>(null)
  const lastRow = useRef<HTMLButtonElement>(null)
  const [previewId] = useState(jobs[0].id)
  const selected = jobs.find((job) => job.id === selection)
  const job =
    selection === null
      ? undefined
      : (selected ?? jobs.find((item) => item.id === previewId) ?? jobs[0])

  function close() {
    select(null)
    requestAnimationFrame(() => lastRow.current?.focus())
  }

  return (
    <div className="job-results" data-open={!!selected}>
      <div className="panel job-list">
        {jobs.map((item) => (
          <JobCard
            key={item.id}
            job={item}
            group={group}
            active={job?.id === item.id}
            send={send}
            showRun={showRun}
            open={(button) => {
              lastRow.current = button
              select(item.id)
              void send({ type: 'review', id: item.id, view: true })
              requestAnimationFrame(() => {
                details.current?.scrollTo(0, 0)
                details.current?.focus({ preventScroll: true })
                if (window.matchMedia('(max-width: 767px)').matches)
                  details.current?.scrollIntoView({ block: 'start' })
              })
            }}
          />
        ))}
      </div>
      {job && (
        <section
          className="panel job-details"
          aria-label="Job details"
          tabIndex={-1}
          key={job.id}
          ref={details}
          onKeyDown={(e) => {
            if (e.key === 'Escape') close()
          }}
        >
          <JobDetails job={job} group={group} send={send} close={close} />
        </section>
      )}
    </div>
  )
}

function JobCard({
  job,
  group,
  active,
  open,
  send,
  showRun,
}: {
  job: Job
  group: HistoryRun[]
  active: boolean
  open: (button: HTMLButtonElement) => void
  send: Send
  showRun: (id: number) => void
}) {
  const matching = group.filter((r) => job.results.some((result) => r.id === result.runId))
  const links = group.length
    ? job.links.filter((l) => l.evidence.some((s) => matching.some((r) => r.id === s.runId)))
    : job.links
  const { title, employer, facts } = heading(job, links)
  const attempt = job.attempts[0]
  const status = latest(attempt)?.status ?? (attempt || job.title ? 'Untracked' : null)
  const fresh = job.results.some(
    (result) => result.fresh && matching.some((r) => r.id === result.runId),
  )
  return (
    <article className="job-row" data-active={active}>
      <EmployerMark name={employer} />
      <div className="min-w-0">
        <button className="job-title" aria-pressed={active} onClick={(e) => open(e.currentTarget)}>
          {title}
        </button>
        <p className="mt-1 line-clamp-2 text-[13px] leading-5">
          {[employer, facts?.arrangement, facts && locationSummary(facts.location)]
            .filter(Boolean)
            .join(' · ')}
        </p>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-1">
          {links.map((l) => (
            <Source key={l.id} link={l} />
          ))}
          <Original job={job} />
          {fresh && <span className="count">New</span>}
          {job.viewed && <span className="tag">Viewed</span>}
          {status && <span className="tag">{status}</span>}
          {attempt?.followUp && (
            <span className="tag">
              <CalendarDays size={13} />
              Follow up {attempt.followUp}
            </span>
          )}
        </div>
        {!job.title && !job.links.some((l) => l.url) && (
          <p>Unavailable · All source listings expired.</p>
        )}
        {matching.length > 1 && (
          <div className="flex flex-wrap gap-2 mt-2">
            {matching.map((r) => (
              <button className="subtle" key={r.id} onClick={() => showRun(r.id)}>
                #{r.id} {r.input.name}
              </button>
            ))}
          </div>
        )}
      </div>
      <Review job={job} send={send} />
    </article>
  )
}
function ChangeStatus({
  job,
  attempt,
  send,
  done,
  children,
}: {
  job: number
  attempt?: Attempt
  send: Send
  done?: () => void
  children?: ReactNode
}) {
  const active = latest(attempt)
  const choices = transitions[active?.status ?? 'Untracked']
  const [date, setDate] = useState(today)
  const [busy, setBusy] = useState(false)
  const [key, setKey] = useState(() => crypto.randomUUID())
  if (!choices.length) return null
  async function record(status: (typeof choices)[number]) {
    setBusy(true)
    const reply = await send({ type: 'event', job, attempt: attempt?.id, status, date, key })
    if (reply) {
      setKey(crypto.randomUUID())
      done?.()
    }
    setBusy(false)
  }
  return (
    <div className="flex flex-wrap items-end gap-3">
      <label>
        Event date
        <Input
          type="date"
          value={date}
          min={active?.date}
          required
          onChange={(e) => setDate(e.target.value)}
        />
      </label>
      {active && date < active.date && <p role="alert">Use {active.date} or a later date.</p>}
      <div className="flex flex-wrap gap-2">
        {choices.map((status) => (
          <Button
            key={status}
            disabled={busy || !date || !!(active && date < active.date)}
            variant="outline"
            onClick={() => record(status)}
          >
            {status}
          </Button>
        ))}
        {children}
      </div>
    </div>
  )
}
function AttemptPanel({ attempt, send }: { attempt: Attempt; send: Send }) {
  const active = latest(attempt)
  const [saved, setSaved] = useState(false)
  const applied = attempt.events.find((e) => !e.undone && e.status === 'Applied')
  return (
    <section className="stack">
      <div className="flex items-center justify-between">
        <b>
          {active?.status ?? 'Untracked'} · Attempt #{attempt.id}
        </b>
        {applied && <small>Applied {applied.date}</small>}
      </div>
      <ol className="space-y-2">
        {attempt.events.map((e) => (
          <li className="flex items-center gap-2 flex-wrap text-[13px]" key={e.id}>
            <span className={e.undone ? 'line-through text-secondary' : ''}>
              {e.date} · {e.status} · {e.origin}
            </span>
            {e.undone && <small>Corrected by {e.undoneBy}</small>}
            {active?.id === e.id && (
              <Button
                className="ml-auto"
                size="sm"
                variant="ghost"
                onClick={() => send({ type: 'undo', id: e.id })}
              >
                <Undo2 />
                Undo
              </Button>
            )}
          </li>
        ))}
      </ol>
      <ChangeStatus job={attempt.jobId} attempt={attempt} send={send} key={active?.id ?? 'start'} />
      <form
        className="stack"
        onChange={() => setSaved(false)}
        onSubmit={async (e) => {
          e.preventDefault()
          const date = new FormData(e.currentTarget).get('date')
          if (await send({ type: 'details', id: attempt.id, followUp: String(date) || null }))
            setSaved(true)
        }}
      >
        <label>
          Follow-up date
          <Input type="date" name="date" defaultValue={attempt.followUp ?? ''} />
        </label>
        <Button type="submit" variant="soft">
          {saved ? 'Follow-up saved' : 'Save follow-up'}
        </Button>
      </form>
    </section>
  )
}
function JobDetails({
  job,
  group,
  send,
  close,
}: {
  job: Job
  group: HistoryRun[]
  send: Send
  close: () => void
}) {
  const { title, employer } = heading(
    job,
    group.length
      ? job.links.filter((l) => l.evidence.some((e) => group.some((r) => r.id === e.runId)))
      : job.links,
  )
  const [newAttempt, setNew] = useState(false)
  const current = latest(job.attempts[0])
  // Untracked jobs offer Not interested beside Applied instead of in the header.
  const undecided = !job.attempts.length && !job.dismissed
  return (
    <div className="stack">
      <div className="flex items-start gap-3">
        <EmployerMark name={employer} />
        <div className="flex-1 min-w-0">
          <p className="text-[13px] font-medium">{employer}</p>
          <h2 className="text-[21px] leading-tight">{title}</h2>
        </div>
        {!undecided && (
          <div className="md:hidden">
            <Review job={job} send={send} />
          </div>
        )}
        <Button variant="ghost" size="icon" aria-label="Close" onClick={close}>
          <X />
        </Button>
      </div>
      <Original job={job} />
      {job.links.map((l) => {
        const evidence = group.length
          ? l.evidence.filter((s) => group.some((r) => r.id === s.runId))
          : l.evidence.slice(0, 1)
        return (
          <div className="rounded-lg p-3 bg-muted space-y-1 text-[13px]" key={l.id}>
            <div className="flex items-center justify-between gap-x-3 gap-y-1 flex-wrap">
              <Source link={l} />
              {l.facts && (
                <small>
                  {l.facts.posted
                    ? (l.code === 'himalayas' ? 'Updated ' : 'Listed ') +
                      new Date(l.facts.posted).toLocaleDateString() +
                      ' · '
                    : ''}
                  Last checked {new Date(l.seen).toLocaleString()}
                </small>
              )}
            </div>
            {l.facts && (
              <>
                {(l.facts.title !== title || l.facts.employer !== employer) && (
                  <div>
                    {l.facts.title} · {l.facts.employer}
                  </div>
                )}
                <Location
                  facts={l.facts}
                  unknown={evidence.some((s) =>
                    s.evidence?.unknown.includes('Location eligibility'),
                  )}
                />
                {l.facts.terms && <p>{l.facts.terms}</p>}
                {evidence.map(
                  ({ evidence: e, runId }) =>
                    e && (
                      <div key={runId} className="mt-2 border-t border-line pt-2">
                        <b>FindChamba match · Run #{runId}</b>
                        <p>{e.reasons.join(' · ')}</p>
                        {!!e.gaps.length && <div>Skill gaps: {e.gaps.join(', ')}</div>}
                        {!!e.unknown.length && <p>Unknown: {e.unknown.join(', ')}</p>}
                      </div>
                    ),
                )}
              </>
            )}
          </div>
        )
      })}
      <div className="border-t border-line pt-3 space-y-2">
        <div className="flex flex-wrap items-baseline gap-x-3">
          <h2>Application</h2>
          <p className="text-[13px]">Record your status here. No application will be sent.</p>
        </div>
        {!job.attempts.length || newAttempt ? (
          <ChangeStatus job={job.id} send={send} done={() => setNew(false)}>
            {undecided && (
              <Button
                variant="outline"
                onClick={() => send({ type: 'review', id: job.id, dismissed: true })}
              >
                Not interested
              </Button>
            )}
          </ChangeStatus>
        ) : null}
      </div>
      {current && !transitions[current.status].length && (
        <Button variant="outline" onClick={() => setNew(!newAttempt)}>
          {newAttempt ? 'Cancel new attempt' : 'New attempt'}
        </Button>
      )}
      {job.attempts.map((a) => (
        <AttemptPanel key={a.id} attempt={a} send={send} />
      ))}
    </div>
  )
}
