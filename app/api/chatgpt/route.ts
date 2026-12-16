import { database } from '@/lib/db'
import { bindingCookie, chatgpt } from '@/lib/chatgpt'
import { denied, local } from '../local'

function reply(data: unknown, status = 200, headers: Record<string, string> = {}) {
  return Response.json(data, { status, headers: { 'Cache-Control': 'no-store', ...headers } })
}

// POST starts Sign in with ChatGPT and returns the authorization URL. ?fresh registers anew.
// DELETE signs out after trying to revoke the renewable session.
async function handle(request: Request) {
  if (!local(request) || request.headers.get('x-findchamba') !== 'autofill') return denied()
  try {
    const path = database().$client.name
    const account = chatgpt(path)
    if (request.method === 'POST') {
      // OpenAI accepts only a 127.0.0.1 callback, where the binding cookie must also live.
      const [host, port] = (request.headers.get('host') ?? '').split(':')
      if (host !== '127.0.0.1') {
        const address = 'http://127.0.0.1' + (port ? ':' + port : '')
        return reply({ error: 'Open FindChamba at ' + address + ' to continue with ChatGPT.' }, 400)
      }
      const fresh = new URL(request.url).searchParams.has('fresh')
      const { url, binding } = account.start(port, fresh)
      return reply({ url }, 200, {
        'Set-Cookie': `${bindingCookie}=${binding}; Path=/auth/callback; HttpOnly; SameSite=Lax; Max-Age=600`,
      })
    }
    const revoked = await account.signOut()
    return reply({ ...account.status(), revoked })
  } catch {
    return reply(
      { error: 'Could not access your ChatGPT sign-in. Check the local database folder.' },
      500,
    )
  }
}

export { handle as POST, handle as DELETE }
