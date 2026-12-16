import { ChevronDown, LoaderCircle, RotateCcw, Square } from 'lucide-react'
import { providers, runFilters } from '@/lib/model'
import type { HistoryRun } from '@/lib/workspace'
import { Button } from './ui/button'
import type { Send } from './common'

export function Progress({
  runs,
  send,
  busy,
  select,
}: {
  runs: HistoryRun[]
  send: Send
  busy: boolean
  select: (id: number) => void
}) {
  return (
    <section className="panel divide-y divide-line">
      {runs.map((r) => {
        const { criteria: c, profile: p } = r.input
        const filters = runFilters(r.input)
        return (
          <div key={r.id} className="px-4 py-2">
            <div className="flex items-center flex-wrap gap-2">
              <button onClick={() => select(r.id)} className="font-bold hover:text-primary">
                #{r.id} {r.input.name}
              </button>
              <span className="tag capitalize">
                {r.outcome === 'running' && <LoaderCircle size={14} className="animate-spin" />}
                {r.outcome}
              </span>
              <div className="ml-auto flex gap-1">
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
                  <>
                    {r.sources.some((s) => s.status === 'failed') && (
                      <Button
                        variant="soft"
                        size="sm"
                        disabled={busy}
                        onClick={() => send({ type: 'repeat', id: r.id, failedOnly: true })}
                      >
                        Retry failed
                      </Button>
                    )}
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={busy}
                      onClick={() => send({ type: 'repeat', id: r.id, failedOnly: false })}
                    >
                      <RotateCcw />
                      Repeat
                    </Button>
                  </>
                )}
              </div>
            </div>
            {r.sources
              .filter((s) => s.error)
              .map((s) => (
                <p role="alert" key={s.code}>
                  {providers[s.code]} · {s.error}
                  {s.retry ? ' · Retry after ' + new Date(s.retry).toLocaleString() : ''}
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
                  c.roles,
                  filters.eligible ? p.country : 'Any country',
                  filters.arrangements.join(', ') || 'Any arrangement',
                  filters.levels.join(', ') || 'Any seniority',
                  filters.maxYears !== null
                    ? `${filters.minYears ?? 0}–${filters.maxYears} years required`
                    : filters.minYears
                      ? `${filters.minYears}+ years required`
                      : '',
                  c.days ? c.days + ' days' : '',
                  c.technologies,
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
