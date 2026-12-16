import { describe, expect, it, vi } from 'vitest'
import { eligibility } from '../lib/match'
import { careerLink, careerPage, careerPages, codes, maxCareerPages } from '../lib/model'
import { companyLinks, companyPages } from '../lib/companies'
import { adapters, hour, plain } from '../lib/providers'
import { execute } from '../lib/runner'
import { workspace } from '../lib/workspace'
import { careerPages as links, samples, start, temporary } from './helpers'

const host = (input: RequestInfo | URL) => new URL(String(input)).hostname
// Serves each provider's sample on the first page. Overrides match a word in the URL.
const answer = (overrides: Record<string, () => Response> = {}) =>
  vi.fn<typeof fetch>(async (input) => {
    const url = new URL(String(input))
    const name = url.hostname
    const override = Object.keys(overrides).find((word) => url.href.includes(word))
    if (override) return overrides[override]()
    if (name === 'example.hiringroom.com') return new Response(String(samples.hiringroom))
    if (url.searchParams.get('page') === '2') return Response.json({ jobs: [] })
    const code = {
      'himalayas.app': 'himalayas',
      'www.getonbrd.com': 'getonboard',
      'jobicy.com': 'jobicy',
      'remotive.com': 'remotive',
      'remoteok.com': 'remoteok',
      'boards-api.greenhouse.io': 'greenhouse',
      'api.lever.co': 'lever',
      'api.ashbyhq.com': 'ashby',
      'apply.workable.com': 'workable',
    }[name] as keyof typeof samples
    return Response.json(samples[code])
  })

describe('career pages', () => {
  it('reads board links and rejects other pages', () => {
    expect(careerPage('https://boards.greenhouse.io/example')).toEqual({
      code: 'greenhouse',
      board: 'example',
    })
    expect(careerPage('job-boards.greenhouse.io/example/jobs/123')?.board).toBe('example')
    expect(careerPage('https://boards.greenhouse.io/embed/job_board?for=acme')?.board).toBe('acme')
    expect(careerPage('https://jobs.lever.co/TalentusGlobal/0a1b')).toEqual({
      code: 'lever',
      board: 'TalentusGlobal',
    })
    expect(careerPage('https://jobs.ashbyhq.com/puzzle-consulting')?.code).toBe('ashby')
    expect(careerPage('https://apply.workable.com/example/j/ABC123/')?.board).toBe('example')
    for (const link of [
      'https://example.org/careers',
      'https://jobs.lever.co/',
      'https://jobs.lever.co/..',
      'https://evil.jobs.lever.co.example.org/acme',
      'not a link',
    ])
      expect(careerPage(link)).toBeNull()
  })
  it('keeps every managed board valid, unique and unblocked', () => {
    const keys = companyPages.map((p) => p.code + ':' + p.board.toLowerCase())
    expect(new Set(keys).size).toBe(keys.length)
    expect(companyPages.length).toBeLessThanOrEqual(maxCareerPages)
    for (const page of companyPages) expect(careerPage(careerLink(page))).toEqual(page)
    const text = companyPages.map(careerLink).join('\n')
    expect(careerPages(text).pages).toEqual(companyPages)
    expect(companyLinks(codes)).toBe(text)
    expect(adapters.hiringroom.queries({ roles: 'x', careerPages: text }).length).toBeGreaterThan(0)
  })
})

