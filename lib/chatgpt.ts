// Sign in with ChatGPT for plan usage in a locally hosted, open-source app.
// See lib/providers/README.md#chatgpt-plan-autofill for the access terms.
import { createHash, createPublicKey, randomBytes, randomUUID, verify } from 'node:crypto'
import type { JsonWebKey } from 'node:crypto'
import { existsSync, readFileSync, rmSync } from 'node:fs'
import { z } from 'zod'
import { credentialPath, writePrivate } from './credentials'
import { KeyError } from './cv'
import { InputError } from './model'

// From https://auth.openai.com/.well-known/openid-configuration, checked on 2026-12-16.
export const issuer = 'https://auth.openai.com'
const endpoints = {
  authorize: issuer + '/api/accounts/authorize',
  token: issuer + '/api/accounts/oauth/token',
  revoke: issuer + '/api/accounts/oauth/revoke',
  keys: issuer + '/.well-known/jwks.json',
}
export const resource = 'https://api.openai.com/v1'
// Ties the callback to the browser that started the sign-in.
export const bindingCookie = 'findchamba-chatgpt'
const planScope = 'chatgpt.tokens.use.direct'
const scope = 'openid profile email offline_access resource.invoke ' + planScope
const registration = 'dynamic_agent_client'
const attemptTime = 10 * 60 * 1000
const refreshMargin = 5 * 60 * 1000
// Refresh errors that make the saved token set unusable.
const terminal = new Set([
  'invalid_grant',
  'invalid_refresh_token',
  'token_expired',
  'refresh_token_expired',
  'refresh_token_invalidated',
  'refresh_token_reused',
  'invalid_client',
])

const session = z.object({
  accessToken: z.string(),
  refreshToken: z.string(),
  idToken: z.string(),
  expiresAt: z.number(),
  scopes: z.array(z.string()),
  savedAt: z.string(),
})
// One registration per installation: the host ID, the issued client and its account.
// Signing out keeps everything except the session tokens.
const store = z.object({
  host: z.string(),
  client: z.string().optional(),
  subject: z.string().optional(),
  email: z.string().optional(),
  consent: z.boolean().optional(),
  welcomed: z.boolean().optional(),
  session: session.optional(),
})
type Store = z.infer<typeof store>

const tokens = z.object({
  access_token: z.string().min(1),
  refresh_token: z.string().min(1),
  id_token: z.string().min(1),
  expires_in: z.number().positive(),
  scope: z.string(),
})
const refreshed = tokens.partial({ refresh_token: true, id_token: true, scope: true })
const claims = z.object({
  iss: z.string(),
  aud: z.union([z.string(), z.array(z.string())]),
  exp: z.number(),
  nonce: z.string(),
  sub: z.string().min(1),
  email: z.string().optional(),
})
const keySet = z.object({
  keys: z.array(z.looseObject({ kid: z.string().optional(), kty: z.string() })),
})

export type Outcome = 'welcome' | 'connected' | 'declined' | 'expired' | 'mismatch' | 'failed'
type Attempt = {
  file: string
  verifier: string
  nonce: string
  binding: string
  redirect: string
  client?: string
  subject?: string
  expires: number
}
// Shared by the start and callback routes, which Next.js may bundle separately.
const shared = globalThis as typeof globalThis & {
  findchambaChatgpt?: { attempts: Map<string, Attempt>; refreshing: Map<string, Promise<string>> }
}
const state = (shared.findchambaChatgpt ??= { attempts: new Map(), refreshing: new Map() })

const random = (size = 32) => randomBytes(size).toString('base64url')
// Explain a failed sign-in in the server log without tokens, codes or account details.
const diagnose = (reason: string, details: Record<string, unknown> = {}) =>
  console.warn('ChatGPT sign-in failed: ' + reason, details)
const decode = (part: string) => JSON.parse(Buffer.from(part, 'base64url').toString('utf8'))

