import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { Check, ChevronDown, FileUp, LoaderCircle, Sparkles } from 'lucide-react'
import { chatgptUsage, cvTypes, maxCvSize, suggestions, type Suggestions } from '@/lib/autofill'
import type { Profile } from '@/lib/model'
import { Button } from './ui/button'
import { ChatGPTLogo } from './chatgpt-logo'

const headers = { 'X-FindChamba': 'autofill' }

// connected is undefined while checking. email names the saved ChatGPT account.
// rejected and notice explain why the user needs to sign in again.
export type Access = {
  connected?: boolean
  email?: string
  error?: string
  rejected?: string
  notice?: string
}

// Messages for the ?chatgpt= outcome of the sign-in callback.
const outcomes: Record<string, string> = {
  declined: 'ChatGPT plan use wasn’t allowed. Continue with ChatGPT and allow it to use autofill.',
  expired: 'The sign-in expired or started in another window. Continue with ChatGPT again.',
  mismatch:
    'You chose a different ChatGPT account. Continue with the same account, or select Use a different account.',
  failed: 'Could not sign in with ChatGPT. Try again.',
}

export function useAccess() {
  const [access, setAccess] = useState<Access>({})
  useEffect(() => {
    let active = true
    fetch('/api/autofill', { cache: 'no-store', headers })
      .then((response) => response.json())
      .then((data) => {
        if (active)
          setAccess(
            data.error ? { error: data.error } : { connected: data.connected, email: data.email },
          )
      })
      .catch(() => {
        if (active)
          setAccess({
            error: 'Could not check your ChatGPT sign-in. Reopen Settings to try again.',
          })
      })
    return () => {
      active = false
    }
  }, [])
  return [access, setAccess] as const
}

function SignIn({
  access,
  busy,
  setBusy,
  message,
}: {
  access: Access
  busy: boolean
  setBusy: (busy: boolean) => void
  message?: string
}) {
  const [error, setError] = useState('')
  async function start(fresh: boolean) {
    setBusy(true)
    setError('')
    try {
      const response = await fetch('/api/chatgpt' + (fresh ? '?fresh' : ''), {
        method: 'POST',
        cache: 'no-store',
        headers,
      })
      const data = await response.json()
      if (!response.ok || !data.url) throw new Error(data.error)
      // OpenAI returns to /auth/callback, which reopens Settings here.
      window.location.assign(data.url)
    } catch (e) {
      setBusy(false)
      setError(
        e instanceof Error && e.message
          ? e.message
          : 'Could not start the ChatGPT sign-in. Try again.',
      )
    }
  }
  return (
    <div className="mt-3 grid gap-3">
      <div className="grid gap-1">
        <h3>Use your ChatGPT plan</h3>
        <p className="text-[13px]">
          Complete eligible AI requests in this app with usage included in your ChatGPT plan or
          credits balance.
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <Button data-oai-siwc-button="" disabled={busy} onClick={() => start(false)}>
          {busy ? <LoaderCircle className="animate-spin" /> : <ChatGPTLogo />}
          Continue with ChatGPT
        </Button>
        {access.email && (
          <button className="link text-[13px]" disabled={busy} onClick={() => start(true)}>
            Use a different account
          </button>
        )}
      </div>
      {(error || message) && <p role="alert">{error || message}</p>}
    </div>
  )
}

