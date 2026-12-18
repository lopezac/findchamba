import { database } from '@/lib/db'
import { blacklist, blacklistChange, changeBlacklist } from '@/lib/blacklist'
import { local, denied } from '../local'

function entries() {
  return Response.json(blacklist(database()), { headers: { 'Cache-Control': 'no-store' } })
}

export function GET(request: Request) {
  return local(request) ? entries() : denied()
}

export async function POST(request: Request) {
  if (!local(request) || !request.headers.get('content-type')?.startsWith('application/json'))
    return denied()
  const change = blacklistChange.safeParse(await request.json().catch(() => null))
  if (!change.success) return new Response(null, { status: 400 })
  if (!changeBlacklist(database(), change.data)) return new Response(null, { status: 409 })
  return entries()
}
