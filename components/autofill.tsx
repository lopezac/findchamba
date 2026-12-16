import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Check, ChevronDown, FileUp, KeyRound, LoaderCircle, Sparkles } from 'lucide-react'
import {
  cvTypes,
  maxCvSize,
  providers,
  suggestions,
  type Provider,
  type Suggestions,
} from '@/lib/autofill'
import type { Profile } from '@/lib/model'
import { Input } from './ui/input'
import { Button } from './ui/button'

async function request(
  method: string,
  body?: string | File,
  type = 'text/plain',
  signal?: AbortSignal,
) {
  const response = await fetch('/api/autofill', {
    method,
    body,
    signal,
    cache: 'no-store',
    headers: { 'X-FindChamba': 'autofill', 'Content-Type': type },
  })
  const data = await response.json()
  return { status: response.status, data }
}

// provider is undefined while checking, null without a key.
// rejected holds the provider's answer when it refused the saved key.
export type KeyStatus = { provider?: Provider | null; error?: string; rejected?: string }

export function useApiKey() {
  const [status, setStatus] = useState<KeyStatus>({})
  useEffect(() => {
    let active = true
    request('GET')
      .then(({ data }) => {
        if (active) setStatus(data.error ? { error: data.error } : { provider: data.provider })
      })
      .catch(() => {
        if (active)
          setStatus({ error: 'Could not check your API key. Reopen Settings to try again.' })
      })
    return () => {
      active = false
    }
  }, [])
  return [status, setStatus] as const
}

export function ApiKey({
  status,
  update,
  focus,
}: {
  status: KeyStatus
  update: (provider: Provider | null) => void
  focus?: boolean
}) {
  const { provider, rejected } = status
  const [editing, setEditing] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function change(key?: string) {
    setBusy(true)
    setError('')
    try {
      const { data } = await request(key === undefined ? 'DELETE' : 'PUT', key)
      if (data.error) return setError(data.error)
      setEditing(false)
      update(data.provider)
    } catch {
      setError('Could not update your key. Try again.')
    } finally {
      setBusy(false)
    }
  }
  const remove = (
    <Button size="sm" variant="danger" disabled={busy} onClick={() => change()}>
      Remove key
    </Button>
  )
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <KeyRound size={17} className="text-primary" />
        <h3>OpenAI or Claude API key</h3>
        <span role="status" className="tag ml-auto">
          {provider === undefined
            ? status.error
              ? 'Unavailable'
              : 'Checking…'
            : provider
              ? providers[provider].name + ' •••••••• · ' + (rejected ? 'Rejected' : 'Saved')
              : 'Not configured'}
        </span>
      </div>
      <p className="text-[13px]">
        Only CV autofill uses this key. FindChamba saves it in a private file on this computer. Get
        an{' '}
        <a className="link" href={providers.openai.keys} target="_blank" rel="noreferrer">
          OpenAI key
        </a>{' '}
        or a{' '}
        <a className="link" href={providers.anthropic.keys} target="_blank" rel="noreferrer">
          Claude key
        </a>
        .
      </p>
      {rejected && <p role="alert">{rejected}</p>}
      {provider && !editing && !rejected ? (
        <div className="flex gap-2">
          <Button size="sm" variant="outline" disabled={busy} onClick={() => setEditing(true)}>
            Replace key
          </Button>
          {remove}
        </div>
      ) : (
        provider !== undefined && (
          <form
            className="flex flex-wrap gap-2"
            onSubmit={(event) => {
              event.preventDefault()
              const input = event.currentTarget.elements.namedItem('key') as HTMLInputElement
              void change(input.value)
            }}
          >
            <Input
              className="flex-1 min-w-36"
              aria-label="OpenAI or Claude API key"
              name="key"
              type="password"
              autoComplete="off"
              autoFocus={focus || editing}
              required
              maxLength={512}
              placeholder="sk-… or sk-ant-…"
              disabled={busy}
            />
            <Button disabled={busy} type="submit">
              Save key
            </Button>
            {editing && (
              <Button
                variant="ghost"
                disabled={busy}
                onClick={() => {
                  setEditing(false)
                  setError('')
                }}
              >
                Cancel
              </Button>
            )}
            {rejected && !editing && remove}
          </form>
        )
      )}
      {(error || status.error) && <p role="alert">{error || status.error}</p>}
    </div>
  )
}

