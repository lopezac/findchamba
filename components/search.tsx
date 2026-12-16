import { useRef, useState, type FormEvent } from 'react'
import { Building2, ChevronDown, Search as SearchIcon, SlidersHorizontal, X } from 'lucide-react'
import {
  arrangements,
  careerCodes,
  careerKey,
  careerLink,
  careerPages,
  codes,
  isCareer,
  jobBoards,
  defaults,
  emptyPreferences,
  experienceLimit,
  levels,
  maxCareerPages,
  maxCareerText,
  maxTargetRoles,
  providers,
  rangeMessage,
  removeCareerPage,
  searchSchema,
  validRange,
  type Search,
} from '@/lib/model'
import { suggestedPages } from '@/lib/companies'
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
    s.careerPages.trim(),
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
    search.arrangements.length,
    search.levels.length,
    search.minYears !== null || search.maxYears !== null,
    search.exclude.trim(),
    search.days !== null,
    search.sources.length !== codes.length,
  ].filter(Boolean).length
  const changed = fingerprint(search) !== fingerprint(initial)
  const links = careerPages(search.careerPages)
  const added = new Set(links.pages.map(careerKey))
  const missing = suggestedPages.filter((p) => !added.has(careerKey(p)))
  const restored = [search.careerPages.trimEnd(), ...missing.map(careerLink)]
    .filter(Boolean)
    .join('\n')
  const overLimit = added.size + missing.length > maxCareerPages || restored.length > maxCareerText
  function editLinks(text: string) {
    // Turn on the first board, but keep a disabled list off when editing or restoring it.
    const first = !links.pages.length && careerPages(text).pages.length > 0
    change({
      careerPages: text,
      sources: first ? choose(search.sources, careerCodes, true) : search.sources,
    })
  }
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
            required
            placeholder={`e.g. Frontend, Backend (up to ${maxTargetRoles})`}
            value={search.roles}
            onChange={(e) => change({ roles: e.target.value })}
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
                  careerPages: search.careerPages,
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
                disabled={!links.pages.length}
                checked={links.pages.length > 0 && search.sources.some(isCareer)}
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
          <details className="filter-group">
            <summary>
              Career page links
              <span className="status">
                {links.pages.length ? `${links.pages.length} added` : 'None'}
              </span>
              <ChevronDown size={16} />
            </summary>
            <label className="pt-2">
              <span className="sr-only">Career page links</span>
              <textarea
                rows={5}
                className="text-xs"
                spellCheck={false}
                placeholder={'https://jobs.lever.co/example\nhttps://boards.greenhouse.io/example'}
                value={search.careerPages}
                onChange={(e) => editLinks(e.target.value)}
              />
              <small>
                {links.blocked.length
                  ? 'Blocked employer: ' + links.blocked[0].slice(0, 80)
                  : links.invalid.length
                    ? 'Not recognized: ' + links.invalid[0].slice(0, 80)
                    : 'One Greenhouse, Lever, Ashby or Workable link per line.'}
              </small>
            </label>
            {missing.length > 0 && (
              <>
                <Button
                  variant="outline"
                  size="sm"
                  className="mt-2 w-full h-auto whitespace-normal py-1.5"
                  disabled={overLimit}
                  onClick={() => editLinks(restored)}
                >
                  Restore suggested companies
                </Button>
                {overLimit && (
                  <small className="block mt-1">
                    Remove some links first. The list can hold up to {maxCareerPages} boards and{' '}
                    {maxCareerText.toLocaleString('en-US')} characters.
                  </small>
                )}
              </>
            )}
            {links.pages.length > 0 && (
              <div className="mt-3 grid gap-1">
                <small>Open a platform to remove boards.</small>
                {careerCodes.map((code) => {
                  const boards = links.pages.filter((p) => p.code === code)
                  if (!boards.length) return null
                  return (
                    <details key={code}>
                      <summary className="py-1">
                        {providers[code]}
                        <span className="status">{boards.length}</span>
                        <ChevronDown size={16} />
                      </summary>
                      <div className="flex flex-wrap gap-1 py-1">
                        {boards.map((page) => (
                          <button
                            key={page.board}
                            type="button"
                            aria-label={`Remove ${page.board} from ${providers[code]}`}
                            className="flex max-w-full items-center gap-1 rounded-md bg-muted px-2 py-1 text-xs text-secondary hover:bg-accent hover:text-ink"
                            onClick={() => editLinks(removeCareerPage(search.careerPages, page))}
                          >
                            <span>{page.board}</span>
                            <X size={13} className="shrink-0" />
                          </button>
                        ))}
                      </div>
                    </details>
                  )
                })}
              </div>
            )}
          </details>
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
