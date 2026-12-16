import { z } from 'zod'

export const providers = { himalayas: 'Himalayas', getonboard: 'Get on Board', jobicy: 'Jobicy' }
export const codes = ['himalayas', 'getonboard', 'jobicy'] as const
export type Code = (typeof codes)[number]
export const providerId = (code: Code) => codes.indexOf(code) + 1
export const levels = [
  'Trainee',
  'Entry-level',
  'Junior',
  'Mid-level',
  'Semi-senior',
  'Senior',
  'Lead',
  'Manager',
  'Director',
  'Executive',
] as const
export const arrangements = ['Remote', 'Hybrid', 'On-site'] as const
export const transitions = {
  Untracked: ['Pending', 'Applied'],
  Pending: ['Applied'],
  Applied: ['Interview', 'Rejected', 'Offer', 'Withdrawn'],
  Interview: ['Offer', 'Rejected', 'Withdrawn'],
  Offer: [],
  Rejected: [],
  Withdrawn: [],
} as const
export type Status = Exclude<keyof typeof transitions, 'Untracked'>
const id = z.int().positive()
const words = z.string().trim().max(500)
const required = (name: string) =>
  z
    .string()
    .trim()
    .min(1, name + ' is required')
    .max(180)
export const link = z.url({ protocol: /^https?$/ })
export const split = (s: string) =>
  s
    .split(',')
    .map((v) => v.trim())
    .filter(Boolean)
export const profileSchema = z.object({
  country: required('Country'),
  skills: words,
  languages: words,
  years: z.number().min(0, 'Experience cannot be negative').max(100).nullable(),
})
const bound = z.int().min(0).max(100).nullable()
export const preferencesSchema = z.object({
  roles: required('Target role').refine(
    (v) => split(v).length > 0 && split(v).length <= 5,
    'Enter one to five target roles',
  ),
  arrangements: z
    .array(z.enum(arrangements))
    .max(arrangements.length)
    .refine((v) => new Set(v).size === v.length),
  levels: z
    .array(z.enum(levels))
    .max(levels.length)
    .refine((v) => new Set(v).size === v.length),
  minYears: bound,
  maxYears: bound,
})
export type Preferences = z.infer<typeof preferencesSchema>
export type Profile = z.infer<typeof profileSchema>
export function experienceLimit(years: number | null, maxYears: number | null) {
  return maxYears ?? (years === null ? null : Math.ceil(years))
}
export const settingsSchema = z
  .object({ profile: profileSchema, preferences: preferencesSchema })
  .refine(
    ({ profile, preferences }) => {
      const max = experienceLimit(profile.years, preferences.maxYears)
      return max === null || (preferences.minYears ?? 0) <= max
    },
    { message: 'Maximum years must be at least the minimum.', path: ['preferences', 'maxYears'] },
  )
export const criteriaSchema = z.object({
  technologies: words,
  exclude: words,
  days: z.int().min(1).max(3650).nullable(),
  sources: z
    .array(z.enum(codes))
    .min(1, 'Select at least one source')
    .max(3)
    .refine((v) => new Set(v).size === v.length),
})
export type Criteria = z.infer<typeof criteriaSchema>
export const emptyPreferences: Preferences = {
  roles: '',
  arrangements: [],
  levels: [],
  minYears: null,
  maxYears: null,
}
export const defaults: Criteria = {
  technologies: '',
  exclude: '',
  days: null,
  sources: [...codes],
}
export const emptyProfile: Profile = { country: '', skills: '', years: null, languages: '' }
// Read both generations of single-choice preferences without rewriting run history.
type SingleArrangement = { arrangement: 'Any' | (typeof arrangements)[number] }
type LegacyPreferences = SingleArrangement & {
  roles: string
  level: 'Any' | (typeof levels)[number]
  eligible: boolean
  experience: boolean
}
export type StoredPreferences = Criteria &
  (Preferences | (Omit<Preferences, 'arrangements'> & SingleArrangement) | LegacyPreferences)
function selectedArrangements(input: StoredPreferences): Preferences['arrangements'] {
  if ('arrangements' in input) return input.arrangements
  return input.arrangement === 'Any' ? [] : [input.arrangement]
}
export function readPreferences(input: StoredPreferences): Preferences {
  const arrangements = selectedArrangements(input)
  if ('levels' in input) return preferencesSchema.parse({ ...input, arrangements })
  const { roles, level } = input
  const selected: Preferences['levels'] =
    level === 'Any'
      ? []
      : level === 'Junior'
        ? ['Trainee', 'Entry-level', 'Junior']
        : level === 'Mid-level'
          ? ['Mid-level', 'Semi-senior']
          : [level]
  return { ...emptyPreferences, roles, arrangements, levels: selected }
}
export type Snapshot = { name: string; profile: Profile; criteria: StoredPreferences }
export function runFilters({ profile, criteria }: Snapshot) {
  if ('level' in criteria)
    return {
      ...readPreferences(criteria),
      eligible: criteria.eligible,
      maxYears: criteria.experience ? profile.years : null,
    }
  return {
    ...criteria,
    arrangements: selectedArrangements(criteria),
    eligible: true,
    maxYears: experienceLimit(profile.years, criteria.maxYears),
  }
}
export type Saved = { id: number; name: string; criteria: Criteria }
const notes = z.string().max(20000)
export const command = z.discriminatedUnion('type', [
  settingsSchema.safeExtend({ type: z.literal('profile') }),
  z.object({
    type: z.literal('save'),
    id: id.optional(),
    name: required('Search name'),
    criteria: criteriaSchema,
  }),
  z.object({ type: z.literal('adhoc'), criteria: criteriaSchema }),
  z.object({ type: z.literal('run'), id: id.optional() }),
  z.object({ type: z.literal('repeat'), id, failedOnly: z.boolean() }),
  z.object({ type: z.literal('cancel'), batch: z.uuid() }),
  z.strictObject({
    type: z.literal('review'),
    id,
    view: z.boolean().optional(),
    dismissed: z.boolean().optional(),
    notes: notes.optional(),
  }),
  z.object({
    type: z.literal('event'),
    job: id,
    attempt: id.optional(),
    key: z.uuid(),
    date: z.iso.date(),
    status: z.enum(['Pending', 'Applied', 'Interview', 'Offer', 'Rejected', 'Withdrawn']),
  }),
  z.object({ type: z.literal('undo'), id }),
  z.object({ type: z.literal('details'), id, notes, followUp: z.iso.date().nullable() }),
])
export type Command = z.infer<typeof command>
export type Facts = {
  title: string
  employer: string
  location: string[]
  offsets?: number[]
  arrangement?: (typeof arrangements)[number]
  seniority?: string[]
  posted?: number
  terms?: string
}
export type Posting = Facts & {
  key?: string
  url: string
  description: string
  expires?: number
  tags?: string[]
}
export type Evidence = { reasons: string[]; gaps: string[]; unknown: string[] }
export class InputError extends Error {}