function Upload({
  apply,
  busy,
  setBusy,
  status,
  reject,
  openKey,
}: {
  apply: (draft: Suggestions) => void
  busy: boolean
  setBusy: (busy: boolean) => void
  status: KeyStatus
  reject: (message: string) => void
  openKey: () => void
}) {
  const { provider, rejected } = status
  const [file, setFile] = useState<File>()
  const [error, setError] = useState('')
  const controller = useRef<AbortController | null>(null)
  useEffect(() => () => controller.current?.abort(), [])
  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!file || busy) return
    const extension = file.name.slice(file.name.lastIndexOf('.') + 1).toLowerCase()
    if (extension !== 'pdf' && extension !== 'docx' && extension !== 'txt')
      return setError('Choose a PDF, DOCX or TXT file.')
    if (!file.size || file.size > maxCvSize) return setError('Choose a nonempty CV up to 5 MB.')
    setError('')
    setBusy(true)
    controller.current = new AbortController()
    try {
      const { status, data } = await request(
        'POST',
        file,
        cvTypes[extension],
        controller.current.signal,
      )
      if (status === 401) {
        setFile(undefined)
        return reject(data.error)
      }
      if (data.error) return setError(data.error)
      apply(suggestions.parse(data.draft))
    } catch {
      setError('Could not read this CV. Try again or fill in the fields below.')
    } finally {
      setBusy(false)
    }
  }
  if (provider === undefined)
    return status.error ? (
      <p className="mt-3" role="alert">
        {status.error}
      </p>
    ) : (
      <p className="mt-3 text-[13px]">Checking your API key…</p>
    )
  if (!provider || rejected)
    return (
      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2">
        {rejected ? (
          <p role="alert">{rejected}</p>
        ) : (
          <p className="text-[13px]">Autofill needs an OpenAI or Claude API key.</p>
        )}
        <Button size="sm" variant="outline" disabled={busy} onClick={openKey}>
          <KeyRound />
          {rejected ? 'Replace API key' : 'Add API key'}
        </Button>
      </div>
    )
  return (
    <form onSubmit={submit} className="mt-3 grid gap-3">
      <label>
        CV file <span className="font-normal text-secondary">PDF, DOCX or TXT · Up to 5 MB</span>
        <input
          disabled={busy}
          required
          autoFocus
          type="file"
          accept=".pdf,.docx,.txt"
          className="w-full min-w-0 text-sm font-normal file:mr-3 file:rounded-md file:border file:border-line file:bg-white file:px-3 file:py-2 file:font-semibold file:cursor-pointer"
          onChange={(e) => {
            setFile(e.target.files?.[0])
            setError('')
          }}
        />
      </label>
      <p className="text-[13px]">
        {providers[provider].name} will receive your entire CV. API charges may apply. FindChamba
        won’t keep the file.
      </p>
      <Button className="justify-self-start" disabled={!file || busy} type="submit">
        {busy ? <LoaderCircle className="animate-spin" /> : <FileUp />}
        {busy ? 'Reading CV…' : 'Send to ' + providers[provider].name}
      </Button>
      {error && <p role="alert">{error}</p>}
    </form>
  )
}

export function Autofill({
  profile,
  update,
  busy,
  setBusy,
  status,
  reject,
  openKey,
}: {
  profile: Profile
  update: (profile: Profile) => void
  busy: boolean
  setBusy: (busy: boolean) => void
  status: KeyStatus
  reject: (message: string) => void
  openKey: () => void
}) {
  const [expanded, expand] = useState(false)
  const [previous, remember] = useState<Profile>()
  function apply(draft: Suggestions) {
    remember(profile)
    update({
      country: draft.country || profile.country,
      skills: draft.skills || profile.skills,
      years: draft.years ?? profile.years,
      languages: draft.languages || profile.languages,
    })
    expand(false)
  }
  return (
    <div className="rounded-xl border border-line bg-muted px-4 py-2 mb-3">
      <button
        className="flex w-full min-h-9 items-center gap-2 text-primary font-bold text-left"
        aria-expanded={expanded}
        disabled={busy}
        onClick={() => expand(!expanded)}
      >
        <Sparkles size={17} /> Autofill from CV
        <ChevronDown size={16} className={expanded ? 'ml-auto rotate-180' : 'ml-auto'} />
      </button>
      {expanded && (
        <Upload
          apply={apply}
          busy={busy}
          setBusy={setBusy}
          status={status}
          reject={reject}
          openKey={openKey}
        />
      )}
      {!expanded && previous && (
        <div role="status" className="mt-2 flex items-center gap-2 text-[13px]">
          <Check size={16} className="text-primary shrink-0" />
          Review the suggested details before saving.
          <button
            className="link ml-auto"
            onClick={() => {
              update(previous)
              remember(undefined)
            }}
          >
            Undo
          </button>
        </div>
      )}
    </div>
  )
}
