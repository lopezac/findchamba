import { useRef, useState, type FormEvent } from 'react'
import {
  ArrowRight,
  BookmarkPlus,
  ChevronDown,
  Pencil,
  Play,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react'
import { codes, providers, criteriaSchema, defaults, type Criteria, type Saved } from '@/lib/model'
import type { Workspace } from '@/lib/workspace'
import { Brand, type Send } from './common'
import { Button } from './ui/button'
import { Input } from './ui/input'

export function SavedList({
  data,
  send,
  edit,
  busy,
}: {
  data: Workspace
  send: Send
  edit: (s: Saved) => void
  busy: boolean
}) {
  const list = useRef<HTMLDetailsElement>(null)
  if (!data.searches.length) return null
  return (
    <details
      ref={list}
      className="saved-searches"
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.currentTarget.open = false
          e.currentTarget.querySelector('summary')?.focus()
        }
      }}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) e.currentTarget.open = false
      }}
    >
      <summary className="flex items-center gap-2 h-10 px-3 rounded-lg border border-line bg-white whitespace-nowrap">
        Saved searches
        <span className="count">{data.searches.length}</span>
        <ChevronDown size={16} className="ml-auto" />
      </summary>
      <div className="panel saved-menu">
        {data.searches.map((s) => (
          <div
            key={s.id}
            className="flex gap-1 items-center border-t first:border-t-0 border-line py-2"
          >
            <div className="flex-1 min-w-0">
              <b className="block break-words">{s.name}</b>
              <p className="text-xs">
                {s.criteria.technologies && s.criteria.technologies + ' · '}
                {s.criteria.sources.length} {s.criteria.sources.length === 1 ? 'source' : 'sources'}
              </p>
            </div>
            <Button
              variant="ghost"
              size="icon"
              aria-label={'Edit ' + s.name}
              onClick={() => {
                if (list.current) list.current.open = false
                edit(s)
              }}
            >
              <Pencil />
            </Button>
            <Button
              variant="soft"
              size="icon"
              aria-label={'Run ' + s.name}
              disabled={busy || !data.preferences.roles}
              onClick={() => {
                if (list.current) list.current.open = false
                void send({ type: 'run', id: s.id })
              }}
            >
              <Play />
            </Button>
          </div>
        ))}
      </div>
    </details>
  )
}
type SearchProps = {
  ready: boolean
  preferences: () => void
  initial: Criteria
  editing?: Saved
  send: Send
  busy: boolean
  reset: () => void
}
export function SearchForm({
  ready,
  preferences,
  initial,
  editing,
  send,
  busy,
  reset,
}: SearchProps) {
  const [criteria, set] = useState(editing?.criteria ?? initial)
  const change = (partial: Partial<Criteria>) => set({ ...criteria, ...partial })
  const [name, setName] = useState(editing?.name ?? '')
  const [expanded, expand] = useState(false)
  const active = [
    criteria.days,
    criteria.technologies,
    criteria.exclude,
    criteria.sources.length !== codes.length,
  ].filter(Boolean).length
  const [naming, setNaming] = useState(false)
  const [error, setError] = useState('')
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!ready) return preferences()
    const result = criteriaSchema.safeParse(criteria)
    if (!result.success) {
      return setError(result.error.issues[0].message)
    }
    setError('')
    if (editing || naming) {
      if (!name.trim()) return setError('Enter a search name')
      if (await send({ type: 'save', criteria, name, id: editing?.id })) {
        setNaming(false)
        reset()
      }
    } else if ((e.nativeEvent as SubmitEvent).submitter?.getAttribute('value') === 'save')
      setNaming(true)
    else if (await send({ type: 'adhoc', criteria })) expand(false)
  }
  // Below the sidebar breakpoint the filters open as a drawer from the left.
  const panel = useRef<HTMLElement>(null)
  const toggle = useRef<HTMLButtonElement>(null)
  function open() {
    expand(true)
    requestAnimationFrame(() => panel.current?.focus({ preventScroll: true }))
  }
  function collapse() {
    expand(false)
    if (toggle.current?.offsetParent) toggle.current.focus()
  }
  return (
    <form
      className="search-form"
      onSubmit={submit}
      onInvalid={(e) => {
        if (panel.current?.contains(e.target as Node)) expand(true)
      }}
    >
      <section
        className="filters"
        id="search-filters"
        aria-labelledby="filters-title"
        data-open={expanded}
        tabIndex={-1}
        ref={panel}
        onKeyDown={(e) => {
          if (e.key === 'Escape' && expanded) collapse()
        }}
      >
        <div className="filters-head">
          <h2 id="filters-title">Filters</h2>
          {active > 0 && <span className="count">{active}</span>}
          <button
            type="button"
            className="subtle ml-auto"
            onClick={() => {
              set(defaults)
              setError('')
            }}
          >
            Reset
          </button>
          <Button
            variant="ghost"
            size="icon"
            className="drawer-only -mr-2"
            aria-label="Close filters"
            onClick={collapse}
          >
            <X />
          </Button>
        </div>
        <label>
          Posted within (days)
          <Input
            placeholder="Any time"
            type="number"
            min={1}
            max={3650}
            value={criteria.days ?? ''}
            onChange={(e) => change({ days: e.target.value ? Number(e.target.value) : null })}
          />
        </label>
        <label>
          Desired technologies
          <Input
            aria-label="Desired technologies"
            aria-description="Match any listed technology"
            placeholder="Any of Go, React"
            value={criteria.technologies}
            onChange={(e) => change({ technologies: e.target.value })}
          />
        </label>
        <label>
          Exclude keywords
          <Input
            placeholder="Intern, blockchain"
            value={criteria.exclude}
            onChange={(e) => change({ exclude: e.target.value })}
          />
        </label>
        <fieldset>
          <legend>Sources</legend>
          {codes.map((code) => (
            <label className="check source" key={code}>
              <input
                type="checkbox"
                checked={criteria.sources.includes(code)}
                onChange={(e) =>
                  change({
                    sources: e.target.checked
                      ? [...criteria.sources, code]
                      : criteria.sources.filter((v) => v !== code),
                  })
                }
              />
              {providers[code]}
              <Brand code={code} />
            </label>
          ))}
        </fieldset>
        <Button variant="outline" className="drawer-only w-full" onClick={collapse}>
          Done
        </Button>
      </section>
      {expanded && <div className="drawer-backdrop" aria-hidden="true" onClick={collapse} />}
      <div className="search-actions">
        <Button
          ref={toggle}
          variant="outline"
          className="filters-toggle"
          aria-label="Filters"
          aria-description={active ? `${active} active` : undefined}
          aria-expanded={expanded}
          aria-controls="search-filters"
          onClick={() => (expanded ? collapse() : open())}
        >
          <SlidersHorizontal />
          Filters
          {active > 0 && <span className="count">{active}</span>}
        </Button>
        {!(editing || naming) && (
          <>
            <Button type="submit" className="search-submit" disabled={busy || !ready}>
              <Search />
              Search jobs
            </Button>
            <Button
              variant="outline"
              type="submit"
              value="save"
              className="save-search"
              disabled={busy || !ready}
            >
              <BookmarkPlus />
              Save search
            </Button>
          </>
        )}
        {ready && !editing && !naming && (
          <button type="button" className="subtle edit-preferences" onClick={preferences}>
            Edit preferences
          </button>
        )}
      </div>
      {error && <p role="alert">{error}</p>}
      {(editing || naming) && (
        <div className="naming">
          <label>
            Search name
            <Input
              autoFocus
              required
              maxLength={180}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="My next role"
            />
          </label>
          <div className="flex gap-2">
            <Button type="submit" className="flex-1" disabled={busy || !ready}>
              {editing ? 'Save changes' : 'Save search'}
              <ArrowRight />
            </Button>
            <Button variant="outline" onClick={() => (editing ? reset() : setNaming(false))}>
              Cancel
            </Button>
          </div>
        </div>
      )}
    </form>
  )
}