describe('provider responses', () => {
  it('reads Greenhouse boards with escaped HTML and location prefixes', () => {
    const page = adapters.greenhouse.parse(
      {
        jobs: [
          {
            id: 42,
            title: 'Backend Engineer',
            absolute_url: 'https://example.org/careers?gh_jid=42',
            location: { name: 'Hybrid - Buenos Aires, Argentina' },
            first_published: '2026-12-01T10:00:00-03:00',
            content: '&lt;p&gt;3+ years of experience &amp;amp; Go&lt;/p&gt;',
          },
        ],
      },
      '1',
      'acme-labs',
    )
    expect(page).toEqual({
      jobs: [
        {
          key: '42',
          url: 'https://example.org/careers?gh_jid=42',
          title: 'Backend Engineer',
          employer: 'Acme Labs',
          location: ['Hybrid - Buenos Aires, Argentina'],
          arrangement: 'Hybrid',
          description: '3+ years of experience & Go',
          posted: Date.parse('2026-12-01T13:00:00Z'),
        },
      ],
    })
  })
  it('pages through Lever and keeps its workplace type and salary', () => {
    const posting = {
      id: 'p',
      text: 'Backend Engineer',
      hostedUrl: 'https://jobs.lever.co/acme/p',
      categories: { location: 'Remote', allLocations: ['Canada', 'South America'] },
      workplaceType: 'remote',
      createdAt: 1764600000000,
      descriptionPlain: 'Build APIs.',
      lists: [{ text: 'Requirements', content: '<li>2 years of experience</li>' }],
      salaryRange: { currency: 'USD', interval: 'per-year-salary', min: 50000, max: 70000 },
    }
    const url = adapters.lever.url('acme', '2')
    expect(url.searchParams.get('skip')).toBe('100')
    const full = adapters.lever.parse(Array(100).fill(posting), '2', 'acme')
    expect(full.next).toBe('3')
    expect(full.jobs[0]).toMatchObject({
      employer: 'Acme',
      location: ['Canada', 'South America'],
      arrangement: 'Remote',
      terms: 'Salary 50000 – 70000 USD per year',
      description: 'Build APIs. Requirements 2 years of experience',
      posted: 1764600000000,
    })
    expect(adapters.lever.parse([posting], '1', 'acme').next).toBeUndefined()
    // Some employers write the whole posting in the salary section.
    const salaryOnly = { ...posting, descriptionPlain: '', lists: [] }
    const [written] = adapters.lever.parse(
      [{ ...salaryOnly, salaryDescriptionPlain: 'Node.js and React' }],
      '1',
      'acme',
    ).jobs
    expect(written.description).toBe('Node.js and React')
  })
  it('skips unlisted Ashby jobs and tells hybrid from remote', () => {
    const job = {
      id: 'a',
      title: 'Backend Engineer',
      jobUrl: 'https://jobs.ashbyhq.com/acme/a',
      location: 'Remote, AMER',
      secondaryLocations: [{ location: 'LATAM' }],
      workplaceType: 'Hybrid',
      employmentType: 'FullTime',
      descriptionPlain: ' Go ',
      compensation: { compensationTierSummary: '$80K – $100K' },
    }
    const { jobs } = adapters.ashby.parse(
      { jobs: [job, { ...job, id: 'b', isListed: false }] },
      '1',
      'acme',
    )
    expect(jobs).toEqual([
      {
        key: 'a',
        url: job.jobUrl,
        title: 'Backend Engineer',
        employer: 'Acme',
        location: ['Remote, AMER', 'LATAM'],
        arrangement: 'Hybrid',
        terms: 'Full time · $80K – $100K',
        description: 'Go',
        posted: undefined,
      },
    ])
  })
  it('reads Workable locations, remote work and experience', () => {
    const { jobs } = adapters.workable.parse(
      {
        name: 'Acme Inc',
        jobs: [
          {
            shortcode: 'ABC',
            title: 'Backend Engineer',
            url: 'https://apply.workable.com/j/ABC',
            telecommuting: true,
            experience: 'Mid-Senior level',
            employment_type: 'Full-time',
            published_on: '2026-12-01',
            locations: [
              { city: 'Córdoba', country: 'Argentina' },
              { country: 'Chile', hidden: true },
            ],
            description: '<p>Python &amp; Go</p>',
          },
        ],
      },
      '1',
      'acme',
    )
    expect(jobs[0]).toMatchObject({
      key: 'ABC',
      employer: 'Acme Inc',
      location: ['Córdoba, Argentina'],
      arrangement: 'Remote',
      seniority: ['Mid-Senior level'],
      terms: 'Full-time',
      description: 'Python & Go',
      posted: Date.parse('2026-12-01'),
    })
  })
  it('reads the Remotive and Remote OK feeds', () => {
    const remotive = adapters.remotive.parse(
      {
        'job-count': 1,
        jobs: [
          {
            id: 1,
            url: 'https://remotive.com/remote-jobs/software-development/a-1',
            title: 'Backend Engineer',
            company_name: 'Acme',
            job_type: 'full_time',
            salary: '$60k',
            publication_date: '2026-12-14T20:34:41',
            candidate_required_location: 'USA, Canada, USA timezones',
            tags: ['go'],
          },
        ],
      },
      '1',
      '',
    )
    expect(remotive.jobs[0]).toMatchObject({
      terms: 'Full time · $60k',
      posted: Date.parse('2026-12-14T20:34:41Z'),
      location: ['USA, Canada, USA timezones'],
      tags: ['go'],
    })
    const remoteok = adapters.remoteok.parse(
      [
        { legal: 'Notice', last_updated: 1 },
        {
          id: '5',
          url: 'https://remoteOK.com/remote-jobs/5',
          position: 'Backend Engineer',
          company: 'Acme',
          location: '',
          epoch: 1765000000,
          salary_min: 0,
          salary_max: 90000,
        },
      ],
      '1',
      '',
    )
    expect(remoteok.jobs).toEqual([
      expect.objectContaining({
        url: 'https://remoteOK.com/remote-jobs/5',
        location: [],
        terms: 'Salary ? – 90000',
        posted: 1765000000000,
      }),
    ])
  })
  it('turns remote HTML into bounded plain text', () => {
    expect(plain('<b>Se&ntilde;or</b>&nbsp;&#8211; caf&eacute; &lt;3 &unknown;')).toBe(
      'Señor – café <3 &unknown;',
    )
    expect(plain('x'.repeat(30000))).toHaveLength(20000)
  })
})

