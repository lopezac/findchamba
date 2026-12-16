import { database } from '@/lib/db'
import { keySchema, maxCvSize } from '@/lib/autofill'
import { apiKey } from '@/lib/api-key'
import { KeyError } from '@/lib/cv'
import { InputError } from '@/lib/model'
import * as anthropic from '@/lib/providers/anthropic'
import * as openai from '@/lib/providers/openai'
import { denied, local } from '../local'

const adapters = { anthropic, openai }

function reply(data: unknown, status = 200) {
  return Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } })
}

async function handle(request: Request) {
  if (!local(request) || request.headers.get('x-findchamba') !== 'autofill') return denied()
  try {
    const key = apiKey(database().$client.name)
    const length = Number(request.headers.get('content-length'))
    if (request.method === 'PUT') {
      const invalid = { error: 'Enter a valid OpenAI or Claude API key.' }
      if (!length || length > 1024) return reply(invalid, 400)
      const parsed = keySchema.safeParse(await request.text())
      if (!parsed.success) return reply(invalid, 400)
      key.save(parsed.data)
    } else if (request.method === 'DELETE') {
      key.remove()
    } else if (request.method === 'POST') {
      const saved = key.read()
      if (!saved) throw new KeyError('Add an OpenAI or Claude API key to autofill your profile.')
      if (!length || length > maxCvSize)
        return reply({ error: 'Choose a nonempty CV up to 5 MB.' }, 413)
      const type = request.headers.get('content-type') ?? ''
      const draft = await adapters[saved.provider].extractProfile(
        saved.key,
        type,
        Buffer.from(await request.arrayBuffer()),
        request.signal,
      )
      return reply({ draft })
    }
    return reply({ provider: key.provider() })
  } catch (error) {
    if (error instanceof KeyError) return reply({ error: error.message }, 401)
    if (error instanceof InputError) return reply({ error: error.message }, 400)
    return reply({ error: 'Could not access the API key. Check the local database folder.' }, 500)
  }
}

export { handle as GET, handle as PUT, handle as DELETE, handle as POST }