export function chatgpt(databasePath: string, request: typeof fetch = fetch) {
  const file = credentialPath(databasePath, '.chatgpt')
  const read = (): Store | null =>
    existsSync(file) ? store.parse(JSON.parse(readFileSync(file, 'utf8'))) : null
  const write = (value: Store) => writePrivate(file, JSON.stringify(value))
  const post = (url: string, form: Record<string, string>) =>
    request(url, {
      method: 'POST',
      cache: 'no-store',
      redirect: 'error',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
      body: new URLSearchParams(form),
      signal: AbortSignal.timeout(15000),
    })
  async function revoke(token: string, client: string) {
    try {
      const response = await post(endpoints.revoke, {
        token,
        token_type_hint: 'refresh_token',
        client_id: client,
      })
      return response.status === 200
    } catch {
      return false
    }
  }
  async function identity(token: string, client: string, nonce: string) {
    const [header, payload, signature] = token.split('.')
    const { alg, kid } = decode(header)
    const values = claims.parse(decode(payload))
    const response = await request(endpoints.keys, {
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(15000),
    })
    if (!response.ok) throw new Error('Keys unavailable')
    const { keys } = keySet.parse(await response.json())
    const key = keys.find((candidate) => candidate.kid === kid && candidate.kty === 'RSA')
    if (alg !== 'RS256' || !key) throw new Error('Unknown key')
    const valid = verify(
      'RSA-SHA256',
      Buffer.from(header + '.' + payload),
      createPublicKey({ key: key as JsonWebKey, format: 'jwk' }),
      Buffer.from(signature, 'base64url'),
    )
    const audience = Array.isArray(values.aud) ? values.aud : [values.aud]
    if (
      !valid ||
      values.iss !== issuer ||
      !audience.includes(client) ||
      values.exp * 1000 < Date.now() - 60000 ||
      values.nonce !== nonce
    )
      throw new Error('Invalid ID token')
    return values
  }
  async function refresh(saved: Store & { client: string; session: z.infer<typeof session> }) {
    let response: Response
    try {
      response = await post(endpoints.token, {
        grant_type: 'refresh_token',
        client_id: saved.client,
        refresh_token: saved.session.refreshToken,
        resource,
      })
    } catch {
      throw new InputError('Could not reach ChatGPT. Try again later.')
    }
    const data = await response.json().catch(() => null)
    const current = read()
    // A sign-out or another sign-in replaced this token set in the meantime.
    if (current?.session?.refreshToken !== saved.session.refreshToken) {
      if (current?.session) return current.session.accessToken
      throw new KeyError('Continue with ChatGPT to use your plan.')
    }
    const parsed = refreshed.safeParse(data)
    if (response.ok && parsed.success) {
      const scopes = parsed.data.scope?.split(' ') ?? current.session.scopes
      if (!scopes.includes(planScope)) {
        write({ ...current, session: undefined, consent: true })
        throw new KeyError('ChatGPT plan use isn’t allowed. Continue with ChatGPT and allow it.')
      }
      write({
        ...current,
        session: {
          accessToken: parsed.data.access_token,
          refreshToken: parsed.data.refresh_token ?? current.session.refreshToken,
          idToken: parsed.data.id_token ?? current.session.idToken,
          expiresAt: Date.now() + parsed.data.expires_in * 1000,
          scopes,
          savedAt: new Date().toISOString(),
        },
      })
      return parsed.data.access_token
    }
    const code = typeof data?.error === 'string' ? data.error : ''
    if (terminal.has(code)) {
      write({
        ...current,
        session: undefined,
        ...(code === 'invalid_client' && { client: undefined, subject: undefined }),
      })
      throw new KeyError('Your ChatGPT sign-in expired. Continue with ChatGPT again.')
    }
    throw new InputError('ChatGPT is temporarily unavailable. Try again later.')
  }
  return {
    status() {
      const saved = read()
      return { connected: !!saved?.session, email: saved?.email }
    },
    // Build the authorization URL for a callback on this loopback port.
    // fresh registers a new client, for example to use a different account.
    start(port: string | undefined, fresh = false) {
      const saved = read() ?? { host: 'urn:uuid:' + randomUUID() }
      write(saved)
      const now = Date.now()
      for (const [key, attempt] of state.attempts)
        if (attempt.expires < now || attempt.file === file) state.attempts.delete(key)
      const returning = !fresh && saved.client ? saved : undefined
      const attempt: Attempt = {
        file,
        verifier: random(),
        nonce: random(),
        binding: random(),
        redirect: 'http://127.0.0.1' + (port ? ':' + port : '') + '/auth/callback',
        client: returning?.client,
        subject: returning?.subject,
        expires: now + attemptTime,
      }
      const key = random()
      state.attempts.set(key, attempt)
      const params = new URLSearchParams({
        client_id: returning?.client ?? registration,
        ...(!returning && { agent_name_hint: 'FindChamba' }),
        ext_agent_host_id: saved.host,
        ...(returning?.session && { id_token_hint: returning.session.idToken }),
        ...(returning?.email && { login_hint: returning.email }),
        ...(returning?.consent && { prompt: 'consent' }),
        response_type: 'code',
        redirect_uri: attempt.redirect,
        scope,
        resource,
        state: key,
        nonce: attempt.nonce,
        code_challenge_method: 'S256',
        code_challenge: createHash('sha256').update(attempt.verifier).digest('base64url'),
      })
      return { url: endpoints.authorize + '?' + params, binding: attempt.binding }
    },
    // Complete the attempt named by the callback's state. Never throws for provider data.
    async finish(query: URLSearchParams, binding: string | undefined): Promise<Outcome> {
      const key = query.get('state') ?? ''
      const attempt = state.attempts.get(key)
      state.attempts.delete(key)
      if (
        !attempt ||
        attempt.file !== file ||
        attempt.expires < Date.now() ||
        !binding ||
        attempt.binding !== binding
      )
        return 'expired'
      if (query.has('iss') && query.get('iss') !== issuer) {
        diagnose('unexpected issuer')
        return 'failed'
      }
      const saved = read()
      if (!saved) return 'failed'
      if (query.has('error')) {
        if (query.get('error') !== 'access_denied') {
          diagnose('authorization error', { error: query.get('error')?.slice(0, 80) })
          return 'failed'
        }
        if (attempt.client) write({ ...saved, consent: true })
        return 'declined'
      }
      const code = query.get('code')
      const returned = query.get('client_id')
      if (attempt.client && returned && returned !== attempt.client) {
        diagnose('different client in callback')
        return 'failed'
      }
      const client = attempt.client ?? returned
      if (!code || !client || client === registration) {
        diagnose('incomplete callback', { code: !!code, client: !!client })
        return 'failed'
      }
      try {
        const response = await post(endpoints.token, {
          grant_type: 'authorization_code',
          client_id: client,
          code,
          code_verifier: attempt.verifier,
          redirect_uri: attempt.redirect,
          resource,
        })
        if (!response.ok) {
          const data = await response.json().catch(() => null)
          const error = typeof data?.error === 'string' ? data.error.slice(0, 80) : undefined
          diagnose('code exchange', { status: response.status, error })
          return 'failed'
        }
        const granted = tokens.parse(await response.json())
        const user = await identity(granted.id_token, client, attempt.nonce).catch((error) => {
          diagnose('ID token', { reason: error instanceof Error ? error.message : undefined })
          return null
        })
        if (!user) {
          await revoke(granted.refresh_token, client)
          return 'failed'
        }
        if (attempt.subject && user.sub !== attempt.subject) {
          await revoke(granted.refresh_token, client)
          return 'mismatch'
        }
        const account = { client, subject: user.sub, email: user.email }
        const scopes = granted.scope.split(' ')
        if (!scopes.includes(planScope)) {
          await revoke(granted.refresh_token, client)
          write({ ...saved, ...account, session: undefined, consent: true })
          return 'declined'
        }
        // A new registration replaces the previous one. End its renewable session first.
        if (saved.session && saved.client !== client)
          await revoke(saved.session.refreshToken, saved.client!)
        write({
          host: saved.host,
          ...account,
          welcomed: true,
          session: {
            accessToken: granted.access_token,
            refreshToken: granted.refresh_token,
            idToken: granted.id_token,
            expiresAt: Date.now() + granted.expires_in * 1000,
            scopes,
            savedAt: new Date().toISOString(),
          },
        })
        // Earlier versions saved OpenAI or Claude API keys beside the database.
        for (const suffix of ['.openai-key', '.anthropic-key'])
          rmSync(databasePath + suffix, { force: true })
        return saved.welcomed ? 'connected' : 'welcome'
      } catch (error) {
        diagnose('unexpected response', { type: error instanceof Error ? error.name : undefined })
        return 'failed'
      }
    },
    // A current access token, refreshed near expiry. Refreshes are serialized per file.
    async token(force = false) {
      const saved = read()
      if (!saved?.client || !saved.session)
        throw new KeyError('Continue with ChatGPT to use your plan.')
      if (!force && saved.session.expiresAt - Date.now() > refreshMargin)
        return saved.session.accessToken
      let pending = state.refreshing.get(file)
      if (!pending) {
        pending = refresh({ ...saved, client: saved.client, session: saved.session }).finally(() =>
          state.refreshing.delete(file),
        )
        state.refreshing.set(file, pending)
      }
      return pending
    },
    // Revoke the renewable session, then clear its tokens. Returns whether OpenAI confirmed.
    async signOut() {
      await state.refreshing.get(file)?.catch(() => {})
      const saved = read()
      if (!saved?.session || !saved.client) return true
      const confirmed = await revoke(saved.session.refreshToken, saved.client)
      write({ ...saved, session: undefined })
      return confirmed
    },
  }
}
