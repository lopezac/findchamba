import type { BlacklistChange, blacklist } from '@/lib/blacklist'
import {
  snapshotPlatforms,
  type SnapshotCode,
  providers,
  type CareerCode,
  type ReviewAction,
} from '@/lib/model'
export function platform(board: string) {
  const [code, source] = board.split(':')
  if (source === '@stapply') {
    const name = snapshotPlatforms[code as SnapshotCode]
    return { name, credit: name + ' via Stapply', source: 'ats-scrapers' }
  }
  const { name } = providers[code as CareerCode]
  return { name, credit: name, source: name }
}
export async function get<T>(url: string, options?: RequestInit): Promise<T> {
  const response = await fetch(url, { cache: 'no-store', ...options })
  if (!response.ok)
    throw Error(
      response.status === 404
        ? 'Job unavailable.'
        : 'Could not reach the local catalog. Try again.',
    )
  return response.json()
}
export type Blacklist = ReturnType<typeof blacklist>
export function saveBlacklist(change: BlacklistChange) {
  return get<Blacklist>('/api/blacklist', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(change),
  })
}
export async function review(id: number, action: ReviewAction) {
  const response = await fetch('/api/jobs/' + id, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(action),
  })
  if (!response.ok) throw Error('Could not save this change.')
}
export const date = (time: number) =>
  new Date(time).toLocaleDateString('en', { month: 'short', day: 'numeric', year: 'numeric' })
export const dateTime = (time: number) =>
  new Date(time).toLocaleString('en', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
export function age(ms: number) {
  const minutes = Math.max(0, Math.floor((Date.now() - ms) / 60000))
  return minutes < 1
    ? 'Just now'
    : minutes < 60
      ? minutes + 'm ago'
      : minutes < 1440
        ? Math.floor(minutes / 60) + 'h ago'
        : Math.floor(minutes / 1440) + 'd ago'
}
