import { after } from 'next/server'
import { database } from '@/lib/db'
import { progress, start, execute } from '@/lib/runner'
import { local, denied } from '../local'
export function GET(request: Request) {
  if (!local(request)) return denied()
  return Response.json(progress(database()), { headers: { 'Cache-Control': 'no-store' } })
}
export function POST(request: Request) {
  if (!local(request) || request.headers.get('content-type') !== 'application/json') return denied()
  const db = database()
  const run = start(db)
  if (run) after(() => execute(db, run))
  return Response.json(progress(db), { status: 202 })
}
