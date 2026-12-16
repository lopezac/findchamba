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
      if (!url.pathname.endsWith('/example')) return new Response(null, { status: 404 })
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
      return new Response(null, { status: 404 })
    default:
      throw new Error('Unexpected external request')
  }
}
