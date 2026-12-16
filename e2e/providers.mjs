// Loaded only into the isolated Next.js process launched by Playwright.
import { appendFileSync } from 'node:fs'
const vacancy = 'https://example.org/jobs/42'
const title = 'Backend Engineer'
const companyName = 'Example'
let failed = false
globalThis.fetch = async (input, init) => {
  const url = new URL(input.url ?? input)
  appendFileSync(process.env.FINDCHAMBA_DB + '.requests', url.hostname + '\n')
  switch (url.hostname) {
    case 'api.openai.com': {
      const headers = new Headers(init?.headers ?? input.headers)
      if (headers.get('authorization') !== 'Bearer sk-synthetic-openai-key')
        return new Response(null, { status: 401 })
      const draft = {
        country: 'Argentina',
        skills: 'Python, SQL',
        languages: 'Spanish, English',
        years: 4,
      }
      return Response.json({
        status: 'completed',
        output: [
          { type: 'message', content: [{ type: 'output_text', text: JSON.stringify(draft) }] },
        ],
      })
    }
    case 'api.anthropic.com': {
      const headers = new Headers(init?.headers ?? input.headers)
      if (headers.get('authorization') !== 'Bearer sk-ant-synthetic-claude-key')
        return Response.json(
          { type: 'error', error: { type: 'authentication_error' } },
          { status: 401 },
        )
      const draft = { country: 'Uruguay', skills: 'Go', languages: 'Spanish', years: 6 }
      return Response.json({
        id: 'msg_synthetic',
        type: 'message',
        role: 'assistant',
        model: 'claude-opus-5-5',
        content: [{ type: 'text', text: JSON.stringify(draft) }],
        stop_reason: 'end_turn',
        stop_sequence: null,
        usage: { input_tokens: 1, output_tokens: 1 },
      })
    }
    case 'himalayas.app':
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
    default:
      throw new Error('Unexpected external request')
  }
}
