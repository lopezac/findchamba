import { useEffect, useRef, useState } from 'react'
import {
  BriefcaseBusiness,
  ChartNoAxesColumn,
  CodeXml,
  ChevronDown,
  Eye,
  Globe2,
  CalendarDays,
  Laptop,
  Search,
  SlidersHorizontal,
  X,
  ArrowDownWideNarrow,
} from 'lucide-react'
import { countryNames } from '@/lib/model'
import { defaults, groups, orders, periodKeys, periods, titles, type Filters } from '@/lib/filters'
import type { Results } from '@/lib/browse'

const icons = {
  role: BriefcaseBusiness,
  level: ChartNoAxesColumn,
  skill: CodeXml,
  mode: Laptop,
  posted: CalendarDays,
  country: Globe2,
}
const countryOptions = Object.keys(countryNames).sort((a, b) =>
  countryNames[a].localeCompare(countryNames[b], 'en'),
)
const levelOrder = [
  'Entry',
  'Junior',
  'Mid-level',
  'Semi-senior',
  'Senior',
  'Staff',
  'Principal',
  'Lead',
  'Manager',
  'Director',
  'Executive',
]
const base = {
  role: [
    'Backend',
    'Frontend',
    'Full-stack',
    'Software Engineering',
    'Mobile',
    'DevOps & Infrastructure',
    'Data & Analytics',
    'AI & Machine Learning',
    'QA & Testing',
    'Security',
    'IT & Support',
    'Product Design',
    'Product Management',
    'Engineering Management',
    'Unclassified',
    'Unrelated',
  ],
  level: levelOrder,
  mode: ['Remote', 'Hybrid', 'On-site'],
  skill: [],
}
type Key = keyof typeof titles
type Dropdown = Key | 'order' | 'visibility'
type Props = { filters: Filters; set: (f: Filters) => void; results: Results; showResults: boolean }

