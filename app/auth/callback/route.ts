import { database } from '@/lib/db'
import { bindingCookie, chatgpt, type Outcome } from '@/lib/chatgpt'
import { denied } from '../../api/local'

// OpenAI redirects here from a cross-site page, so only the host is checked.
// The one-time state and the binding cookie protect the exchange.
export async function GET(request: Request) {
  if (!/^127\.0\.0\.1(:\d+)?$/.test(request.headers.get('host') ?? '')) return denied()
  const cookie = (request.headers.get('cookie') ?? '')
    .split(';')
    .map((part) => part.trim().split('='))
    .find(([name]) => name === bindingCookie)?.[1]
  let outcome: Outcome = 'failed'
  try {
    const account = chatgpt(database().$client.name)
    outcome = await account.finish(new URL(request.url).searchParams, cookie)
  } catch {}
  return new Response(null, {
    status: 303,
    headers: {
      Location: '/?chatgpt=' + outcome,
      'Set-Cookie': `${bindingCookie}=; Path=/auth/callback; HttpOnly; SameSite=Lax; Max-Age=0`,
      'Cache-Control': 'no-store',
      'Referrer-Policy': 'no-referrer',
    },
  })
}