function Plan({
  access,
  busy,
  setBusy,
  setAccess,
}: {
  access: Access
  busy: boolean
  setBusy: (busy: boolean) => void
  setAccess: (access: Access) => void
}) {
  const [error, setError] = useState('')
  async function signOut() {
    setBusy(true)
    setError('')
    try {
      const response = await fetch('/api/chatgpt', { method: 'DELETE', cache: 'no-store', headers })
      const data = await response.json()
      if (!response.ok) return setError(data.error)
      setAccess({
        connected: data.connected,
        email: data.email,
        notice: data.revoked
          ? undefined
          : 'Signed out on this computer, but OpenAI didn’t confirm it. To disconnect FindChamba, open ChatGPT Settings → Security and login.',
      })
    } catch {
      setError('Could not sign out. Try again.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <p className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px]">
        <span className="font-semibold text-ink">Using ChatGPT plan</span>
        {access.email && <span>{access.email}</span>}
        <a className="link" href={chatgptUsage} target="_blank" rel="noreferrer">
          Manage usage
        </a>
        <button className="link sm:ml-auto" disabled={busy} onClick={signOut}>
          Sign out
        </button>
      </p>
      {error && <p role="alert">{error}</p>}
    </>
  )
}

function Upload({
  apply,
  busy,
  setBusy,
  setAccess,
}: {
  apply: (draft: Suggestions) => void
  busy: boolean
  setBusy: (busy: boolean) => void
  setAccess: (access: Access) => void
}) {
  const [file, setFile] = useState<File>()
  const [error, setError] = useState('')
  const [usage, setUsage] = useState(false)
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
    setUsage(false)
    setBusy(true)
    controller.current = new AbortController()
    try {
      const response = await fetch('/api/autofill', {
        method: 'POST',
        body: file,
        signal: controller.current.signal,
        cache: 'no-store',
        headers: { ...headers, 'Content-Type': cvTypes[extension] },
      })
      const data = await response.json()
      // The server cleared a sign-in that ChatGPT no longer accepts.
      if (response.status === 401 && data.connected === false)
        return setAccess({ connected: false, email: data.email, rejected: data.error })
      if (data.error) {
        setUsage(!!data.usage)
        return setError(data.error)
      }
      apply(suggestions.parse(data.draft))
    } catch {
      setError('Could not read this CV. Try again or fill in the fields below.')
    } finally {
      setBusy(false)
    }
  }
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
        OpenAI will receive your entire CV. This counts toward your ChatGPT plan’s usage limits.
        FindChamba won’t keep the file.
      </p>
      <Button className="justify-self-start" disabled={!file || busy} type="submit">
        {busy ? <LoaderCircle className="animate-spin" /> : <FileUp />}
        {busy ? 'Reading CV…' : 'Send to ChatGPT'}
      </Button>
      {error && (
        <p role="alert">
          {error}{' '}
          {usage && (
            <a className="link" href={chatgptUsage} target="_blank" rel="noreferrer">
              Manage usage
            </a>
          )}
        </p>
      )}
    </form>
  )
}

export function Autofill({
  profile,
  update,
  busy,
  setBusy,
  access,
  setAccess,
  outcome,
}: {
  profile: Profile
  update: (profile: Profile) => void
  busy: boolean
  setBusy: (busy: boolean) => void
  access: Access
  setAccess: (access: Access) => void
  // The sign-in callback's result when Settings opens after it.
  outcome?: string
}) {
  const id = useId()
  const [expanded, expand] = useState(!!outcome)
  const [welcome, setWelcome] = useState(outcome === 'welcome')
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
  function panel() {
    if (access.connected === undefined)
      return access.error ? (
        <p className="mt-3" role="alert">
          {access.error}
        </p>
      ) : (
        <p className="mt-3 text-[13px]">Checking your ChatGPT sign-in…</p>
      )
    if (!access.connected)
      return (
        <SignIn
          access={access}
          busy={busy}
          setBusy={setBusy}
          message={access.rejected || access.notice || (outcome && outcomes[outcome])}
        />
      )
    // Shown once, after the first sign-in on this installation.
    if (welcome)
      return (
        <div
          role="group"
          aria-labelledby={id}
          className="mt-3 grid gap-2 rounded-lg border border-line bg-white p-4"
        >
          <h3 id={id}>You’re using your ChatGPT plan</h3>
          <p className="text-[13px]">
            Eligible usage in this app uses your ChatGPT plan. Manage usage in your ChatGPT
            settings.
          </p>
          <Button
            size="sm"
            className="justify-self-start"
            autoFocus
            onClick={() => setWelcome(false)}
          >
            Got it
          </Button>
        </div>
      )
    return (
      <>
        <Plan access={access} busy={busy} setBusy={setBusy} setAccess={setAccess} />
        <Upload apply={apply} busy={busy} setBusy={setBusy} setAccess={setAccess} />
      </>
    )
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
      {expanded && panel()}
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
