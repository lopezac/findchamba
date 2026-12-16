// Loaded only into the isolated Next.js process launched by Playwright.
import { appendFileSync } from 'node:fs'
import { createHash, generateKeyPairSync, sign } from 'node:crypto'
const vacancy = 'https://example.org/jobs/42'
const title = 'Backend Engineer'
const companyName = 'Example'
let failed = false
// Synthetic Sign in with ChatGPT: a signing key, its JWKS and one access token.
const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
const keys = { keys: [{ ...publicKey.export({ format: 'jwk' }), kid: 'synthetic', alg: 'RS256' }] }
const access = 'synthetic-chatgpt-access'
const encode = (value) => Buffer.from(JSON.stringify(value)).toString('base64url')
globalThis.fetch = async (input, init) => {
  const url = new URL(input.url ?? input)
  appendFileSync(process.env.FINDCHAMBA_DB + '.requests', url.hostname + '\n')
  switch (url.hostname) {
    case 'auth.openai.com': {
      if (url.pathname === '/.well-known/jwks.json') return Response.json(keys)
      if (url.pathname === '/api/accounts/oauth/revoke') return new Response(null, { status: 200 })
      const form = new URLSearchParams(String(init?.body))
      if (form.get('grant_type') === 'refresh_token')
        return Response.json({
          access_token: access,
          refresh_token: 'synthetic-refresh',
          expires_in: 3600,
        })
      // The browser test encodes the authorization request's nonce and PKCE challenge in the code.
      const { nonce, challenge } = JSON.parse(Buffer.from(form.get('code'), 'base64url'))
      const verifier = createHash('sha256').update(form.get('code_verifier')).digest('base64url')
      if (form.get('client_id') !== 'oaiapp_synthetic' || verifier !== challenge)
        return Response.json({ error: 'invalid_grant' }, { status: 400 })
      const claims = {
        iss: 'https://auth.openai.com',
        aud: 'oaiapp_synthetic',
        sub: 'synthetic-user',
        email: 'user@example.org',
        nonce,
        exp: Math.floor(Date.now() / 1000) + 3600,
      }
      const unsigned = encode({ alg: 'RS256', kid: 'synthetic' }) + '.' + encode(claims)
      const signature = sign('RSA-SHA256', Buffer.from(unsigned), privateKey)
      return Response.json({
        access_token: access,
        refresh_token: 'synthetic-refresh',
        id_token: unsigned + '.' + signature.toString('base64url'),
        token_type: 'Bearer',
        expires_in: 3600,
        scope: 'chatgpt.tokens.use.direct email offline_access openid profile resource.invoke',
      })
    }
    case 'api.openai.com': {
      const headers = new Headers(init?.headers ?? input.headers)
      if (headers.get('authorization') !== 'Bearer ' + access)
        return new Response(null, { status: 401 })
      if (url.pathname === '/v1/models')
        return Response.json({ models: [{ slug: 'gpt-synthetic-mini', visibility: 'list' }] })
      const [cv] = JSON.parse(init.body).input[0].content
      if (cv.text === 'Usage limit')
        return Response.json(
          { error: { code: 'subscription_sharing_usage_limit_exceeded' } },
          { status: 429 },
        )
      const draft = {
        country: 'Argentina',
        skills: 'Python, SQL',
        languages: 'Spanish, English',
        years: 4,
      }
      const events = [
        { type: 'response.output_text.delta', delta: JSON.stringify(draft) },
        { type: 'response.completed', response: { status: 'completed' } },
      ]
      return new Response(
        events.map((event) => 'data: ' + JSON.stringify(event) + '\n\n').join(''),
        {
          headers: { 'Content-Type': 'text/event-stream' },
        },
      )
    }
    case 'himalayas.app':
      if (url.searchParams.get('q') === 'software engineer') {
        const roles = [
          ['Software Engineer, API', 'River Labs'],
          ['Software Engineer, Data', 'Summit'],
          ['Software Engineer, Mobile', 'Cobalt'],
          ['Senior Software Engineer', 'Beacon'],
          ['Platform Software Engineer', 'Cedar Labs'],
          ['Frontend Software Engineer', 'Northwind'],
          ['Full-Stack Software Engineer (Python / React)', 'Example Software Group'],
        ]
        return Response.json({
          jobs:
            url.searchParams.get('page') === '1'
              ? roles.map(([title, companyName], i) => ({
                  title,
                  companyName,
                  guid: 'software-' + i,
                  applicationLink: 'https://example.org/software/' + i,
                  description: '3 years of experience with Python and React',
                  seniority: ['Mid-level'],
                  locationRestrictions:
                    i === roles.length - 1
                      ? [
                          'Argentina',
                          ...Array.from({ length: 47 }, (_, n) => 'Example region ' + (n + 1)),
                        ]
                      : ['Argentina'],
                  timezoneRestrictions: [-8, -7, -6, -5, -4, -3, -2],
                }))
              : [],
        })
      }
      return Response.json({
        jobs:
          url.searchParams.get('page') === '1'
            ? [
                {
                  title,
                  companyName,
                  guid: 'h1',
                  applicationLink: vacancy + '?utm_source=h',
                  description: 'Go',
                },
              ]
            : [],
      })
    case 'www.getonbrd.com':
      if (['fullstack', 'full stack', 'full-stack'].includes(url.searchParams.get('query'))) {
        const spelling = url.searchParams.get('query')
        const listing = (id, title) => ({
          id,
          attributes: { title, company: { data: { attributes: { name: companyName } } } },
          links: { public_url: 'https://example.org/jobs/' + id },
        })
        const shared = listing('web', 'Fullstack Developer')
        if (spelling === 'full stack')
          return Response.json({ data: [shared, listing('mobile', 'Full Stack Engineer')] })
        if (spelling === 'full-stack')
          return Response.json({ data: [listing('platform', 'Full-Stack Engineer')] })
        return Response.json({ data: [shared] })
      }
      if (url.searchParams.get('query') === 'backend engineer' && !failed) {
        failed = true
        return new Response(null, { status: 503 })
      }
      return Response.json({
        data: [
          {
            id: 'b1',
            attributes: {
              title,
              description: 'Go',
              company: { data: { attributes: { name: companyName } } },
            },
            links: { public_url: vacancy },
          },
        ],
      })
    case 'jobicy.com':
      return Response.json({
        jobs: [
          {
            id: 42,
            jobTitle: title,
            companyName,
            url: vacancy,
            jobDescription: '3 years of experience with Go',
            jobLevel: 'Semi Senior',
            jobGeo: 'Argentina',
          },
        ],
      })
    // The shared feeds stay empty so other journeys keep their counts.
    case 'remotive.com':
      return Response.json({ 'job-count': 0, jobs: [] })
    case 'remoteok.com':
      return Response.json([{ legal: 'Synthetic API notice' }])
    case 'api.lever.co':
      if (!url.pathname.endsWith('/example')) return Response.json([])
      return Response.json([
        {
          id: 'integration-1',
          text: 'Integration Engineer',
          hostedUrl: 'https://jobs.lever.co/example/integration-1',
          categories: { location: 'LATAM', commitment: 'Full-time' },
          workplaceType: 'remote',
          descriptionPlain: '2 years of experience with Go',
        },
      ])
    case 'boards-api.greenhouse.io':
      if (url.pathname.endsWith('/missing/jobs')) return new Response(null, { status: 404 })
      return Response.json({ jobs: [] })
    case 'api.ashbyhq.com':
    case 'apply.workable.com':
      return Response.json({ jobs: [] })
    default:
      throw new Error('Unexpected external request')
  }
}
