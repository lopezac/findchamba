import { useState } from 'react'
import {
  ArrowUpRight,
  Bookmark,
  BookmarkCheck,
  CalendarDays,
  EyeOff,
  MapPin,
  RotateCcw,
  Undo2,
} from 'lucide-react'
import { providers, transitions, type Status } from '@/lib/model'
import type { Job, HistoryRun } from '@/lib/workspace'
import { Brand, Modal, today, type Send } from './common'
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
function locationOf(link: Link) {
  const facts = link.facts
  if (!facts) return 'Unavailable'
  const location = facts.location.join(', ') || 'Unknown location'
  const zones = facts.offsets?.length ? 'UTC offsets ' + facts.offsets.join(', ') : ''
  return [facts.arrangement, location, zones].filter(Boolean).join(' · ')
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
    <div className="flex gap-1">
      <Button
        size="icon"
        variant={job.saved ? 'soft' : 'ghost'}
        title={job.saved ? 'Unsave job' : 'Save job'}
        aria-label={job.saved ? 'Unsave job' : 'Save job'}
        onClick={() => send({ type: 'review', id: job.id, saved: !job.saved })}
      >
        {job.saved ? <BookmarkCheck /> : <Bookmark />}
      </Button>
      <Button
        size={job.dismissed ? 'sm' : 'icon'}
        variant="ghost"
        aria-label={job.dismissed ? 'Restore' : 'Dismiss'}
        title={job.dismissed ? 'Restore' : 'Dismiss'}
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
    </div>
  )
}
export function JobCard({
  job,
  group,
  open,
  send,
  showRun,
}: {
  job: Job
  group: HistoryRun[]
  open: () => void
  send: Send
  showRun: (id: number) => void
}) {
  const matching = group.filter((r) => job.results.some((result) => r.id === result.runId))
  const links = group.length
    ? job.links.filter((l) => l.evidence.some((s) => matching.some((r) => r.id === s.runId)))
    : job.links
  const { title, employer } = heading(job, links)
  const attempt = job.attempts[0]
  const status = latest(attempt)?.status ?? (attempt || job.title ? 'Untracked' : null)
  const fresh = job.results.some(
    (result) => result.fresh && matching.some((r) => r.id === result.runId),
  )
  return (
    <article className="panel p-5 space-y-3">
      <div className="flex items-start gap-2 justify-between">
        <div>
          <button className="text-left text-[17px] font-bold hover:text-primary" onClick={open}>
            {title}
          </button>
          <div className="flex flex-wrap items-center gap-2 mt-1">
            {employer} {fresh && <span className="count">New</span>}
            {job.viewed && <span className="tag">Viewed</span>}
            {status && <span className="tag">{status}</span>}
            {attempt?.followUp && (
              <span className="tag">
                <CalendarDays size={13} />
                Follow up {attempt.followUp}
              </span>
            )}
          </div>
        </div>
        <Review job={job} send={send} />
      </div>
      {links.map((l) => (
        <div key={l.id} className="flex items-start flex-wrap gap-2">
          <Source link={l} />
          {l.facts && (
            <p className="flex items-start gap-1 text-xs flex-1 min-w-[175px] pt-1">
              <MapPin size={14} className="shrink-0" />
              <span className="line-clamp-2">
                {locationOf(l)}
                {l.facts.location.length > 0 &&
                l.evidence.some(
                  (s) =>
                    matching.some((r) => r.id === s.runId) &&
                    s.evidence?.unknown.includes('Location eligibility'),
                )
                  ? ' · Eligibility unknown'
                  : ''}
              </span>
            </p>
          )}
        </div>
      ))}
      <Original job={job} />
      {!job.title && !job.links.some((l) => l.url) && (
        <p>Unavailable · All source listings expired.</p>
      )}
      <div className="flex flex-wrap items-center gap-3 text-[13px]">
        {matching.length > 1 &&
          matching.map((r) => (
            <button className="subtle" key={r.id} onClick={() => showRun(r.id)}>
              #{r.id} {r.input.name}
            </button>
          ))}
        <button className="link ml-auto" onClick={open}>
          View details
        </button>
      </div>
    </article>
  )
}
function ChangeStatus({
  job,
  attempt,
  send,
  done,
}: {
  job: number
  attempt?: Attempt
  send: Send
  done?: () => void
}) {
  const active = latest(attempt)
  const choices = transitions[active?.status ?? 'Untracked']
  const [date, setDate] = useState(today)
  const [busy, setBusy] = useState(false)
  const [key, setKey] = useState(() => crypto.randomUUID())
  if (!choices.length) return null
  async function record(status: Status) {
    setBusy(true)
    const reply = await send({ type: 'event', job, attempt: attempt?.id, status, date, key })
    if (reply) {
      setKey(crypto.randomUUID())
      done?.()
    }
    setBusy(false)
  }
  return (
    <div className="space-y-3">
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
          const fields = new FormData(e.currentTarget)
          if (
            await send({
              type: 'details',
              id: attempt.id,
              notes: String(fields.get('notes')),
              followUp: String(fields.get('date')) || null,
            })
          )
            setSaved(true)
        }}
      >
        <label>
          Application notes
          <textarea name="notes" defaultValue={attempt.notes} />
        </label>
        <label>
          Follow-up date
          <Input type="date" name="date" defaultValue={attempt.followUp ?? ''} />
        </label>
        <Button type="submit" variant="soft">
          {saved ? 'Changes saved' : 'Save application details'}
        </Button>
      </form>
    </section>
  )
}
export function JobDetails({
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
  const { title, employer } = heading(job, job.links)
  const [newAttempt, setNew] = useState(false)
  const [saved, setSaved] = useState(false)
  const current = latest(job.attempts[0])
  return (
    <Modal title="Job details" close={close}>
      <div className="stack">
        <div className="flex justify-between gap-2">
          <div>
            <h2>{title}</h2>
            <p>{employer}</p>
          </div>
          <Review job={job} send={send} />
        </div>
        <Original job={job} />
        {job.links.map((l) => {
          const evidence = group.length
            ? l.evidence.filter((s) => group.some((r) => r.id === s.runId))
            : l.evidence.slice(0, 1)
          return (
            <div className="rounded-lg p-4 bg-muted space-y-2" key={l.id}>
              <Source link={l} />
              {l.facts && (
                <>
                  <div>
                    {l.facts.title} · {l.facts.employer}
                  </div>
                  <p>{locationOf(l)}</p>
                  <p>{l.facts.terms}</p>
                  <small>
                    {l.facts.posted
                      ? (l.code === 'himalayas' ? 'Updated ' : 'Listed ') +
                        new Date(l.facts.posted).toLocaleDateString() +
                        ' · '
                      : ''}
                    Last checked {new Date(l.seen).toLocaleString()}
                  </small>
                  {evidence.map(
                    ({ evidence: e, runId }) =>
                      e && (
                        <div
                          key={runId}
                          className="mt-3 border-t border-line pt-3 space-y-1 text-[13px]"
                        >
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
        <form
          className="grid gap-2"
          onSubmit={async (e) => {
            e.preventDefault()
            if (
              await send({
                type: 'review',
                id: job.id,
                notes: String(new FormData(e.currentTarget).get('notes')),
              })
            )
              setSaved(true)
          }}
        >
          <label>
            Personal notes
            <textarea name="notes" defaultValue={job.notes} onChange={() => setSaved(false)} />
          </label>
          <Button type="submit" variant="outline">
            {saved ? 'Notes saved' : 'Save notes'}
          </Button>
        </form>
        <hr />
        <h2>Application</h2>
        <p>Record what happened outside FindChamba. No application will be sent.</p>
        {!job.attempts.length || newAttempt ? (
          <ChangeStatus job={job.id} send={send} done={() => setNew(false)} />
        ) : null}
        {current && !transitions[current.status].length && (
          <Button variant="outline" onClick={() => setNew(!newAttempt)}>
            {newAttempt ? 'Cancel new attempt' : 'New attempt'}
          </Button>
        )}
        {job.attempts.map((a) => (
          <AttemptPanel key={a.id} attempt={a} send={send} />
        ))}
      </div>
    </Modal>
  )
}
