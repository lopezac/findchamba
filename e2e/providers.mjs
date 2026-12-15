// Loaded only into the isolated Next.js process launched by Playwright.
import { appendFileSync } from 'node:fs'
const vacancy = 'https://example.org/jobs/42'
const title = 'Backend Engineer'
const companyName = 'Example'
let failed = false
globalThis.fetch = async (input) => {
  const url = new URL(input.url ?? input)
  appendFileSync(process.env.FINDCHAMBA_DB + '.requests', url.hostname + '\n')
  switch (url.hostname) {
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
            jobDescription: 'Go',
            jobGeo: 'Argentina',
          },
        ],
      })
    default:
      throw new Error('Unexpected external request')
  }
}
