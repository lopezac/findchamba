import { useId, useState, type FormEvent } from 'react'
import { MapPin } from 'lucide-react'
import { profileSchema, type Profile } from '@/lib/model'
import { ApiKey, Autofill, useApiKey } from './autofill'
import { Modal, type Send } from './common'
import { Button } from './ui/button'
import { Input } from './ui/input'

const tabs = { profile: 'Profile', key: 'API key' } as const
type Tab = keyof typeof tabs
const order = Object.keys(tabs) as Tab[]

export function Settings({
  initial,
  send,
  close,
}: {
  initial: { profile: Profile }
  send: Send
  close: () => void
}) {
  const id = useId()
  const [tab, setTab] = useState<Tab>('profile')
  // Return to the CV upload after saving a key requested from Autofill.
  const [resume, setResume] = useState(false)
  const [status, setStatus] = useApiKey()
  const [profile, update] = useState(initial.profile)
  const [error, setError] = useState('')
  const [reading, setReading] = useState(false)
  function select(next: Tab, focus = false) {
    setTab(next)
    setResume(false)
    if (focus) document.getElementById(id + next)?.focus()
  }
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const result = profileSchema.safeParse(profile)
    if (!result.success) return setError(result.error.issues[0].message)
    setError('')
    if (await send({ type: 'profile', profile: result.data })) close()
  }
  return (
    <Modal title="Settings" close={close}>
      <div
        role="tablist"
        aria-label="Settings"
        className="settings-tabs"
        onKeyDown={(e) => {
          const index = order.indexOf(tab)
          const moves: Record<string, number> = {
            ArrowRight: index + 1,
            ArrowLeft: index - 1,
            Home: 0,
            End: order.length - 1,
          }
          if (!(e.key in moves) || reading) return
          e.preventDefault()
          select(order[(moves[e.key] + order.length) % order.length], true)
        }}
      >
        {order.map((name) => (
          <button
            key={name}
            id={id + name}
            role="tab"
            aria-selected={tab === name}
            aria-controls={id + name + '-panel'}
            tabIndex={tab === name ? 0 : -1}
            disabled={reading && tab !== name}
            onClick={() => select(name)}
          >
            {tabs[name]}
          </button>
        ))}
      </div>
      <div
        className="settings-panel"
        role="tabpanel"
        id={id + 'profile-panel'}
        aria-labelledby={id + 'profile'}
        hidden={tab !== 'profile'}
      >
        <Autofill
          profile={profile}
          update={(draft) => {
            update(draft)
            setError('')
          }}
          busy={reading}
          setBusy={setReading}
          status={status}
          reject={(rejected) => setStatus((current) => ({ ...current, rejected }))}
          openKey={() => {
            setTab('key')
            setResume(true)
          }}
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
      {tab === 'key' && (
        <div
          className="settings-panel"
          role="tabpanel"
          id={id + 'key-panel'}
          aria-labelledby={id + 'key'}
        >
          <ApiKey
            status={status}
            focus={resume}
            update={(provider) => {
              setStatus({ provider })
              if (resume && provider) select('profile')
            }}
          />
        </div>
      )}
      {tab === 'profile' && (
        <>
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
        </>
      )}
    </Modal>
  )
}
