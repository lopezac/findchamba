import { useState, type FormEvent } from 'react'
import { MapPin } from 'lucide-react'
import { profileSchema, type Profile } from '@/lib/model'
import { Autofill, useAccess } from './autofill'
import { Modal, type Send } from './common'
import { Button } from './ui/button'
import { Input } from './ui/input'

export function Settings({
  initial,
  send,
  close,
  outcome,
}: {
  initial: { profile: Profile }
  send: Send
  close: () => void
  // The Sign in with ChatGPT result when Settings reopens after the callback.
  outcome?: string
}) {
  const [access, setAccess] = useAccess()
  const [profile, update] = useState(initial.profile)
  const [error, setError] = useState('')
  const [reading, setReading] = useState(false)
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const result = profileSchema.safeParse(profile)
    if (!result.success) return setError(result.error.issues[0].message)
    setError('')
    if (await send({ type: 'profile', profile: result.data })) close()
  }
  return (
    <Modal title="Settings" close={close}>
      <div className="settings-panel">
        <Autofill
          profile={profile}
          update={(draft) => {
            update(draft)
            setError('')
          }}
          busy={reading}
          setBusy={setReading}
          access={access}
          setAccess={setAccess}
          outcome={outcome}
        />
        <form id="profile" aria-label="Profile" onSubmit={save}>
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
              Languages
              <Input
                placeholder="Spanish, English"
                value={profile.languages}
                onChange={(e) => update({ ...profile, languages: e.target.value })}
              />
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
          </fieldset>
        </form>
      </div>
      {error && (
        <p className="mt-4" role="alert">
          {error}
        </p>
      )}
      <div className="mt-4 flex items-center justify-between gap-3 border-t border-line pt-3">
        <p className="text-[13px] max-sm:hidden">Applies to all new searches.</p>
        <Button form="profile" type="submit" className="max-sm:w-full" disabled={reading}>
          Save profile
        </Button>
      </div>
    </Modal>
  )
}
