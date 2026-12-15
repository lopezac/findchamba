import { describe, expect, it } from 'vitest'
import { match, eligibility, requiredYears } from '../lib/match'
import { normalizeUrl } from '../lib/catalog'
import {
  profileSchema,
  criteriaSchema,
  defaults,
  emptyProfile,
  type Posting,
  type Snapshot,
} from '../lib/model'

const now = Date.UTC(2026, 11, 10)
const snapshot: Snapshot = {
  name: 'Test',
  profile: { ...emptyProfile, country: 'Argentina', years: 2, skills: 'Python' },
  criteria: {
    ...defaults,
    roles: 'backend',
    experience: true,
    days: 7,
    arrangement: 'Remote',
    level: 'Junior',
    exclude: 'casino',
    technologies: 'Go',
  },
}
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
  it('validates separate profile and search inputs', () => {
    expect(profileSchema.safeParse(emptyProfile).success).toBe(false)
    expect(profileSchema.safeParse({ ...snapshot.profile, years: -1 }).success).toBe(false)
    for (const roles of ['  ', ', ,'])
      expect(criteriaSchema.safeParse({ ...defaults, roles }).success).toBe(false)
    expect(criteriaSchema.safeParse({ ...defaults, roles: 'Developer', sources: [] }).success).toBe(
      false,
    )
  })
  it('distinguishes skills and aspirations', () => {
    expect(match(listing, snapshot, now)).toMatchObject({ gaps: ['Go'], unknown: [] })
    expect(
      match({ ...listing, description: '', location: [], posted: undefined }, snapshot, now)
        ?.unknown,
    ).toEqual(['Location eligibility', 'Posting date', 'Required experience', 'Technologies'])
  })
  it.each([
    { arrangement: 'On-site' as const },
    { posted: now - 8 * 86400000 },
    { location: ['US'] },
    { title: 'Designer' },
    { title: 'Senior Backend' },
    { description: '3 years of experience in Go' },
    { description: 'Django' },
    { description: 'Go casino' },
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
