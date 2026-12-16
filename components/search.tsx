import { useRef, useState, type FormEvent } from 'react'
import { Building2, ChevronDown, Search as SearchIcon, SlidersHorizontal, X } from 'lucide-react'
import {
  arrangements,
  careerCodes,
  codes,
  isCareer,
  jobBoards,
  defaults,
  emptyPreferences,
  experienceLimit,
  levels,
  maxRequired,
  maxTargetRoles,
  maxTechnologies,
  providers,
  rangeMessage,
  searchSchema,
  validRange,
  type Search,
} from '@/lib/model'
import { Brand, type Send } from './common'
import { Button } from './ui/button'
import { Input } from './ui/input'

function Checkboxes<T extends string>({
  options,
  selected,
  onChange,
}: {
  options: readonly T[]
  selected: T[]
  onChange: (values: T[]) => void
}) {
  return options.map((option) => (
    <label className="check" key={option}>
      <input
        type="checkbox"
        checked={selected.includes(option)}
        onChange={(e) =>
          onChange(
            e.target.checked ? [...selected, option] : selected.filter((value) => value !== option),
          )
        }
      />
      {option}
    </label>
  ))
}
const number = (value: string) => (value === '' ? null : Number(value))
const choose = <T,>(list: T[], values: readonly T[], on: boolean) =>
  on ? [...new Set([...list, ...values])] : list.filter((v) => !values.includes(v))
// Selection order and surrounding spaces do not change a search.
const fingerprint = (s: Search) =>
  JSON.stringify([
    s.roles.trim(),
    s.technologies.trim(),
    s.minTechnologies,
    s.exclude.trim(),
    s.days,
    s.minYears,
    s.maxYears,
    ...[s.sources, s.arrangements, s.levels].map((values) => [...values].sort()),
  ])

type SearchProps = {
  initial: Search
  years: number | null
  ready: boolean
  openSettings: () => void
  send: Send
  busy: boolean
}
export function SearchForm({ initial, years, ready, openSettings, send, busy }: SearchProps) {
  const [search, set] = useState(initial)
  const change = (patch: Partial<Search>) => set({ ...search, ...patch })
  const [expanded, expand] = useState(false)
  const active = [
    search.minTechnologies > 1,
    search.arrangements.length,
    search.levels.length,
    search.minYears !== null || search.maxYears !== null,
    search.exclude.trim(),
    search.days !== null,
    search.sources.length !== codes.length,
  ].filter(Boolean).length
  const changed = fingerprint(search) !== fingerprint(initial)
  const automatic = experienceLimit(years, null)
  const [error, setError] = useState('')
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!ready) return openSettings()
    const result = searchSchema.safeParse(search)
    if (!result.success) return setError(result.error.issues[0].message)
    if (!validRange(years, result.data)) return setError(rangeMessage)
    setError('')
    if (await send({ type: 'adhoc', criteria: result.data })) {
      set(result.data)
      expand(false)
    }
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
      role="search"
      aria-label="Job search"
      onSubmit={submit}
      onInvalid={(e) => {
        if (panel.current?.contains(e.target as Node)) expand(true)
      }}
    >
      <div className="search-bar">
        <label className="search-field">
          <span>Target roles</span>
          <Input
            placeholder={`Optional, e.g. Frontend, Backend (up to ${maxTargetRoles})`}
            value={search.roles}
            onChange={(e) => change({ roles: e.target.value })}
          />
        </label>
        <label className="search-field">
          <span>Technologies</span>
          <Input
            placeholder={`Blank uses your profile skills (up to ${maxTechnologies})`}
            value={search.technologies}
            onChange={(e) => change({ technologies: e.target.value })}
          />
        </label>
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
        <Button type="submit" disabled={busy || !ready}>
          <SearchIcon />
          Search jobs
        </Button>
        {error && <p role="alert">{error}</p>}
      </div>
      <aside className="sidebar" aria-label="Search filters">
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
                set({
                  ...defaults,
                  ...emptyPreferences,
                  roles: search.roles,
                  technologies: search.technologies,
                })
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
            Technologies to match
            <Input
              type="number"
              min={1}
              max={maxRequired}
              required
              value={search.minTechnologies}
              onChange={(e) => change({ minTechnologies: Number(e.target.value) || 1 })}
            />
            <small>A job must mention at least this many of your technologies.</small>
          </label>
          <fieldset>
            <legend>
              Work arrangement
              {!search.arrangements.length && <span className="status">Any</span>}
            </legend>
            <div className="flex flex-wrap gap-x-4 gap-y-2">
              <Checkboxes
                options={arrangements}
                selected={search.arrangements}
                onChange={(arrangements) => change({ arrangements })}
              />
            </div>
          </fieldset>
          <details className="filter-group">
            <summary>
              Seniority
              <span className="status">
                {search.levels.length ? `${search.levels.length} selected` : 'Any'}
              </span>
              <ChevronDown size={16} />
            </summary>
            <fieldset className="grid grid-cols-2 gap-x-2 gap-y-2 pt-2">
              <legend className="sr-only">Seniority titles</legend>
              <Checkboxes
                options={levels}
                selected={search.levels}
                onChange={(levels) => change({ levels })}
              />
            </fieldset>
          </details>
          <fieldset>
            <legend>Required experience</legend>
            <div className="grid grid-cols-2 gap-2">
              <label className="experience">
                Minimum years
                <Input
                  type="number"
                  min={0}
                  max={100}
                  placeholder="0"
                  value={search.minYears ?? ''}
                  onChange={(e) => change({ minYears: number(e.target.value) })}
                />
              </label>
              <label className="experience">
                Maximum years
                <Input
                  type="number"
                  min={0}
                  max={100}
                  placeholder={automatic === null ? 'No limit' : String(automatic)}
                  value={search.maxYears ?? ''}
                  onChange={(e) => change({ maxYears: number(e.target.value) })}
                />
              </label>
            </div>
            <small>A blank maximum uses your experience, rounded up.</small>
          </fieldset>
          <label>
            Exclude keywords
            <Input
              placeholder="e.g. blockchain, gambling"
              value={search.exclude}
              onChange={(e) => change({ exclude: e.target.value })}
            />
            <small>Hides jobs that mention any of these.</small>
          </label>
          <label>
            Posted within (days)
            <Input
              placeholder="Any time"
              type="number"
              min={1}
              max={3650}
              value={search.days ?? ''}
              onChange={(e) => change({ days: number(e.target.value) })}
            />
          </label>
          <fieldset>
            <legend>Sources</legend>
            {jobBoards.map((code) => (
              <label className="check source" key={code}>
                <input
                  type="checkbox"
                  checked={search.sources.includes(code)}
                  onChange={(e) =>
                    change({ sources: choose(search.sources, [code], e.target.checked) })
                  }
                />
                {providers[code]}
                <Brand code={code} />
              </label>
            ))}
            <label className="check source">
              <input
                type="checkbox"
                checked={search.sources.some(isCareer)}
                onChange={(e) =>
                  change({ sources: choose(search.sources, careerCodes, e.target.checked) })
                }
              />
              Career pages
              <span className="board bg-muted text-ink">
                <Building2 size={16} />
              </span>
            </label>
          </fieldset>
          <Button variant="outline" className="drawer-only w-full" onClick={collapse}>
            Done
          </Button>
        </section>
        {!error && changed && (
          <small className="search-note">Changes apply on your next search.</small>
        )}
      </aside>
      {expanded && <div className="drawer-backdrop" aria-hidden="true" onClick={collapse} />}
    </form>
  )
}
