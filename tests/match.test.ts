import { describe, expect, it } from 'vitest'
import { match, eligibility, requiredYears } from '../lib/match'
import { adapters } from '../lib/providers'
import { normalizeUrl } from '../lib/catalog'
import {
  defaults,
  emptyPreferences,
  emptyProfile,
  type Posting,
  type Snapshot,
} from '../lib/model'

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
  it.each(['himalayas', 'getonboard'] as const)('expands and deduplicates %s queries', (code) => {
    const { queries } = adapters[code]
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
    expect(match({ ...listing, arrangement: 'Hybrid' }, search, now)).toBeTruthy()
    const onSite = { ...listing, arrangement: 'On-site' as const }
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
