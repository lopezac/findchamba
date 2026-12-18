'use client'
import { useState, useEffect } from 'react'
import { ArrowUpRight, ChevronUp, Clock3, Flag, Undo2, ExternalLink } from 'lucide-react'
import type { Detail } from '@/lib/catalog'
import { date, dateTime, platform, get, review } from './client'
import { RelativeTime } from './relative-time'
export function Mark({ name }: { name: string }) {
  const initials = name
    .trim()
    .split(/\s+/)
    .filter((word) => /\p{L}|\d/u.test(word))
    .slice(0, 2)
    .map((word) => word[0])
    .join('')
    .toUpperCase()
  return (
    <span aria-hidden className={'mark tone' + ((name.charCodeAt(0) + name.length) % 5)}>
      {initials}
    </span>
  )
}

type Props = {
  id: number
  board: string
  sourceKey: string
  blacklistReason?: string
  toggleBlacklist: () => void
  hidden: boolean
  toggle: () => void
  applied: boolean
  onApply: (applied: boolean) => void
  collapse: () => void
  onOpened: (id: number) => void
}
export function JobDetails({
  id,
  board,
  sourceKey,
  blacklistReason,
  toggleBlacklist,
  hidden,
  toggle,
  applied,
  onApply,
  collapse,
  onOpened,
}: Props) {
  const [job, load] = useState<Detail>()
  const [error, fail] = useState('')
  useEffect(() => {
    let active = true
    get<Detail>('/api/jobs/' + id)
      .then(async (data) => {
        if (!active) return
        load(data)
        if (!data.opened) await review(id, 'open')
        onOpened(id)
      })
      .catch((e) => {
        if (active) fail(e.message)
      })
    return () => {
      active = false
    }
  }, [id, onOpened])
  const listing = job?.sources.find((s) => s.board === board && s.sourceKey === sourceKey)
  const facts = listing?.facts
  function markApplied() {
    if (!applied) onApply(true)
  }
  return (
    <div className="job-details" id={'details-' + id}>
      {error && <p role="alert">{error}</p>}
      {!job || !listing || !facts ? (
        !error && (
          <p role="status" className="loading">
            {job ? 'Job unavailable.' : 'Loading job…'}
          </p>
        )
      ) : (
        <div className="columns">
          <div className="actions">
            {listing.active ? (
              <a
                className="primary"
                href={listing.url}
                target="_blank"
                rel="noreferrer"
                onClick={markApplied}
                onAuxClick={(event) => {
                  if (event.button === 1) markApplied()
                }}
              >
                {applied ? 'View on company site' : 'Apply on company site'}{' '}
                <ArrowUpRight size={17} />
              </a>
            ) : (
              <span>This posting is no longer listed.</span>
            )}
            {listing.active && (
              <small className="listing-age">
                <Clock3 size={14} aria-hidden />
                <span>
                  Seen on {platform(listing.board).name} <RelativeTime time={listing.seen} />
                </span>
              </small>
            )}
            {applied && (
              <button className="text" onClick={() => onApply(false)}>
                <Undo2 size={16} />
                Undo applied
              </button>
            )}
            {blacklistReason && <p className="blacklist-reason">{blacklistReason}</p>}
            <button className="text" onClick={toggleBlacklist}>
              <Flag size={16} />
              {blacklistReason === undefined ? 'Blacklist company' : 'Remove from blacklist'}
            </button>
            {hidden && (
              <button className="text" onClick={toggle}>
                <Undo2 size={16} />
                Restore
              </button>
            )}
          </div>
          <div className="description">
            {facts.terms && <strong>{facts.terms}</strong>}
            {listing.description || 'See the original posting for the full description.'}
          </div>
          <aside>
            <h3>About this job</h3>
            <h4>Location</h4>
            {facts.geo.evidence || 'Unknown'}
            <h4>Seniority</h4>
            {facts.levels.join(' / ') || 'Unknown'}
            {facts.levelEvidence && <small>{facts.levelEvidence}</small>}
            <h4>Skills mentioned</h4>
            <div className="tags">
              {facts.skills.length ? facts.skills.map((s) => <span key={s}>{s}</span>) : 'Unknown'}
            </div>
            <h4>Found</h4>
            {date(job.discovered)}
            <h4>Sources</h4>
            {job.sources.map((s) => (
              <div key={s.board + s.sourceKey}>
                <a
                  className="external"
                  target="_blank"
                  rel="noreferrer"
                  href={s.facts.postingUrl ?? s.url}
                >
                  {platform(s.board).credit} <ExternalLink size={13} />
                </a>
                <small>
                  {s.active ? 'Seen' : 'Last seen'} {dateTime(s.seen)}
                </small>
              </div>
            ))}
          </aside>
        </div>
      )}
      <button className="text collapse" onClick={collapse}>
        Collapse <ChevronUp size={16} />
      </button>
    </div>
  )
}
