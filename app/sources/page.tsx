'use client'
import { useEffect, useState } from 'react'
import { ArrowUpRight, ChevronDown, Search } from 'lucide-react'
import { careerCodes, providers } from '@/lib/model'
import type { Source } from '@/lib/runner'
import { get, dateTime } from '@/components/client'

export default function Sources() {
  const [sources, set] = useState<Source[]>([])
  const [query, search] = useState('')
  const [error, fail] = useState('')
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>
    let active = true
    async function load() {
      try {
        const data = await get<{ sources: Source[]; refreshing: boolean }>('/api/sources')
        if (!active) return
        set(data.sources)
        if (data.refreshing) timer = setTimeout(load, 2500)
      } catch {
        fail('Could not load sources.')
      }
    }
    void load()
    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [])
  const visible = sources.filter((c) =>
    [c.name, c.board, providers[c.provider].name, providers[c.provider].method]
      .join(' ')
      .toLowerCase()
      .includes(query.toLowerCase().trim()),
  )
  return (
    <main className="sources">
      <div className="title-row">
        <h1>Sources</h1>
      </div>
      <p className="muted">
        {sources.length} company boards across {careerCodes.length} platforms.{' '}
        <a
          className="external"
          href="https://github.com/lopezac/findchamba/tree/main/sources"
          target="_blank"
          rel="noreferrer"
        >
          Contribute <ArrowUpRight size={15} />
        </a>
      </p>
      <label className="lookup">
        <Search size={18} />
        <input
          type="search"
          placeholder="Find a company, platform or method"
          value={query}
          onChange={(e) => search(e.target.value)}
        />
      </label>
      {error && <p role="alert">{error}</p>}
      {!visible.length && !!sources.length && <p>No matching sources.</p>}
      <div className="panel" hidden={!visible.length}>
        <div className="source-header">
          <span>Company</span>
          <span>Platform</span>
          <span className="source-method">Method</span>
          <span>Status</span>
        </div>
        {visible.map((c) => {
          const provider = providers[c.provider]
          return (
            <details key={c.key}>
              <summary>
                <strong>{c.name}</strong>
                <span>{provider.name}</span>
                <small className="source-method">{provider.method}</small>
                {c.status?.error ? <em>Failed</em> : c.status?.partial ? <em>Partial</em> : null}
                <ChevronDown size={16} />
              </summary>
              <div>
                <p>
                  {provider.method} ·{' '}
                  {c.status?.checked
                    ? 'Last checked ' + dateTime(c.status.checked)
                    : 'Not checked yet'}
                  {c.status?.partial ? ' · Partial coverage' : ''}
                </p>
                {c.status?.error && <p className="error">{c.status.error}</p>}
                <a href={c.url} target="_blank" rel="noreferrer">
                  Company board ↗
                </a>
                <a href={c.endpoint} target="_blank" rel="noreferrer">
                  Request URL ↗
                </a>
                <a href={provider.documentation} target="_blank" rel="noreferrer">
                  Documentation ↗
                </a>
              </div>
            </details>
          )
        })}
      </div>
    </main>
  )
}
