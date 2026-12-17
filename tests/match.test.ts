import { expect, it } from 'vitest'
import { classify } from '../lib/match'
import { eligible } from '../lib/location'

const sample = {
  url: 'https://example.org/123',
  employer: 'Example',
  location: ['Remote - LATAM'],
  title: 'Junior Back-end Developer',
  description: 'Build APIs using TypeScript and NodeJS.',
}
it('keeps technology, ambiguous and unrelated jobs separate and preserves uncertainty', () => {
  const result = classify(sample)
  expect(result).toMatchObject({
    roles: ['Backend'],
    levels: ['Junior'],
    skills: expect.arrayContaining(['TypeScript', 'Node.js']),
  })
  expect(eligible(result.geo, 'AR')).toBe(true)
  expect(eligible(result.geo, 'DE')).toBe(false)
  expect(classify({ ...sample, title: 'Account Executive' }).roles).toEqual(['Unrelated'])
  expect(classify({ ...sample, title: 'Associate', location: ['Remote'] })).toMatchObject({
    roles: ['Unclassified'],
    levels: [],
    geo: { codes: [] },
  })
  const role = classify({
    ...sample,
    title: 'WordPress Developer',
    description: '2+ years of professional WordPress development experience.',
  })
  expect(role.levels).toEqual(['Junior'])
  expect(role.levelEvidence).toContain('Estimated')
})

it('distinguishes a technical title from a sales role mentioning AI', () => {
  expect(classify({ ...sample, title: 'Account Executive, Frontier AI' }).roles).toEqual([
    'Unrelated',
  ])
  const engineer = classify({ ...sample, title: 'JavaScript Engineer' })
  expect(engineer.roles).toEqual(['Software Engineering'])
  expect(classify({ ...sample, description: 'Node.js developer' }).skills).toEqual(['Node.js'])
})
