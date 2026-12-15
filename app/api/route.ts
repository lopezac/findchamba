import { z } from 'zod'
import { database } from '@/lib/db'
import { command, InputError } from '@/lib/model'
import { workspace } from '@/lib/workspace'
import { act } from '@/lib/actions'
import { execute, stop, watchStart } from '@/lib/runner'

const denied = () => new Response(null, { status: 403 })
function local(request: Request) {
  const host = request.headers.get('host') ?? ''
  const origin = request.headers.get('origin')
  return (
    /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host) &&
    (!origin || origin === 'http://' + host) &&
    request.headers.get('sec-fetch-site') !== 'cross-site'
  )
}
export function GET(request: Request) {
  if (!local(request)) return denied()
  return Response.json(workspace(database()), { headers: { 'Cache-Control': 'no-store' } })
}
const input = z.union([command, z.object({ type: z.literal('execute'), batch: z.uuid() })])
export async function POST(request: Request) {
  if (!local(request) || !request.headers.get('content-type')?.startsWith('application/json'))
    return denied()
  const parsed = input.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return Response.json({ error: 'Check the entered values.' }, { status: 400 })
  const db = database(),
    c = parsed.data
  try {
    if (c.type === 'execute') await execute(db, c.batch, fetch, request.signal)
    else if (c.type === 'cancel') stop(db, c.batch)
    else {
      const reply = act(db, c)
      if (reply.batch) watchStart(db, reply.batch)
      return Response.json(reply)
    }
    return Response.json({})
  } catch (error) {
    const message = error instanceof Error ? error.message : ''
    const safe =
      error instanceof InputError ||
      /^(Date precedes|Invalid application transition|Undo only)/.test(message)
    return Response.json(
      { error: safe ? message : 'Change could not be saved. Refresh and try again.' },
      { status: 409 },
    )
  }
}
