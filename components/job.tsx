'use client'
import Link from 'next/link'
import { useState, useEffect, useRef } from 'react'
import {
  ArrowUpRight,
  ArrowLeft,
  Maximize2,
  X,
  EyeOff,
  Undo2,
  MapPin,
  ExternalLink,
} from 'lucide-react'
import type { Detail } from '@/lib/catalog'
import { date, dateTime, platform, get, review } from './client'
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
  board?: string
  close?: () => void
  updated?: (dismissed: boolean) => void
}
export function Job({ id, board, close, updated }: Props) {
  const [job, load] = useState<Detail>()
  const [error, fail] = useState('')
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const node = dialog.current
    node?.showModal()
    let active = true
    get<Detail>('/api/jobs/' + id)
      .then(async (data) => {
        if (!active) return
        load(data)
        if (!data.opened) await review(id, 'open')
      })
      .catch((e) => {
        if (active) fail(e.message)
      })
    return () => {
      active = false
      node?.close()
    }
  }, [id])
  const listing = job?.sources.find((s) => s.board === board) ?? job?.sources[0]
  const facts = listing?.facts
  async function toggle() {
    if (!job) return
    try {
      await review(id, job.dismissed ? 'restore' : 'dismiss')
      load({ ...job, dismissed: !job.dismissed })
      updated?.(!job.dismissed)
    } catch {
      fail('Could not save this change.')
    }
  }
  const content = (
    <>
      <div className="detail-nav">
        {close ? (
          <>
            <a
              href={'/jobs/' + id + '?board=' + encodeURIComponent(board ?? '')}
              target="_blank"
              rel="noopener"
            >
              <Maximize2 size={16} />
              Open page
            </a>
            <button
              aria-label="Close job"
              data-tooltip="Close job"
              className="icon"
              onClick={close}
            >
              <X />
            </button>
          </>
        ) : (
          <Link href="/">
            <ArrowLeft size={16} />
            Jobs
          </Link>
        )}
      </div>
      {error && <p role="alert">{error}</p>}
      {!job || !listing || !facts ? (
        !error && <p className="loading">Loading job…</p>
      ) : (
        <article>
          <div className="job-heading">
            <Mark name={facts.employer} />
            <div>
              <h1>{facts.title}</h1>
              <p>
                {facts.employer} ·{' '}
                {facts.posted ? 'Posted ' + date(facts.posted) : 'Found ' + date(job.discovered)}
              </p>
            </div>
          </div>
          <p className="locations">
            <MapPin size={16} />
            {facts.location.join(' · ') || 'Location unknown'}
          </p>
          <div className="tags">
            {[...facts.roles, ...facts.levels, facts.arrangement].filter(Boolean).map((v) => (
              <span key={v}>{v}</span>
            ))}
          </div>
          <div className="actions">
            {listing.active ? (
              <a className="primary" href={listing.url} target="_blank" rel="noreferrer">
                Apply on company site <ArrowUpRight size={17} />
              </a>
            ) : (
              <span>This posting is no longer listed.</span>
            )}
            <button className="text" onClick={toggle}>
              {job.dismissed ? (
                <>
                  <Undo2 size={16} />
                  Restore
                </>
              ) : (
                <>
                  <EyeOff size={16} />
                  Not interested
                </>
              )}
            </button>
          </div>
          <div className="columns">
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
                {facts.skills.length
                  ? facts.skills.map((s) => <span key={s}>{s}</span>)
                  : 'Unknown'}
              </div>
              <h4>Found</h4>
              {date(job.discovered)}
              <h4>Sources</h4>
              {job.sources.map((s) => (
                <div key={s.board + s.url}>
                  <a className="external" target="_blank" rel="noreferrer" href={s.url}>
                    {platform(s.board).name} <ExternalLink size={13} />
                  </a>
                  <small>
                    {s.active ? 'Checked' : 'Last seen'} {dateTime(s.seen)}
                  </small>
                </div>
              ))}
            </aside>
          </div>
        </article>
      )}
    </>
  )
  return close ? (
    <dialog
      ref={dialog}
      aria-label="Job details"
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      onClick={(e) => {
        if (e.target === dialog.current) close()
      }}
    >
      <div className="sheet">{content}</div>
    </dialog>
  ) : (
    <main className="single">{content}</main>
  )
}