describe('compound locations', () => {
  it.each([
    ['Remote - LATAM', true],
    ['Remote, AMER', true],
    ['Buenos Aires, Argentina', true],
    ['Canada, Europe, Central America, South America', true],
    ['Remote (Argentina only)', true],
    ['Anywhere in the World', true],
    ['São Paulo, Brazil', false],
    ['USA, Canada, USA timezones', false],
    ['Remote - Germany', false],
    ['Little Rock, AR', false],
    ['Buenos Aires, AR', true],
    ['Hybrid - San Francisco, New York City', false],
    ['Sudamérica', true],
    ['Estados Unidos', false],
    ['Remote', null],
  ])('reads %s', (label, expected) => {
    expect(eligibility('Argentina', [label])).toBe(expected)
  })
})

describe('searches across every source', () => {
  it('queries each career board once and reuses feeds for their own window', async () => {
    const { db } = temporary()
    const fetcher = answer()
    await execute(db, start(db, [...codes], 'Engineer', links), fetcher)
    const hosts = fetcher.mock.calls.map(([input]) => host(input))
    for (const name of ['boards-api.greenhouse.io', 'api.lever.co', 'remotive.com'])
      expect(hosts.filter((h) => h === name)).toHaveLength(1)
    const [run] = workspace(db).runs
    expect(run.outcome).toBe('completed')
    expect(run.sources.map((s) => s.code)).toEqual(codes)
    expect(run.sources.every((s) => s.matched === 1)).toBe(true)
    vi.useFakeTimers({ toFake: ['Date'] })
    try {
      vi.setSystemTime(Date.now() + 2 * hour)
      db.$client.exec('UPDATE provider SET next_request=0')
      const later = answer()
      await execute(db, start(db, ['jobicy', 'remotive']), later)
      expect(later.mock.calls.map(([input]) => host(input))).toEqual(['jobicy.com'])
    } finally {
      vi.useRealTimers()
    }
  })
  it('keeps other boards when one career page is missing and names it', async () => {
    const { db } = temporary()
    const pages = 'jobs.lever.co/missing\njobs.lever.co/example\njobs.ashbyhq.com/example'
    const fetcher = answer({ missing: () => new Response(null, { status: 404 }) })
    await execute(db, start(db, ['lever', 'ashby'], 'Backend', pages), fetcher)
    const [run] = workspace(db).runs
    expect(run.outcome).toBe('partial')
    expect(run.sources).toMatchObject([
      { code: 'lever', status: 'failed', error: 'Career page not found (missing)', matched: 1 },
      { code: 'ashby', status: 'completed', matched: 1 },
    ])
  })
})
