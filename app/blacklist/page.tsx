'use client'
import { useEffect, useRef, useState } from 'react'
import { Pencil, Plus, Search, Trash2 } from 'lucide-react'
import { BlacklistDialog } from '@/components/blacklist'
import { get, saveBlacklist, type Blacklist } from '@/components/client'
import type { BlacklistChange } from '@/lib/blacklist'
import { employerKey } from '@/lib/model'

type Row = Blacklist[number] & { id: string }

// Keep the next cell focused when a rename changes the key and sort order.
function rows(list: Blacklist, previous: Row[] = [], change?: BlacklistChange): Row[] {
  const ids = new Map(previous.map(({ key, id }) => [key, id]))
  if (change?.action === 'rename') {
    const id = ids.get(employerKey(change.name))
    if (id) ids.set(employerKey(change.newName), id)
  }
  return list.map((entry) => ({ ...entry, id: ids.get(entry.key) ?? crypto.randomUUID() }))
}

type CellProps = {
  entry: Blacklist[number]
  field: 'name' | 'reason'
  entries: Blacklist
  save: (change: BlacklistChange) => Promise<void>
}

function EditableCell({ entry, field, entries, save }: CellProps) {
  const [draft, edit] = useState<string>()
  const [saving, setSaving] = useState(false)
  const [error, fail] = useState('')
  const restoreFocus = useRef(false)
  const isName = field === 'name'
  const label = (isName ? 'Edit company name for ' : 'Edit reason for ') + entry.name

  async function commit(value: string) {
    if (saving) return
    if (value === entry[field]) {
      edit(undefined)
      return
    }
    if (isName) {
      const key = employerKey(value)
      if (!key) return fail('Enter a name with letters or numbers.')
      if (key !== entry.key && entries.some((company) => company.key === key))
        return fail('This company is already on your blacklist.')
    }
    setSaving(true)
    try {
      await save(
        isName
          ? { action: 'rename', name: entry.name, newName: value }
          : { action: 'reason', name: entry.name, reason: value },
      )
      edit(undefined)
    } catch {
      fail('Could not save this change. Check the blacklist and try again.')
    } finally {
      setSaving(false)
    }
  }

  if (draft === undefined)
    return (
      <button
        className="editable"
        aria-label={label}
        ref={(button) => {
          if (button && restoreFocus.current && document.activeElement === document.body)
            button.focus({ preventScroll: true })
          restoreFocus.current = false
        }}
        onClick={() => {
          fail('')
          edit(entry[field])
        }}
      >
        {entry[field] || <span className="placeholder">Add reason</span>}
        <Pencil size={13} />
      </button>
    )

  return (
    <>
      <input
        className="cell-input"
        autoFocus
        aria-label={label}
        aria-invalid={!!error}
        readOnly={saving}
        maxLength={500}
        value={draft}
        onChange={(event) => {
          fail('')
          edit(event.target.value)
        }}
        onBlur={(event) => void commit(event.currentTarget.value.trim())}
        onKeyDown={(event) => {
          if (saving || event.nativeEvent.isComposing) return
          if (event.key === 'Escape') {
            restoreFocus.current = true
            edit(undefined)
          } else if (event.key === 'Enter') {
            restoreFocus.current = true
            void commit(draft.trim())
          }
        }}
      />
      {error && <p role="alert">{error}</p>}
    </>
  )
}

export default function BlacklistPage() {
  const [entries, setEntries] = useState<Row[]>()
  const [query, search] = useState('')
  const [dialog, show] = useState(false)
  const [removing, remove] = useState(false)
  const [error, fail] = useState('')

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    get<Blacklist>('/api/blacklist', { signal })
      .then((list) => setEntries(rows(list)))
      .catch(() => {
        if (!signal.aborted) fail('Could not load your blacklist.')
      })
    return () => controller.abort()
  }, [])

  async function save(change: BlacklistChange) {
    fail('')
    setEntries(rows(await saveBlacklist(change), entries, change))
    if (change.action === 'save') search('')
  }

  async function removeCompany(name: string) {
    remove(true)
    try {
      await save({ action: 'remove', name })
    } catch {
      fail('Could not remove this company from your blacklist.')
    } finally {
      remove(false)
    }
  }

  const term = employerKey(query)
  const visible = entries?.filter((entry) => entry.key.includes(term))
  return (
    <main className="blacklist-page">
      <div className="title-row">
        <h1>
          Blacklist
          {entries && <span className="job-count"> ({entries.length.toLocaleString()})</span>}
        </h1>
        <button className="primary" disabled={!entries || removing} onClick={() => show(true)}>
          <Plus size={16} /> Add company
        </button>
      </div>
      <p className="muted">
        Jobs from these companies are hidden by default. To see them, check{' '}
        <strong>Show blacklisted</strong> under <strong>Visibility</strong> on Jobs.
      </p>
      <div className="toolbar">
        <label className="lookup">
          <Search size={18} />
          <input
            type="search"
            aria-label="Search companies"
            placeholder="Search companies"
            value={query}
            onChange={(e) => search(e.target.value)}
          />
        </label>
      </div>
      {error && <p role="alert">{error}</p>}
      {!entries && !error && <p className="loading">Loading blacklist…</p>}
      {entries && visible && (
        <div className="panel">
          {!visible.length ? (
            <p className="empty muted" role="status">
              {entries.length ? 'No matching companies.' : 'Your blacklist is empty.'}
            </p>
          ) : (
            <table aria-label="Blacklisted companies">
              <thead>
                <tr>
                  <th>Company</th>
                  <th>Reason</th>
                  <th aria-label="Remove company" />
                </tr>
              </thead>
              <tbody>
                {visible.map((entry) => (
                  <tr key={entry.id}>
                    <th scope="row">
                      <EditableCell entry={entry} field="name" entries={entries} save={save} />
                    </th>
                    <td className="muted">
                      <EditableCell entry={entry} field="reason" entries={entries} save={save} />
                    </td>
                    <td>
                      <button
                        className="icon"
                        disabled={removing}
                        aria-label={'Remove ' + entry.name + ' from blacklist'}
                        data-tooltip="Remove from blacklist"
                        onClick={() => removeCompany(entry.name)}
                      >
                        <Trash2 />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}
      {dialog && entries && (
        <BlacklistDialog entries={entries} save={save} close={() => show(false)} />
      )}
    </main>
  )
}
