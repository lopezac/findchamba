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

function KeySettings({
  onReady,
  rejected,
}: {
  onReady?: (provider: Provider) => void
  rejected?: boolean
}) {
  const [configured, setConfigured] = useState<Provider | null>()
  const [editing, setEditing] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    let active = true
    request('GET')
      .then(({ data }) => {
        if (!active) return
        if (data.error) return setError(data.error)
        setConfigured(data.provider)
        if (data.provider && !rejected) onReady?.(data.provider)
      })
      .catch(() => {
        if (active) setError('Could not check your API key. Reopen this form to try again.')
      })
    return () => {
      active = false
    }
  }, [onReady, rejected])

  async function change(key?: string) {
    setBusy(true)
    setError('')
    try {
      const { data } = await request(key === undefined ? 'DELETE' : 'PUT', key)
      if (data.error) return setError(data.error)
      setConfigured(data.provider)
      setEditing(false)
      if (data.provider) onReady?.(data.provider)
    } catch {
      setError('Could not update your key. Try again.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="grid gap-3">
      {!onReady && (
        <div className="flex flex-wrap items-center gap-2">
          <KeyRound size={17} className="text-primary" />
          <h3>API key</h3>
          <span role="status" className="tag ml-auto">
            {configured === undefined
              ? 'Checking…'
              : configured
                ? providers[configured].name + ' •••••••• · Saved'
                : 'Not configured'}
          </span>
        </div>
      )}
      <p className="text-[13px]">
        {onReady
          ? 'Add an OpenAI or Claude API key to autofill from a CV.'
          : 'Only CV autofill uses this key.'}{' '}
        FindChamba saves it in a private file on this computer. Get an{' '}
        <a className="link" href={providers.openai.keys} target="_blank" rel="noreferrer">
          OpenAI key
        </a>{' '}
        or a{' '}
        <a className="link" href={providers.anthropic.keys} target="_blank" rel="noreferrer">
          Claude key
        </a>
        .
      </p>
      {configured && !editing && !rejected ? (
        <div className="flex gap-2">
          <Button size="sm" variant="outline" disabled={busy} onClick={() => setEditing(true)}>
            Replace key
          </Button>
          <Button size="sm" variant="danger" disabled={busy} onClick={() => change()}>
            Remove key
          </Button>
        </div>
      ) : (
        configured !== undefined && (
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
          </form>
        )
      )}
      {error && <p role="alert">{error}</p>}
    </div>
  )
}

function Upload({
  apply,
  busy,
  setBusy,
}: {
  apply: (draft: Suggestions) => void
  busy: boolean
  setBusy: (busy: boolean) => void
}) {
  const [provider, setProvider] = useState<Provider>()
  const [keyError, setKeyError] = useState('')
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
        setKeyError(data.error)
        setProvider(undefined)
        return
      }
      if (data.error) return setError(data.error)
      apply(suggestions.parse(data.draft))
    } catch {
      setError('Could not read this CV. Try again or fill in the fields below.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="mt-3 grid gap-3">
      {provider ? (
        <form onSubmit={submit} className="grid gap-3">
          <label>
            CV file{' '}
            <span className="font-normal text-secondary">PDF, DOCX or TXT · Up to 5 MB</span>
            <input
              disabled={busy}
              required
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
            {providers[provider].name} will receive your entire CV. API charges may apply.
            FindChamba won’t keep the file.
          </p>
          <Button className="justify-self-start" disabled={!file || busy} type="submit">
            {busy ? <LoaderCircle className="animate-spin" /> : <FileUp />}
            {busy ? 'Reading CV…' : 'Send to ' + providers[provider].name}
          </Button>
        </form>
      ) : (
        <>
          {keyError && <p role="alert">{keyError}</p>}
          <KeySettings onReady={setProvider} rejected={!!keyError} />
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </div>
  )
}

export function Autofill({
  profile,
  update,
  busy,
  setBusy,
}: {
  profile: Profile
  update: (profile: Profile) => void
  busy: boolean
  setBusy: (busy: boolean) => void
}) {
  const [expanded, expand] = useState(false)
  const [keyOpen, setKeyOpen] = useState(false)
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
      <div className="flex items-center gap-2">
        <button
          className="flex flex-1 items-center gap-2 text-primary font-bold text-left"
          aria-expanded={expanded}
          disabled={busy}
          onClick={() => {
            setKeyOpen(false)
            expand(!expanded)
          }}
        >
          <Sparkles size={17} /> Autofill from CV
          <ChevronDown size={16} className={expanded ? 'ml-auto rotate-180' : 'ml-auto'} />
        </button>
        <Button
          aria-label="Manage API key"
          title="Manage API key"
          size="icon"
          variant="ghost"
          disabled={busy}
          aria-expanded={keyOpen}
          onClick={() => {
            expand(false)
            setKeyOpen(!keyOpen)
          }}
        >
          <KeyRound />
        </Button>
      </div>
      {keyOpen && (
        <div className="mt-3">
          <KeySettings />
        </div>
      )}
      {expanded && <Upload apply={apply} busy={busy} setBusy={setBusy} />}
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
