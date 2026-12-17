import { describe, expect, it } from 'vitest'
import { careers as adapters } from '../lib/providers/careers'
import { companies, companyList } from '../lib/companies'
import { careerLink } from '../lib/model'
describe('company boards', () => {
  it('resolves each board through its adapter and rejects duplicate and invalid slugs', () => {
    for (const company of companies) {
      expect(careerLink(company)).toContain(company.board)
      expect(adapters[company.provider].url(company.board, '1').protocol).toBe('https:')
    }
    expect(companyList.safeParse([companies[0], companies[0]]).success).toBe(false)
    expect(companyList.safeParse([{ ...companies[0], board: '../test' }]).success).toBe(false)
  })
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
      description: 'Build APIs.\nRequirements • 2 years of experience',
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
})
