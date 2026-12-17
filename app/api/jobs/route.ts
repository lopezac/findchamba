import { z } from 'zod'
import { database } from '@/lib/db'
import { browse } from '@/lib/browse'
import { readFilters } from '@/lib/filters'
import { local, denied } from '../local'

export function GET(request: Request) {
  if (!local(request)) return denied()
  const params = new URL(request.url).searchParams
  const filters = readFilters(params)
  const args = z
    .object({
      since: z.coerce.number().int().nonnegative().default(0),
      offset: z.coerce.number().int().nonnegative().default(0),
    })
    .safeParse(Object.fromEntries(params))
  if (!filters.success || !args.success) return new Response(null, { status: 400 })
  return Response.json(browse(database(), filters.data, args.data.since, args.data.offset), {
    headers: { 'Cache-Control': 'no-store' },
  })
}
