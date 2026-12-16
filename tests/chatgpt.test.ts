import { createHash, generateKeyPairSync, sign, type KeyObject } from 'node:crypto'
import { existsSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { afterEach, expect, test, vi } from 'vitest'
import { chatgpt, issuer, resource } from '../lib/chatgpt'
import { KeyError } from '../lib/cv'
import { InputError } from '../lib/model'
import { temporary } from './helpers'

const client = 'oaiapp_synthetic'
const subject = 'user-synthetic'
const email = 'user@example.org'
const plan = 'chatgpt.tokens.use.direct email offline_access openid profile resource.invoke'
const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
const other = generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey
const keys = { keys: [{ ...publicKey.export({ format: 'jwk' }), kid: 'synthetic', alg: 'RS256' }] }

const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url')
function idToken(claims: Record<string, unknown>, key: KeyObject = privateKey, kid = 'synthetic') {
  const unsigned = encode({ alg: 'RS256', kid }) + '.' + encode(claims)
  return unsigned + '.' + sign('RSA-SHA256', Buffer.from(unsigned), key).toString('base64url')
}

const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
afterEach(() => {
  vi.useRealTimers()
  // Diagnostics never include tokens, codes or account details.
  expect(JSON.stringify(warn.mock.calls)).not.toMatch(
    /access-|refresh-|code-|user@|ey[A-Za-z0-9_-]{10}/,
  )
  warn.mockClear()
})

// A synthetic OpenAI authorization server. The test sets the next ID token's claims.
function server() {
  const auth = {
    claims: {} as Record<string, unknown>,
    key: privateKey,
    scope: plan,
    token: 200,
    refresh: Response.json({
      access_token: 'access-2',
      refresh_token: 'refresh-2',
      expires_in: 3600,
    }) as Response | (() => Response),
    revoke: 200,
    issued: 0,
  }
  const request = vi.fn<typeof fetch>(async (input, init) => {
    const url = String(input)
    const form = new URLSearchParams(String(init?.body ?? ''))
    if (url === issuer + '/.well-known/jwks.json') return Response.json(keys)
    if (url === issuer + '/api/accounts/oauth/revoke')
      return new Response(null, { status: auth.revoke })
    if (url !== issuer + '/api/accounts/oauth/token') throw new Error('Unexpected request')
    if (form.get('grant_type') === 'refresh_token')
      return typeof auth.refresh === 'function' ? auth.refresh() : auth.refresh.clone()
    if (auth.token !== 200) return Response.json({ error: 'invalid_grant' }, { status: auth.token })
    auth.issued++
    return Response.json({
      access_token: 'access-' + auth.issued,
      refresh_token: 'refresh-' + auth.issued,
      id_token: idToken(auth.claims, auth.key),
      token_type: 'Bearer',
      expires_in: 3600,
      scope: auth.scope,
      earliest_refresh_at: 0,
    })
  })
  return { auth, request }
}

const form = (request: ReturnType<typeof server>['request'], call: number) =>
  Object.fromEntries(new URLSearchParams(String(request.mock.calls[call][1]?.body)))

// Start an attempt and return the callback query OpenAI would send.
function begin(account: ReturnType<typeof chatgpt>, auth: ReturnType<typeof server>['auth']) {
  const { url, binding } = account.start('3000')
  const params = new URL(url).searchParams
  auth.claims = {
    iss: issuer,
    aud: client,
    sub: subject,
    email,
    nonce: params.get('nonce'),
    exp: Math.floor(Date.now() / 1000) + 3600,
  }
  const callback = new URLSearchParams({
    code: 'code-synthetic',
    state: params.get('state')!,
    scope: plan,
    client_id: client,
    iss: issuer,
  })
  return { params, binding, callback }
}

async function signedIn() {
  const { file } = temporary()
  const { auth, request } = server()
  const account = chatgpt(file, request)
  const { binding, callback } = begin(account, auth)
  expect(await account.finish(callback, binding)).toBe('welcome')
  request.mockClear()
  return { file, auth, request, account }
}

test('the first sign-in registers FindChamba with PKCE and saves a private session', async () => {
  const { file } = temporary()
  writeFileSync(file + '.openai-key', 'sk-synthetic-legacy-key')
  const { auth, request } = server()
  const account = chatgpt(file, request)
  expect(account.status()).toEqual({ connected: false, email: undefined })
  const { params, binding, callback } = begin(account, auth)
  expect(statSync(file + '.chatgpt').mode & 0o777).toBe(0o600)
  const host = params.get('ext_agent_host_id')
  expect(host).toMatch(/^urn:uuid:[0-9a-f-]{36}$/)
  expect(Object.fromEntries(params)).toMatchObject({
    client_id: 'dynamic_agent_client',
    agent_name_hint: 'FindChamba',
    response_type: 'code',
    redirect_uri: 'http://127.0.0.1:3000/auth/callback',
    resource,
    code_challenge_method: 'S256',
  })
  expect(params.get('scope')!.split(' ').sort().join(' ')).toBe(plan)
  for (const name of ['id_token_hint', 'login_hint', 'prompt']) expect(params.has(name)).toBe(false)
  expect(request).not.toHaveBeenCalled()

  expect(await account.finish(callback, binding)).toBe('welcome')
  const exchange = form(request, 0)
  expect(exchange).toEqual({
    grant_type: 'authorization_code',
    client_id: client,
    code: 'code-synthetic',
    code_verifier: exchange.code_verifier,
    redirect_uri: 'http://127.0.0.1:3000/auth/callback',
    resource,
  })
  expect(createHash('sha256').update(exchange.code_verifier).digest('base64url')).toBe(
    params.get('code_challenge'),
  )
  expect(String(request.mock.calls[1][0])).toBe(issuer + '/.well-known/jwks.json')
  expect(account.status()).toEqual({ connected: true, email })
  expect(statSync(file + '.chatgpt').mode & 0o777).toBe(0o600)
  expect(existsSync(file + '.openai-key')).toBe(false)
  expect(await account.token()).toBe('access-1')
  // Each state works once.
  expect(await account.finish(callback, binding)).toBe('expired')
  expect(new URL(account.start('3000').url).searchParams.get('ext_agent_host_id')).toBe(host)
})

test('returning sign-ins reuse the client and reject another account or client', async () => {
  const { auth, request, account } = await signedIn()
  expect(await account.signOut()).toBe(true)
  let { params, binding, callback } = begin(account, auth)
  expect(params.get('client_id')).toBe(client)
  expect(params.get('login_hint')).toBe(email)
  for (const name of ['agent_name_hint', 'id_token_hint', 'prompt'])
    expect(params.has(name)).toBe(false)

  auth.claims.sub = 'someone-else'
  request.mockClear()
  expect(await account.finish(callback, binding)).toBe('mismatch')
  expect(form(request, 2)).toMatchObject({ token: 'refresh-2', client_id: client })
  expect(account.status().connected).toBe(false)

  ;({ binding, callback } = begin(account, auth))
  callback.set('client_id', 'oaiapp_other')
  request.mockClear()
  expect(await account.finish(callback, binding)).toBe('failed')
  expect(request).not.toHaveBeenCalled()

  ;({ binding, callback } = begin(account, auth))
  callback.delete('client_id')
  expect(await account.finish(callback, binding)).toBe('connected')
  expect(account.status()).toEqual({ connected: true, email })

  // A different account registers a new client and ends the previous session.
  ;({ params, binding, callback } = begin(account, auth))
  expect(params.get('id_token_hint')).toBeTruthy()
  const fresh = account.start('3000', true)
  const registration = new URL(fresh.url).searchParams
  expect(registration.get('client_id')).toBe('dynamic_agent_client')
  expect(registration.get('agent_name_hint')).toBe('FindChamba')
  expect(registration.get('ext_agent_host_id')).toBe(params.get('ext_agent_host_id'))
  // Only the latest attempt stays valid.
  expect(await account.finish(callback, binding)).toBe('expired')
  auth.claims = {
    ...auth.claims,
    aud: 'oaiapp_second',
    sub: 'second',
    email: 'second@example.org',
    nonce: registration.get('nonce'),
  }
  request.mockClear()
  const second = new URLSearchParams({
    code: 'code-synthetic',
    state: registration.get('state')!,
    client_id: 'oaiapp_second',
  })
  expect(await account.finish(second, fresh.binding)).toBe('connected')
  expect(form(request, 0).client_id).toBe('oaiapp_second')
  expect(form(request, 2)).toMatchObject({ token: 'refresh-3', client_id: client })
  expect(account.status()).toEqual({ connected: true, email: 'second@example.org' })
})

test('the callback rejects unbound, declined or invalid results', async () => {
  const { file } = temporary()
  const { auth, request } = server()
  const account = chatgpt(file, request)
  const attempt = async (change: (callback: URLSearchParams) => void, bound = true) => {
    const { binding, callback } = begin(account, auth)
    change(callback)
    return account.finish(callback, bound ? binding : 'other')
  }
  expect(await attempt(() => {}, false)).toBe('expired')
  expect(await attempt((callback) => callback.set('state', 'unknown'))).toBe('expired')
  expect(await account.finish(new URLSearchParams(), undefined)).toBe('expired')
  expect(await attempt((callback) => callback.set('iss', 'https://example.org'))).toBe('failed')
  expect(await attempt((callback) => callback.delete('client_id'))).toBe('failed')
  expect(await attempt((callback) => callback.set('client_id', 'dynamic_agent_client'))).toBe(
    'failed',
  )
  expect(await attempt((callback) => callback.set('error', 'server_error'))).toBe('failed')
  expect(await attempt((callback) => callback.set('error', 'access_denied'))).toBe('declined')
  expect(request).not.toHaveBeenCalled()

  vi.useFakeTimers({ toFake: ['Date'] })
  const late = begin(account, auth)
  vi.setSystemTime(Date.now() + 11 * 60 * 1000)
  expect(await account.finish(late.callback, late.binding)).toBe('expired')
  vi.useRealTimers()

  auth.token = 400
  expect(await attempt(() => {})).toBe('failed')
  auth.token = 200
  for (const change of [
    () => (auth.key = other),
    () => (auth.claims.nonce = 'other'),
    () => (auth.claims.aud = 'oaiapp_other'),
    () => (auth.claims.iss = 'https://example.org'),
    () => (auth.claims.exp = 1),
  ]) {
    const { binding, callback } = begin(account, auth)
    change()
    request.mockClear()
    expect(await account.finish(callback, binding)).toBe('failed')
    expect(form(request, 2)).toMatchObject({ token_type_hint: 'refresh_token', client_id: client })
    auth.key = privateKey
  }
  expect(account.status().connected).toBe(false)

  // Without plan permission, keep the registration and ask for consent next time.
  auth.scope = 'email offline_access openid profile resource.invoke'
  expect(await attempt(() => {})).toBe('declined')
  expect(account.status()).toEqual({ connected: false, email })
  const params = new URL(account.start('3000').url).searchParams
  expect(params.get('client_id')).toBe(client)
  expect(params.get('prompt')).toBe('consent')
  auth.scope = plan
  const { binding, callback } = begin(account, auth)
  expect(await account.finish(callback, binding)).toBe('welcome')
  expect(new URL(account.start('3000').url).searchParams.has('prompt')).toBe(false)
})

test('access tokens refresh once near expiry and unusable sessions are cleared', async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  const { file, auth, request, account } = await signedIn()
  expect(await account.token()).toBe('access-1')
  expect(request).not.toHaveBeenCalled()
  vi.setSystemTime(Date.now() + 56 * 60 * 1000)
  expect(await Promise.all([account.token(), account.token()])).toEqual(['access-2', 'access-2'])
  expect(request).toHaveBeenCalledTimes(1)
  expect(form(request, 0)).toEqual({
    grant_type: 'refresh_token',
    client_id: client,
    refresh_token: 'refresh-1',
    resource,
  })
  expect(JSON.parse(readFileSync(file + '.chatgpt', 'utf8')).session).toMatchObject({
    accessToken: 'access-2',
    refreshToken: 'refresh-2',
  })
  expect(await account.token()).toBe('access-2')
  expect(request).toHaveBeenCalledTimes(1)

  auth.refresh = () => {
    throw new Error('offline')
  }
  await expect(account.token(true)).rejects.toBeInstanceOf(InputError)
  auth.refresh = Response.json({ error: 'server_error' }, { status: 500 })
  await expect(account.token(true)).rejects.not.toBeInstanceOf(KeyError)
  expect(account.status().connected).toBe(true)

  auth.refresh = Response.json({ error: 'refresh_token_reused' }, { status: 400 })
  await expect(account.token(true)).rejects.toThrow('expired')
  expect(account.status()).toEqual({ connected: false, email })
  await expect(account.token()).rejects.toBeInstanceOf(KeyError)
})

test('sign-out revokes the refresh token and keeps the registration', async () => {
  const { file, auth, request, account } = await signedIn()
  expect(await account.signOut()).toBe(true)
  expect(form(request, 0)).toEqual({
    token: 'refresh-1',
    token_type_hint: 'refresh_token',
    client_id: client,
  })
  const saved = JSON.parse(readFileSync(file + '.chatgpt', 'utf8'))
  expect(saved).toMatchObject({ client, subject, email })
  expect(saved.session).toBeUndefined()
  expect(JSON.stringify(saved)).not.toMatch(/access-|refresh-|\.ey/)
  expect(await account.signOut()).toBe(true)
  expect(request).toHaveBeenCalledTimes(1)

  const { binding, callback } = begin(account, auth)
  expect(await account.finish(callback, binding)).toBe('connected')
  auth.revoke = 503
  expect(await account.signOut()).toBe(false)
  expect(account.status().connected).toBe(false)
})
