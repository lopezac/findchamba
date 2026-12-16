import { describe, expect, it } from 'vitest'
import { assess, match, eligibility, requiredYears } from '../lib/match'
import { adapters } from '../lib/providers'
import { normalizeUrl } from '../lib/catalog'
import { defaults, emptyPreferences, emptyProfile, type Posting, type Snapshot } from '../lib/model'

const now = Date.UTC(2026, 11, 10)
const snapshot = {
  name: 'Test',
  profile: { ...emptyProfile, country: 'Argentina', years: 2, skills: 'Python' },
  criteria: {
    ...defaults,
    ...emptyPreferences,
    roles: 'backend',
    days: 7,
    arrangements: ['Remote'],
    levels: ['Junior'],
    exclude: 'casino',
  },
} satisfies Snapshot
const listing: Posting = {
  url: 'https://example.org/jobs/454',
  title: 'Junior Backend Engineer',
  employer: 'Example',
  location: ['LATAM'],
  description: 'Ten years in business. 2+ years of experience with Go.',
  arrangement: 'Remote',
  posted: now - 6 * 86400000,
}

describe('filters and explanations', () => {
  it('expands and deduplicates Get on Board queries, then adds technologies', () => {
    const { queries } = adapters.getonboard
    const expected = [
      'fullstack',
      'full stack',
      'full-stack',
      'frontend',
      'front end',
      'front-end',
      'backend',
      'back end',
      'back-end',
    ]
    expect(queries({ roles: 'Fullstack, Frontend, Backend' })).toEqual(expected)
    expect(
      queries({ roles: 'Full Stack, full-stack, FRONT‑END, Frontend, Back end, Backend' }),
    ).toEqual(expected)
    expect(queries({ roles: 'Senior Full-stack Developer, Go, GO, Front Desk' })).toEqual([
      'senior fullstack developer',
      'senior full stack developer',
      'senior full-stack developer',
      'go',
      'front desk',
    ])
    expect(queries({ roles: '', technologies: 'Node.js, React, node.js' })).toEqual([
      'node.js',
      'react',
    ])
  })
  it('asks Himalayas once per term for jobs open in the profile country', () => {
    const { queries, url } = adapters.himalayas
    const terms = { roles: 'Full-stack, Fullstack', technologies: 'React', country: 'Argentina' }
    expect(queries(terms)).toEqual(['q=full+stack&country=Argentina', 'q=react&country=Argentina'])
    expect(url(queries(terms)[1], '2').href).toBe(
      'https://himalayas.app/jobs/api/search?q=react&country=Argentina&sort=recent&page=2',
    )
  })
  it('matches any development title that mentions enough of the technologies', () => {
    const search = (technologies: string, minTechnologies = 1, roles = '') => ({
      ...snapshot,
      criteria: { ...snapshot.criteria, roles, technologies, minTechnologies },
    })
    const job = {
      ...listing,
      title: 'Junior Software Engineer',
      description: 'We build with Node and TypeScript. 2+ years of experience.',
    }
    expect(match(job, search('Node.js, React'), now)?.reasons).toContain('Technologies: Node.js')
    expect(match(job, search('Node.js, TypeScript, React', 2), now)).toBeTruthy()
    expect(assess(job, search('Node.js, React', 2), now)).toEqual({
      miss: 'technology',
      detail: 'Mentions Node.js, needs 2 of Node.js, React',
    })
    expect(assess(job, search('Python, Go'), now)).toMatchObject({ miss: 'technology' })
    // A target role still decides the title.
    expect(assess(job, search('Node.js', 1, 'Frontend'), now)).toMatchObject({ miss: 'role' })
    const verb = { ...job, description: 'You react quickly to incidents. 2+ years.' }
    expect(match(verb, search('React'), now)).toBeNull()
    expect(assess({ ...job, title: 'Account Executive' }, search('Node.js'), now)).toEqual({
      miss: 'role',
      detail: 'Not a software development title',
    })
    expect(match({ ...job, title: 'Desarrollador Junior' }, search('TypeScript'), now)).toBeTruthy()
    expect(
      assess({ ...job, title: 'Business Development Representative' }, search('Node.js'), now),
    ).toMatchObject({ miss: 'role' })
    // NodeJS and Node.js are one technology.
    const spelled = { ...job, description: 'Express JS on NodeJS. 2+ years.' }
    expect(match(spelled, search('Node.js, Express.js', 2), now)).toBeTruthy()
  })
  it('skips titles that name only technologies outside your stack', () => {
    const search = {
      ...snapshot,
      criteria: { ...snapshot.criteria, roles: '', technologies: 'Node.js, AWS' },
    }
    const job = { ...listing, description: 'AWS and Node services. 2+ years.' }
    expect(assess({ ...job, title: 'Java Developer' }, search, now)).toEqual({
      miss: 'technology',
      detail: 'Title names Java, outside your stack',
    })
    expect(match({ ...job, title: 'Golang + NodeJS Developer' }, search, now)).toBeTruthy()
    // Node.js makes JavaScript titles yours, and Java is not JavaScript.
    expect(match({ ...job, title: 'JavaScript Developer' }, search, now)).toBeTruthy()
    // Profile skills count as your stack too.
    expect(match({ ...job, title: 'Python Engineer' }, search, now)).toBeTruthy()
  })
  it('rules out jobs with any sign of another country and marks unplaced ones', () => {
    const where = (location: string[], description = '', arrangement = 'Remote' as const) =>
      assess({ ...listing, location, description, arrangement }, snapshot, now)
    expect(where(['Remote'])).toMatchObject({
      unknown: expect.arrayContaining(['Location eligibility']),
    })
    expect(where(['Remote'], 'Open to engineers across LATAM.')).toMatchObject({
      reasons: expect.arrayContaining(['Open to Argentina (mentions latam)']),
    })
    expect(where(['Remote'], 'You must be a U.S. citizen.')).toMatchObject({ miss: 'location' })
    expect(where(['Remote'], 'Open across LATAM. Must be authorized to work in the US.')).toEqual({
      miss: 'location',
      detail: 'Not open to Argentina (description limits it to another country)',
    })
    expect(where(['Poland', 'Warsaw'])).toMatchObject({ miss: 'location' })
    expect(where(['New York, NY (HQ)'], 'Offices in Buenos Aires')).toMatchObject({
      miss: 'location',
    })
    expect(where(['Estados Unidos'])).toMatchObject({ miss: 'location' })
    for (const label of [
      'Colombia based Remote',
      'Remote, London UK',
      'The Netherlands',
      'Hong Kong',
      'British Columbia',
      'Remote - California',
    ])
      expect(where([label])).toMatchObject({ miss: 'location' })
    expect(
      assess(
        { ...listing, title: 'LATAM Backend Engineer', location: ['Remote - International'] },
        snapshot,
        now,
      ),
    ).toMatchObject({ reasons: expect.arrayContaining(['Open to Argentina (mentions latam)']) })
  })
  it('keeps hybrid and on-site jobs only inside the profile country', () => {
    const search: Snapshot = {
      ...snapshot,
      criteria: { ...snapshot.criteria, arrangements: [] },
    }
    const hybrid = { ...listing, arrangement: 'Hybrid' as const }
    expect(match({ ...hybrid, location: ['Buenos Aires'] }, search, now)).toBeTruthy()
    expect(match({ ...hybrid, location: ['LATAM', 'CABA'] }, search, now)).toBeTruthy()
    expect(assess({ ...hybrid, location: ['LATAM'] }, search, now)).toEqual({
      miss: 'location',
      detail: 'Not open to Argentina (hybrid outside Argentina)',
    })
    expect(match({ ...hybrid, location: ['Córdoba, Spain'] }, search, now)).toBeNull()
    expect(match({ ...hybrid, location: ['New York, NY'] }, search, now)).toBeNull()
    expect(
      match(
        { ...listing, arrangement: 'On-site', location: ['Vadodara'], description: 'Buenos Aires' },
        search,
        now,
      ),
    ).toBeNull()
    expect(assess({ ...hybrid, location: ['Hybrid'] }, search, now)).toEqual({
      miss: 'location',
      detail: 'Not open to Argentina (hybrid with no place)',
    })
  })
  it.each([
    ['Frontend', 'Front End'],
    ['Front end', 'Front-End'],
    ['FRONT-END', 'Frontend'],
    ['Back end', 'Backend'],
    ['Backend', 'Back‑End'],
    ['Fullstack', 'Full Stack'],
    ['Full-stack', 'Fullstack'],
  ])('matches %s against %s in returned titles', (roles, spelling) => {
    const input = { ...snapshot, criteria: { ...snapshot.criteria, roles } }
    const job = { ...listing, title: `Junior ${spelling} Engineer` }
    expect(match(job, input, now)?.reasons).toContain(`Title matches “${roles}”`)
    expect(match({ ...job, title: 'Junior Front Desk Assistant' }, input, now)).toBeNull()
  })
  it('accepts any selected arrangement and keeps listings with missing evidence', () => {
    const search: Snapshot = {
      ...snapshot,
      criteria: { ...snapshot.criteria, arrangements: ['Remote', 'Hybrid'] },
    }
    expect(match(listing, search, now)).toBeTruthy()
    const local = { ...listing, location: ['Buenos Aires, Argentina'] }
    expect(match({ ...local, arrangement: 'Hybrid' }, search, now)).toBeTruthy()
    const onSite = { ...local, arrangement: 'On-site' as const }
    expect(match(onSite, search, now)).toBeNull()
    expect(match({ ...listing, arrangement: undefined }, search, now)?.unknown).toContain(
      'Work arrangement',
    )
    expect(
      match(onSite, { ...snapshot, criteria: { ...snapshot.criteria, arrangements: [] } }, now),
    ).toBeTruthy()
  })
  it('rounds up fractional experience and respects both inclusive overrides, including zero', () => {
    const check = (minimum: number, minYears: number | null, maxYears: number | null) =>
      match(
        {
          ...listing,
          description: minimum
            ? minimum + '+ years of experience with Go'
            : 'No experience required. Go',
        },
        {
          ...snapshot,
          profile: { ...snapshot.profile, years: 2.17 },
          criteria: { ...snapshot.criteria, minYears, maxYears },
        },
        now,
      )
    expect(check(3, null, null)).toBeTruthy()
    expect(check(4, null, null)).toBeNull()
    expect(check(4, 2, 4)).toBeTruthy()
    expect(check(2, 2, 4)).toBeTruthy()
    expect(check(1, 2, 4)).toBeNull()
    expect(check(0, 0, 0)).toBeTruthy()
    expect(check(1, 0, 0)).toBeNull()
    expect(check(0, 1, 3)).toBeNull()
  })
  it('matches any selected seniority title and also enforces the job minimum', () => {
    const search: Snapshot = {
      ...snapshot,
      criteria: {
        ...snapshot.criteria,
        levels: ['Trainee', 'Entry-level', 'Junior', 'Mid-level', 'Semi-senior'],
        minYears: 0,
        maxYears: 3,
      },
    }
    for (const title of [
      'Trainee',
      'Entry level',
      'Jr.',
      'Mid-Level',
      'Semi Senior',
      'Semi-Senior',
      'Ssr.',
    ]) {
      const job = {
        ...listing,
        title: title + ' Backend',
        description: '3-5 years of experience with Go',
      }
      expect(match(job, search, now)?.unknown).toEqual([])
      expect(
        match({ ...job, description: '4 years of experience with Go' }, search, now),
      ).toBeNull()
    }
    expect(match({ ...listing, seniority: ['Senior', 'Mid-level'] }, search, now)).toBeTruthy()
    expect(match({ ...listing, seniority: ['Senior'] }, search, now)).toBeNull()
    expect(
      match({ ...listing, title: 'Senior Backend', seniority: ['Unspecified'] }, search, now),
    ).toBeNull()
    expect(match({ ...listing, title: 'Backend' }, search, now)?.unknown).toEqual(['Seniority'])
    expect(match({ ...listing, title: 'Entry Level Backend' }, snapshot, now)).toBeNull()
  })
  it.each([
    { arrangement: 'On-site' as const },
    { posted: now - 8 * 86400000 },
    { location: ['US'] },
    { title: 'Designer' },
    { title: 'Senior Backend' },
    { description: '3 years of experience in Go' },
    { description: 'Go casino' },
    { employer: 'Casino Royale' },
    { employer: 'BairesDev' },
    { employer: 'Chelsea Labs Inc.' },
  ])('applies %o independently', (change) => {
    expect(match({ ...listing, ...change }, snapshot, now)).toBeNull()
  })
  it.each(['Argentina', 'AR', 'Worldwide', 'LATAM', 'Latin America', 'South America'])(
    'qualifies %s',
    (value) => expect(eligibility('Argentina', [value])).toBe(true),
  )
  it('avoids treating remote or missing information as worldwide', () => {
    expect(eligibility('Argentina', ['Remote'])).toBeNull()
    expect(eligibility('Argentina', ['US-only'])).toBe(false)
    expect(eligibility('Argentina', ['Remote', 'Poland', 'Warsaw'])).toBe(false)
    expect(eligibility('Argentina', ['Poland', 'Buenos Aires'])).toBe(true)
    expect(eligibility('Argentina', ['Worldwide'], [-6])).toBe(false)
    expect(eligibility('Argentina', [])).toBeNull()
  })
  it('looks for experience requirements, not company age', () => {
    expect(requiredYears('10 years in business. 2 years of experience required.')).toBe(2)
    expect(requiredYears('10 years in business')).toBeNull()
    expect(requiredYears('3-5 years of software development experience')).toBe(3)
    expect(
      requiredYears('We have 10 years of experience. 4 years of experience preferred'),
    ).toBeNull()
    expect(requiredYears('Al menos 2 años de experiencia')).toBe(2)
  })
  it('preserves vacancy parameters and routes', () => {
    expect(normalizeUrl('https://EXAMPLE.org/apply/?utm_source=a&id=5&team=2#role')).toBe(
      'https://example.org/apply?id=5&team=2#role',
    )
  })
})
