import { database } from '@/lib/db'
import { progress, sources } from '@/lib/runner'
import { local, denied } from '../local'
export function GET(request: Request) {
  if (!local(request)) return denied()
  const db = database()
  const { run } = progress(db)
  return Response.json(
    { sources: sources(db), refreshing: !!run && !run.finished },
    { headers: { 'Cache-Control': 'no-store' } },
  )
}
