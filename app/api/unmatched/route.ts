import { database } from '@/lib/db'
import { unmatched, unmatchedQuery } from '@/lib/unmatched'
import { denied, local } from '../local'

export function GET(request: Request) {
  if (!local(request)) return denied()
  const parsed = unmatchedQuery.safeParse(Object.fromEntries(new URL(request.url).searchParams))
  if (!parsed.success) return Response.json({ error: 'Check the entered values.' }, { status: 400 })
  return Response.json(unmatched(database(), parsed.data), {
    headers: { 'Cache-Control': 'no-store' },
  })
}