export function Toolbar({ filters: f, set, results, showResults }: Props) {
  const [open, show] = useState<Dropdown | null>(null)
  const [search, find] = useState('')
  const [expanded, expand] = useState(false)
  const button = useRef<HTMLButtonElement | null>(null)
  useEffect(() => {
    if (!open) return
    function outside(e: Event) {
      if (!(e.target as Element).closest?.('.dropdown.current')) show(null)
    }
    function esc(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.preventDefault()
        show(null)
        button.current?.focus()
      }
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('focusin', outside)
    document.addEventListener('keydown', esc)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('focusin', outside)
      document.removeEventListener('keydown', esc)
    }
  }, [open])
  function toggle(key: Dropdown, trigger: HTMLButtonElement) {
    button.current = trigger
    find('')
    show(open === key ? null : key)
  }
  function sortBy(order: Filters['order']) {
    if (order !== f.order) set({ ...f, order })
    show(null)
    button.current?.focus()
  }
  function change(k: Key, value: string) {
    if (k === 'country') {
      set({ ...f, country: value, unknownCountry: false })
      show(null)
    } else if (k === 'posted') {
      set({ ...f, posted: value as Filters['posted'], unknownDate: false })
      show(null)
    } else
      set({ ...f, [k]: f[k].includes(value) ? f[k].filter((v) => v !== value) : [...f[k], value] })
  }
  function dropdown(k: Key) {
    const Icon = icons[k],
      multi = k !== 'country' && k !== 'posted'
    const selected = multi ? f[k].length : f[k] ? 1 : 0
    const counts = results.facets[k] ?? {}
    const keys =
      k === 'country'
        ? ['', ...countryOptions]
        : k === 'posted'
          ? periodKeys
          : [
              ...new Set<string>([
                ...base[k],
                ...Object.keys(counts)
                  .filter((v) => v !== 'Unknown')
                  .sort((a, b) => counts[b] - counts[a]),
                ...f[k].filter((v) => v !== 'Unknown'),
              ]),
            ]
    const label = (v: string) =>
      k === 'country'
        ? (countryNames[v] ?? 'All countries')
        : k === 'posted'
          ? periods[v as keyof typeof periods]
          : v
    const options = keys.filter((v) => label(v).toLowerCase().includes(search.trim().toLowerCase()))
    const unknown =
      k === 'country' ? f.unknownCountry : k === 'posted' ? f.unknownDate : f[k].includes('Unknown')
    const title =
      k === 'country' ? label(f.country) : k === 'posted' && f.posted ? label(f.posted) : titles[k]
    const active = open === k
    const canClearCountry = k === 'country' && !!f.country
    return (
      <div className={'dropdown ' + (active ? 'current' : '')} key={k}>
        <button
          type="button"
          className={'filter ' + (selected ? 'selected' : '')}
          aria-label={k === 'posted' && f.posted ? `Posted ${title.toLowerCase()}` : undefined}
          aria-expanded={active}
          onClick={(e) => toggle(k, e.currentTarget)}
        >
          <Icon size={16} />
          <span>{title}</span>
          {multi && !!selected && <b>{selected}</b>}
          {!canClearCountry && <ChevronDown size={14} />}
        </button>
        {canClearCountry && (
          <button
            type="button"
            className="clear-country selected"
            aria-label="Clear country"
            data-tooltip="Clear country"
            onClick={() => change('country', '')}
          >
            <X size={15} />
          </button>
        )}
        {active && (
          <div className="menu">
            {['role', 'skill', 'country'].includes(k) && (
              <label className="lookup">
                <Search size={16} />
                <input
                  autoFocus
                  placeholder={'Find ' + (k === 'country' ? 'a country' : titles[k].toLowerCase())}
                  value={search}
                  onChange={(e) => find(e.target.value)}
                />
              </label>
            )}
            <div className="options">
              {options.map((v) => (
                <label key={v}>
                  <input
                    type={multi ? 'checkbox' : 'radio'}
                    name={k}
                    checked={multi ? f[k].includes(v) : f[k] === v}
                    onChange={() => change(k, v)}
                  />
                  {label(v)}
                  {k !== 'country' && v && <small>{(counts[v] ?? 0).toLocaleString()}</small>}
                </label>
              ))}
              {!options.length && (
                <p className="muted">
                  {k === 'skill' && !keys.length
                    ? 'Skills will appear as jobs load.'
                    : 'No matching options'}
                </p>
              )}
            </div>
            {k !== 'role' && (multi || !!selected) && (
              <label className="unknown">
                <input
                  type="checkbox"
                  checked={unknown}
                  onChange={() =>
                    k === 'country'
                      ? set({ ...f, unknownCountry: !unknown })
                      : k === 'posted'
                        ? set({ ...f, unknownDate: !unknown })
                        : change(k, 'Unknown')
                  }
                />
                {multi && !selected
                  ? 'Unknown only'
                  : 'Include unknown ' +
                    (k === 'posted' ? 'posting date' : titles[k].toLowerCase())}
                <small>{(counts.Unknown ?? 0).toLocaleString()}</small>
              </label>
            )}
          </div>
        )}
      </div>
    )
  }
  const filterCount = groups.reduce((count, k) => count + f[k].length, f.posted ? 1 : 0)
  const visibility = [
    { key: 'hideApplied', label: 'Hide applied', count: results.applied },
    { key: 'showDismissed', label: 'Show dismissed', count: results.hidden },
    { key: 'showBlacklisted', label: 'Show blacklisted', count: results.blacklisted },
  ] as const
  const activeVisibility = visibility.filter(({ key }) => f[key]).length
  const onlyNew = f.view === 'new'
  return (
    <>
      <div className="toolbar">
        {dropdown('country')}
        <button
          className="filter mobile"
          aria-expanded={expanded}
          onClick={() => expand(!expanded)}
        >
          <SlidersHorizontal size={16} />
          Filters{filterCount > 0 && <b>{filterCount}</b>}
        </button>
        <div className={'more-filters ' + (expanded ? 'expanded' : '')}>
          {groups.map(dropdown)}
          {dropdown('posted')}
          {filterCount > 0 && (
            <button
              type="button"
              className="text"
              onClick={() =>
                set({
                  ...defaults,
                  order: f.order,
                  view: f.view,
                  hideApplied: f.hideApplied,
                  showDismissed: f.showDismissed,
                  showBlacklisted: f.showBlacklisted,
                })
              }
            >
              Clear all
            </button>
          )}
        </div>
      </div>
      {showResults && (
        <div className="summary">
          {(results.fresh > 0 || onlyNew) && (
            <button
              className={'new ' + (onlyNew ? 'on' : '')}
              aria-pressed={onlyNew}
              aria-label={results.fresh.toLocaleString() + ' new since your last visit'}
              onClick={() => set({ ...f, view: onlyNew ? 'all' : 'new' })}
            >
              <span>
                {results.fresh.toLocaleString()} new
                <span className="visit"> since your last visit</span>
              </span>
              {onlyNew && <X size={14} />}
            </button>
          )}
          <div className="result-controls">
            <div className={'dropdown visibility' + (open === 'visibility' ? ' current' : '')}>
              <button
                className={activeVisibility ? 'filter selected' : 'filter'}
                aria-expanded={open === 'visibility'}
                onClick={(e) => toggle('visibility', e.currentTarget)}
              >
                <Eye size={16} />
                Visibility
                {!!activeVisibility && <b>{activeVisibility}</b>}
                <ChevronDown size={14} />
              </button>
              {open === 'visibility' && (
                <div className="menu" role="group" aria-label="Job visibility">
                  <div className="options">
                    {visibility.map(({ key, label, count }) => (
                      <label key={key}>
                        <input
                          type="checkbox"
                          checked={f[key]}
                          onChange={() => set({ ...f, [key]: !f[key] })}
                        />
                        {label}
                        <small>{count.toLocaleString()}</small>
                      </label>
                    ))}
                  </div>
                </div>
              )}
            </div>
            <div className={'dropdown order' + (open === 'order' ? ' current' : '')}>
              <button
                type="button"
                className="filter"
                aria-label={'Sort jobs by ' + orders[f.order]}
                aria-expanded={open === 'order'}
                onClick={(e) => toggle('order', e.currentTarget)}
              >
                <ArrowDownWideNarrow size={16} />
                <span>{orders[f.order]}</span>
                <ChevronDown size={14} />
              </button>
              {open === 'order' && (
                <div className="menu">
                  <div className="options" role="radiogroup" aria-label="Sort jobs">
                    {(Object.keys(orders) as Filters['order'][]).map((order) => (
                      <label key={order}>
                        <input
                          type="radio"
                          name="order"
                          autoFocus={order === f.order}
                          checked={order === f.order}
                          onChange={() => sortBy(order)}
                          onClick={() => {
                            if (order === f.order) sortBy(order)
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') sortBy(order)
                          }}
                        />
                        {orders[order]}
                      </label>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  )
}
