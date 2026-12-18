import { useEffect, useRef, useState } from 'react'
import { Flag, X } from 'lucide-react'
import { employerKey } from '@/lib/model'
import type { BlacklistChange } from '@/lib/blacklist'
import type { Blacklist } from './client'

type Props = {
  initial?: string
  entries: Blacklist
  save: (change: BlacklistChange) => Promise<void>
  close: () => void
}

export function BlacklistDialog({ initial, entries, save, close }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [name, setName] = useState(initial ?? '')
  const [reason, setReason] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, fail] = useState('')
  const key = employerKey(name)
  const duplicate = entries.some((entry) => entry.key === key)

  useEffect(() => {
    dialog.current?.showModal()
    dialog.current?.querySelector<HTMLInputElement>('input:not([readonly])')?.focus()
  }, [])

  async function submit(change: BlacklistChange) {
    setSaving(true)
    fail('')
    try {
      await save(change)
      dialog.current?.close()
    } catch {
      fail('Could not save your blacklist. Try again.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <dialog
      ref={dialog}
      className="blacklist"
      aria-labelledby="blacklist-title"
      onClose={close}
      onKeyDown={(event) => event.stopPropagation()}
    >
      <div className="blacklist-heading">
        <h2 id="blacklist-title">Blacklist company</h2>
        <button className="icon" aria-label="Close" onClick={() => dialog.current?.close()}>
          <X />
        </button>
      </div>
      <p className="muted">Current and future jobs from this company will be hidden by default.</p>
      <form
        onSubmit={(event) => {
          event.preventDefault()
          if (key && !duplicate && !saving) void submit({ action: 'save', name, reason })
        }}
      >
        <label>
          Company name
          <input
            required
            value={name}
            maxLength={500}
            readOnly={!!initial}
            onChange={(event) => setName(event.target.value)}
          />
        </label>
        {duplicate && <p role="status">This company is already on your blacklist.</p>}
        {!!name.trim() && !key && <p role="alert">Enter a name with letters or numbers.</p>}
        <label>
          Reason (optional)
          <input
            value={reason}
            maxLength={500}
            onChange={(event) => setReason(event.target.value)}
          />
        </label>
        <div className="blacklist-buttons">
          <button type="button" className="text" onClick={() => dialog.current?.close()}>
            Cancel
          </button>
          <button className="primary" disabled={!key || duplicate || saving}>
            <Flag size={15} /> Add to blacklist
          </button>
        </div>
      </form>
      {error && <p role="alert">{error}</p>}
    </dialog>
  )
}
