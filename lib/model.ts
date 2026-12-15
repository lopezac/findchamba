import { z } from 'zod'

export const providers = { himalayas: 'Himalayas', getonboard: 'Get on Board', jobicy: 'Jobicy' }
export const codes = ['himalayas', 'getonboard', 'jobicy'] as const
export type Code = (typeof codes)[number]
export const providerId = (code: Code) => codes.indexOf(code) + 1
export const levels = [
  'Junior',
  'Mid-level',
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
export const criteriaSchema = z.object({
  roles: required('Target role').refine(
    (v) => split(v).length > 0 && split(v).length <= 5,
    'Enter one to five target roles',
  ),
  technologies: words,
  exclude: words,
  eligible: z.boolean(),
  experience: z.boolean(),
  arrangement: z.enum(['Any', ...arrangements]),
  level: z.enum(['Any', ...levels]),
  days: z.int().min(1).max(3650).nullable(),
  sources: z
    .array(z.enum(codes))
    .min(1, 'Select at least one source')
    .max(3)
    .refine((v) => new Set(v).size === v.length),
})
export type Profile = z.infer<typeof profileSchema>
export type Criteria = z.infer<typeof criteriaSchema>
export const defaults: Criteria = {
  roles: '',
  technologies: '',
  exclude: '',
  eligible: true,
  experience: false,
  arrangement: 'Any',
  level: 'Any',
  days: null,
  sources: [...codes],
}
export const emptyProfile: Profile = { country: '', skills: '', years: null, languages: '' }
export type Snapshot = { name: string; profile: Profile; criteria: Criteria }
export type Saved = { id: number; name: string; criteria: Criteria }
const notes = z.string().max(20000)
export const command = z.discriminatedUnion('type', [
  z.object({ type: z.literal('profile'), profile: profileSchema }),
  z.object({
    type: z.literal('save'),
    id: id.optional(),
    name: required('Search name'),
    criteria: criteriaSchema,
    profile: profileSchema,
  }),
  z.object({ type: z.literal('adhoc'), criteria: criteriaSchema, profile: profileSchema }),
  z.object({ type: z.literal('run'), id: id.optional() }),
  z.object({ type: z.literal('repeat'), id, failedOnly: z.boolean() }),
  z.object({ type: z.literal('cancel'), batch: z.uuid() }),
  z.object({
    type: z.literal('manual'),
    title: required('Title'),
    employer: required('Employer'),
    url: z.union([link, z.literal('')]),
    notes,
  }),
  z.object({
    type: z.literal('review'),
    id,
    view: z.boolean().optional(),
    saved: z.boolean().optional(),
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
