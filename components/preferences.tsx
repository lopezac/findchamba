import { useState, type FormEvent } from 'react'
import { MapPin } from 'lucide-react'
import {
  arrangements,
  experienceLimit,
  levels,
  settingsSchema,
  type Preferences as JobPreferences,
  type Profile,
} from '@/lib/model'
import { Autofill } from './autofill'
import { Modal, type Send } from './common'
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

export function Preferences({
  initial,
  send,
  close,
}: {
  initial: { profile: Profile; preferences: JobPreferences }
  send: Send
  close: () => void
}) {
  const [profile, update] = useState(initial.profile)
  const [preferences, setPreferences] = useState(initial.preferences)
  const [error, setError] = useState('')
  const [reading, setReading] = useState(false)
  const automatic = experienceLimit(profile.years, null)
  const change = (patch: Partial<JobPreferences>) => setPreferences({ ...preferences, ...patch })
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const result = settingsSchema.safeParse({ profile, preferences })
    if (!result.success) return setError(result.error.issues[0].message)
    setError('')
    if (await send({ type: 'profile', ...result.data })) close()
  }
  return (
    <Modal title="Preferences" close={close}>
      <div className="preferences">
        <Autofill
          profile={profile}
          update={(draft) => {
            update(draft)
            setError('')
          }}
          busy={reading}
          setBusy={setReading}
        />

        <form id="preferences" aria-label="Preferences" onSubmit={save}>
          <fieldset
            className="grid min-w-0 items-start gap-y-3 gap-x-6 md:grid-cols-2"
            disabled={reading}
          >
            <label>
              Country
              <span className="relative">
                <MapPin size={16} className="absolute left-3 top-3 text-secondary" />
                <Input
                  aria-label="Country"
                  className="pl-9"
                  required
                  placeholder="e.g. Argentina"
                  value={profile.country}
                  onChange={(e) => update({ ...profile, country: e.target.value })}
                />
              </span>
              <small>We hide jobs that rule out your country.</small>
            </label>
            <label>
              Target roles
              <Input
                required
                aria-label="Target roles"
                placeholder="e.g. Backend, Back-end"
                value={preferences.roles}
                onChange={(e) => change({ roles: e.target.value })}
              />
              <small>Separate up to five roles or spellings with commas.</small>
            </label>
            <label>
              Existing skills
              <Input
                placeholder="Python, SQL"
                value={profile.skills}
                onChange={(e) => update({ ...profile, skills: e.target.value })}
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
            <fieldset>
              <legend className="text-[13px] font-semibold">Work arrangement</legend>
              <small>Leave unchecked to include all arrangements.</small>
              <div className="flex flex-wrap gap-x-5 gap-y-2 mt-2">
                <Checkboxes
                  options={arrangements}
                  selected={preferences.arrangements}
                  onChange={(arrangements) => change({ arrangements })}
                />
              </div>
            </fieldset>
            <label>
              Years of experience
              <Input
                type="number"
                min={0}
                max={100}
                step="any"
                placeholder="e.g. 2.5"
                value={profile.years ?? ''}
                onChange={(e) =>
                  update({
                    ...profile,
                    years: e.target.value === '' ? null : e.target.valueAsNumber,
                  })
                }
              />
            </label>
            <fieldset className="md:col-span-2">
              <legend className="text-[13px] font-semibold">Experience required by the job</legend>
              <div className="grid grid-cols-2 gap-3 mt-2 items-end md:grid-cols-3">
                <label className="text-xs text-secondary">
                  Minimum years
                  <Input
                    type="number"
                    min={0}
                    max={100}
                    placeholder="0"
                    value={preferences.minYears ?? ''}
                    onChange={(e) =>
                      change({ minYears: e.target.value === '' ? null : e.target.valueAsNumber })
                    }
                  />
                </label>
                <label className="text-xs text-secondary">
                  Maximum years
                  <Input
                    type="number"
                    min={0}
                    max={100}
                    placeholder={automatic === null ? 'No limit' : String(automatic)}
                    value={preferences.maxYears ?? ''}
                    onChange={(e) =>
                      change({ maxYears: e.target.value === '' ? null : e.target.valueAsNumber })
                    }
                  />
                </label>
                <small className="col-span-2 md:col-span-1 md:pb-0.5">
                  The maximum defaults to your experience rounded up.
                </small>
              </div>
            </fieldset>
            <fieldset className="md:col-span-2">
              <legend className="text-[13px] font-semibold">Seniority titles</legend>
              <small>Select one or more. Leave blank for any level.</small>
              <div className="grid grid-cols-2 md:grid-cols-5 gap-2 mt-2">
                <Checkboxes
                  options={levels}
                  selected={preferences.levels}
                  onChange={(levels) => change({ levels })}
                />
              </div>
            </fieldset>
          </fieldset>
        </form>
      </div>
      {error && (
        <p className="mt-4" role="alert">
          {error}
        </p>
      )}
      <div className="mt-4 flex items-center justify-between gap-3 border-t border-line pt-3">
        <p className="text-[13px] max-sm:hidden">Applies to all new and saved searches.</p>
        <Button form="preferences" type="submit" className="max-sm:w-full" disabled={reading}>
          Save preferences
        </Button>
      </div>
    </Modal>
  )
}
