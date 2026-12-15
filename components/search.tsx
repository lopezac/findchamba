import { useState, type FormEvent } from 'react'
import {
  ArrowRight,
  BookmarkPlus,
  ChevronDown,
  MapPin,
  Pencil,
  Play,
  Plus,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react'
import {
  codes,
  providers,
  arrangements,
  levels,
  profileSchema,
  criteriaSchema,
  type Profile,
  type Criteria,
  type Saved,
} from '@/lib/model'
import type { Workspace } from '@/lib/workspace'
import { Brand, Modal, type Send } from './common'
import { Button } from './ui/button'
import { Input } from './ui/input'

type ProfileProps = { profile: Profile; update: (p: Profile) => void }
function Country({ profile, update }: ProfileProps) {
  return (
    <label>
      Country
      <span className="relative">
        <MapPin size={16} className="absolute left-3 top-3 text-secondary" />
        <Input
          className="pl-9"
          required
          placeholder="e.g. Argentina"
          value={profile.country}
          onChange={(e) => update({ ...profile, country: e.target.value })}
        />
      </span>
    </label>
  )
}
function Background({ profile, update }: ProfileProps) {
  return (
    <>
      <label>
        Existing skills
        <Input
          placeholder="Python, SQL"
          value={profile.skills}
          onChange={(e) => update({ ...profile, skills: e.target.value })}
        />
      </label>
      <label>
        Years of experience
        <Input
          type="number"
          min={0}
          max={100}
          step="any"
          placeholder="Any"
          value={profile.years ?? ''}
          onChange={(e) =>
            update({ ...profile, years: e.target.value === '' ? null : Number(e.target.value) })
          }
        />
      </label>
      <label>
        Languages
        <Input
          placeholder="Spanish, English"
          value={profile.languages}
          onChange={(e) => update({ ...profile, languages: e.target.value })}
        />
      </label>
    </>
  )
}
export function ProfileForm({
  initial,
  send,
  close,
}: {
  initial: Profile
  send: Send
  close: () => void
}) {
  const [profile, update] = useState(initial)
  const [error, setError] = useState('')
  return (
    <Modal title="My profile" close={close}>
      <form
        className="stack"
        onSubmit={async (e) => {
          e.preventDefault()
          const result = profileSchema.safeParse(profile)
          if (!result.success) return setError(result.error.issues[0].message)
          if (await send({ type: 'profile', profile })) close()
        }}
      >
        <p>Your background is stored locally. Separate multiple skills or languages with commas.</p>
        <Country profile={profile} update={update} />
        <Background profile={profile} update={update} />
        {error && <p role="alert">{error}</p>}
        <Button type="submit">Save profile</Button>
      </form>
    </Modal>
  )
}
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
  if (!data.searches.length) return null
  return (
    <section className="panel p-5">
      <h2 className="mb-3">Saved searches</h2>
      {data.searches.map((s) => (
        <div key={s.id} className="flex gap-1 items-center border-t border-line pt-2 mt-2">
          <div className="flex-1 min-w-0">
            <b className="block break-words">{s.name}</b>
            <p className="text-xs">
              {s.criteria.roles} · {s.criteria.sources.length}{' '}
              {s.criteria.sources.length === 1 ? 'source' : 'sources'}
            </p>
          </div>
          <Button variant="ghost" size="icon" aria-label={'Edit ' + s.name} onClick={() => edit(s)}>
            <Pencil />
          </Button>
          <Button
            variant="soft"
            size="icon"
            aria-label={'Run ' + s.name}
            disabled={busy}
            onClick={() => send({ type: 'run', id: s.id })}
          >
            <Play />
          </Button>
        </div>
      ))}
    </section>
  )
}
type SearchProps = ProfileProps & {
  initial: Criteria
  editing?: Saved
  send: Send
  busy: boolean
  reset: () => void
}
export function SearchForm({ profile, update, initial, editing, send, busy, reset }: SearchProps) {
  const [criteria, set] = useState(editing?.criteria ?? initial)
  const change = (partial: Partial<Criteria>) => set({ ...criteria, ...partial })
  const [name, setName] = useState(editing?.name ?? '')
  const [naming, setNaming] = useState(false)
  const [error, setError] = useState('')
  const filters = [
    criteria.eligible,
    criteria.experience,
    criteria.level !== 'Any',
    criteria.arrangement !== 'Any',
    criteria.days,
    criteria.technologies,
    criteria.exclude,
  ].filter(Boolean).length
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const profileResult = profileSchema.safeParse(profile),
      result = criteriaSchema.safeParse(criteria)
    if (!profileResult.success) return setError(profileResult.error.issues[0].message)
    if (!result.success) return setError(result.error.issues[0].message)
    setError('')
    if (editing || naming) {
      if (!name.trim()) return setError('Enter a search name')
      if (await send({ type: 'save', profile, criteria, name, id: editing?.id })) {
        setNaming(false)
        reset()
      }
    } else if ((e.nativeEvent as SubmitEvent).submitter?.getAttribute('value') === 'save')
      setNaming(true)
    else await send({ type: 'adhoc', profile, criteria })
  }
  return (
    <form className="panel p-[22px] stack" onSubmit={submit}>
      <div className="flex items-center justify-between">
        <h2 className="flex items-center gap-2">
          <SlidersHorizontal size={19} />
          {editing ? 'Edit search' : 'New search'}
        </h2>
        {editing ? (
          <Button size="icon" variant="ghost" aria-label="Cancel edit" onClick={reset}>
            <X />
          </Button>
        ) : (
          <button
            type="button"
            className="subtle"
            onClick={() => {
              set({
                ...initial,
                roles: '',
                days: null,
                arrangement: 'Any',
                level: 'Any',
                technologies: '',
                exclude: '',
                eligible: false,
                experience: false,
                sources: [...codes],
              })
              setError('')
              setNaming(false)
            }}
          >
            Reset
          </button>
        )}
      </div>
      <label>
        Target roles
        <Input
          aria-label="Target roles"
          placeholder="e.g. Backend, Back-end"
          required
          value={criteria.roles}
          onChange={(e) => change({ roles: e.target.value })}
        />
        <small>Separate roles or spellings with commas</small>
      </label>
      <Country profile={profile} update={update} />
      <details className="filters">
        <summary className="flex items-center gap-2">
          More filters {filters > 0 && <span className="count">{filters}</span>}
          <ChevronDown className="ml-auto" size={16} />
        </summary>
        <div className="stack pt-4">
          <label className="check">
            <input
              type="checkbox"
              checked={criteria.eligible}
              onChange={(e) => change({ eligible: e.target.checked })}
            />
            Eligible in my country
          </label>
          <label>
            Work arrangement
            <select
              value={criteria.arrangement}
              onChange={(e) => change({ arrangement: e.target.value as Criteria['arrangement'] })}
            >
              {['Any', ...arrangements].map((a) => (
                <option key={a}>{a}</option>
              ))}
            </select>
          </label>
          <label>
            Seniority
            <select
              value={criteria.level}
              onChange={(e) => change({ level: e.target.value as Criteria['level'] })}
            >
              {['Any', ...levels].map((a) => (
                <option key={a}>{a}</option>
              ))}
            </select>
          </label>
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
              placeholder="Go, React"
              value={criteria.technologies}
              onChange={(e) => change({ technologies: e.target.value })}
            />
            <small>Match any listed technology</small>
          </label>
          <label>
            Exclude keywords
            <Input
              placeholder="Intern, blockchain"
              value={criteria.exclude}
              onChange={(e) => change({ exclude: e.target.value })}
            />
          </label>
          <h3>My background</h3>
          <Background profile={profile} update={update} />
          <label className="check">
            <input
              type="checkbox"
              checked={criteria.experience}
              onChange={(e) => change({ experience: e.target.checked })}
            />
            Filter by my experience
          </label>
          {criteria.experience && profile.years === null && (
            <small>Enter years of experience to apply this filter.</small>
          )}
        </div>
      </details>
      <fieldset>
        <legend className="mb-2 font-semibold">Sources</legend>
        {codes.map((code) => (
          <label className="check source" key={code}>
            <Brand code={code} />
            {providers[code]}
            <input
              className="ml-auto"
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
          </label>
        ))}
      </fieldset>
      {criteria.eligible && (
        <small>Location filter uses your country. Unknown eligibility stays visible.</small>
      )}
      {error && <p role="alert">{error}</p>}
      {editing || naming ? (
        <>
          <label>
            Search name
            <Input
              required
              maxLength={180}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="My next role"
            />
          </label>
          <div className="flex gap-2">
            <Button type="submit" className="flex-1" disabled={busy}>
              {editing ? 'Save changes' : 'Save search'}
              <ArrowRight />
            </Button>
            <Button variant="outline" onClick={() => (editing ? reset() : setNaming(false))}>
              Cancel
            </Button>
          </div>
        </>
      ) : (
        <div className="grid gap-2.5">
          <Button size="lg" type="submit" disabled={busy}>
            <Search />
            Search jobs
          </Button>
          <Button variant="outline" type="submit" value="save" disabled={busy}>
            <BookmarkPlus />
            Save search
          </Button>
        </div>
      )}
    </form>
  )
}
export function Manual({
  send,
  close,
  open,
}: {
  send: Send
  close: () => void
  open: (id: number) => void
}) {
  const [existing, setExisting] = useState<number>()
  return (
    <Modal title="Add a job" close={close}>
      <form
        className="stack"
        onSubmit={async (e) => {
          e.preventDefault()
          const data = new FormData(e.currentTarget)
          const field = (name: string) => String(data.get(name)).trim()
          const reply = await send({
            type: 'manual',
            title: field('title'),
            employer: field('employer'),
            url: field('link'),
            notes: field('notes'),
          })
          if (reply?.job) {
            if (reply.duplicate) setExisting(reply.job)
            else open(reply.job)
          }
        }}
      >
        <label>
          Title
          <Input name="title" required pattern=".*\S.*" maxLength={180} />
        </label>
        <label>
          Employer
          <Input name="employer" required pattern=".*\S.*" maxLength={180} />
        </label>
        <label>
          Vacancy link
          <Input name="link" type="url" placeholder="https://…" pattern="https?://.+" />
        </label>
        <label>
          Personal notes
          <textarea name="notes" />
        </label>
        {existing && (
          <div>
            This link is already in your catalog.{' '}
            <button type="button" className="link" onClick={() => open(existing)}>
              Open existing job
            </button>
          </div>
        )}
        <Button type="submit">
          <Plus />
          Add job
        </Button>
      </form>
    </Modal>
  )
}
