import { ChevronDown, LoaderCircle, Square } from 'lucide-react'
import { providers, runFilters } from '@/lib/model'
import type { HistoryRun } from '@/lib/workspace'
import { Button } from './ui/button'
import type { Send } from './common'

type RunProps = {
  runs: HistoryRun[]
  send: Send
  busy: boolean
  select: (id: number) => void
}

const sourceError = (s: HistoryRun['sources'][number]) =>
  `${providers[s.code]} · ${s.error}` +
  (s.retry ? ' · Retry after ' + new Date(s.retry).toLocaleString() : '')

/** One line beside the result count in Discover. History keeps the per-source details. */
export function RunSummary({ runs, send, busy, select }: RunProps) {
  return runs.map((r) => {
    const failed = r.sources.filter((s) => s.status === 'failed')
    return (
      <div key={r.id} className="run-summary" data-outcome={r.outcome}>
        <button onClick={() => select(r.id)} className="font-semibold text-ink hover:text-primary">
          #{r.id} {r.input.name}
        </button>
        {r.outcome === 'running' ? (
          <>
            <span className="inline-flex items-center gap-1">
              <LoaderCircle size={14} className="animate-spin" />
              Searching…
            </span>
            <Button
              variant="danger"
              size="sm"
              onClick={() => send({ type: 'cancel', batch: r.batch })}
            >
              <Square />
              Cancel
            </Button>
          </>
        ) : (
          <>
            <span>
              {new Date(r.started).toLocaleString(undefined, {
                dateStyle: 'medium',
                timeStyle: 'short',
              })}
            </span>
            {r.outcome !== 'completed' && <span className="tag capitalize">{r.outcome}</span>}
            {failed.length > 0 && (
              <>
                <span
                  title={r.sources
                    .filter((s) => s.error)
                    .map(sourceError)
                    .join('\n')}
                >
                  {failed.map((s) => providers[s.code]).join(', ')} failed
                </span>
                <Button
                  variant="soft"
                  size="sm"
                  disabled={busy}
                  onClick={() => send({ type: 'retry', id: r.id })}
                >
                  Retry failed
                </Button>
              </>
            )}
          </>
        )}
      </div>
    )
  })
}

export function Progress({ runs, send, busy, select }: RunProps) {
  return (
    <section className="panel divide-y divide-line">
      {runs.map((r) => {
        const { criteria: c, profile: p } = r.input
        const filters = runFilters(r.input)
        return (
          <div key={r.id} className="run px-4 py-2">
            <div className="run-header flex items-center flex-wrap gap-2">
              <button onClick={() => select(r.id)} className="font-bold hover:text-primary">
                #{r.id} {r.input.name}
              </button>
              <span className="tag capitalize">
                {r.outcome === 'running' && <LoaderCircle size={14} className="animate-spin" />}
                {r.outcome}
              </span>
              <div className="run-actions ml-auto flex gap-1">
                {r.outcome === 'running' ? (
                  <Button
                    variant="danger"
                    size="sm"
                    onClick={() => send({ type: 'cancel', batch: r.batch })}
                  >
                    <Square />
                    Cancel
                  </Button>
                ) : (
                  r.sources.some((s) => s.status === 'failed') && (
                    <Button
                      variant="soft"
                      size="sm"
                      disabled={busy}
                      onClick={() => send({ type: 'retry', id: r.id })}
                    >
                      Retry failed
                    </Button>
                  )
                )}
              </div>
            </div>
            {r.sources
              .filter((s) => s.error)
              .map((s) => (
                <p role="alert" key={s.code}>
                  {sourceError(s)}
                </p>
              ))}
            <details key={r.outcome} open={r.outcome !== 'completed'} className="run-details">
              <summary className="flex items-center gap-2 text-xs text-secondary py-1">
                <ChevronDown size={14} />
                {new Date(r.started).toLocaleString()} · {r.matched} matched · {r.matched - r.fresh}{' '}
                known · {r.fresh} new
              </summary>
              <div className="overflow-auto">
                <table className="w-full text-xs whitespace-nowrap">
                  <thead>
                    <tr>
                      {['Source', 'Status', 'Scanned', 'Matched', 'Known', 'New'].map((v) => (
                        <th key={v}>{v}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {r.sources.map((s) => (
                      <tr key={s.code}>
                        <td>{providers[s.code]}</td>
                        <td className="capitalize">{s.status}</td>
                        <td>{s.scanned}</td>
                        <td>{s.matched}</td>
                        <td>{s.matched - s.fresh}</td>
                        <td>{s.fresh}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="mt-2 text-xs">
                {[
                  c.roles || 'Any development role',
                  filters.eligible ? p.country : 'Any country',
                  filters.arrangements.join(', ') || 'Any arrangement',
                  filters.levels.join(', ') || 'Any seniority',
                  filters.maxYears !== null
                    ? `${filters.minYears ?? 0}–${filters.maxYears} years required`
                    : filters.minYears
                      ? `${filters.minYears}+ years required`
                      : '',
                  c.days ? c.days + ' days' : '',
                  filters.technologies
                    ? `${filters.technologies} (at least ${filters.minTechnologies})`
                    : '',
                  c.exclude ? 'Exclude ' + c.exclude : '',
                  p.skills ? 'Skills ' + p.skills : '',
                  p.languages,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
            </details>
          </div>
        )
      })}
    </section>
  )
}
