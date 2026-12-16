import { database } from '@/lib/db'
import { maxCvSize } from '@/lib/autofill'
import { chatgpt } from '@/lib/chatgpt'
import { KeyError, UsageError } from '@/lib/cv'
import { InputError } from '@/lib/model'
import { extractProfile } from '@/lib/providers/chatgpt'
import { denied, local } from '../local'

function reply(data: unknown, status = 200) {
  return Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } })
}

// GET reports the ChatGPT sign-in. POST sends a CV with the user's ChatGPT plan.
async function handle(request: Request) {
  if (!local(request) || request.headers.get('x-findchamba') !== 'autofill') return denied()
  let status = () => ({})
  try {
    const account = chatgpt(database().$client.name)
    status = account.status
    if (request.method === 'POST') {
      if (!account.status().connected)
        throw new KeyError('Continue with ChatGPT to autofill your profile.')
      const length = Number(request.headers.get('content-length'))
      if (!length || length > maxCvSize)
        return reply({ error: 'Choose a nonempty CV up to 5 MB.' }, 413)
      const draft = await extractProfile(
        account,
        request.headers.get('content-type') ?? '',
        Buffer.from(await request.arrayBuffer()),
        request.signal,
      )
      return reply({ draft })
    }
    return reply(account.status())
  } catch (error) {
    // A rejected sign-in may have been cleared. Report the current state with the error.
    if (error instanceof KeyError) {
      let current = {}
      try {
        current = status()
      } catch {}
      return reply({ error: error.message, ...current }, 401)
    }
    if (error instanceof UsageError) return reply({ error: error.message, usage: true }, 429)
    if (error instanceof InputError) return reply({ error: error.message }, 400)
    return reply(
      { error: 'Could not access your ChatGPT sign-in. Check the local database folder.' },
      500,
    )
  }
}

export { handle as GET, handle as POST }
