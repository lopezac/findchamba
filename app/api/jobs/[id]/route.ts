import { z } from 'zod'
import { database } from '@/lib/db'
import { detail, review } from '@/lib/catalog'
import { reviewAction } from '@/lib/model'
import { local, denied } from '../../local'

type Context = { params: Promise<{ id: string }> }
const jobId = z.coerce.number().int().positive()
export async function GET(request: Request, { params }: Context) {
  if (!local(request)) return denied()
  const id = jobId.safeParse((await params).id)
  const job = id.success && detail(database(), id.data)
  return job
    ? Response.json(job, { headers: { 'Cache-Control': 'no-store' } })
    : new Response(null, { status: 404 })
}
export async function POST(request: Request, { params }: Context) {
  if (!local(request) || !request.headers.get('content-type')?.startsWith('application/json'))
    return denied()
  const id = jobId.safeParse((await params).id)
  const action = reviewAction.safeParse(await request.json().catch(() => null))
  if (!id.success || !action.success) return new Response(null, { status: 400 })
  return new Response(null, { status: review(database(), id.data, action.data) ? 204 : 404 })
}
