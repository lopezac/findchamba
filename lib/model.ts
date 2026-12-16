import { z } from 'zod'

// Add providers only at the end: a code's position plus one is its database id.
export const codes = [
  'himalayas',
  'getonboard',
  'jobicy',
  'remotive',
  'remoteok',
  'greenhouse',
  'lever',
  'ashby',
  'workable',
  'hiringroom',
] as const
export type Code = (typeof codes)[number]
export const providers: Record<Code, string> = {
  himalayas: 'Himalayas',
  getonboard: 'Get on Board',
  jobicy: 'Jobicy',
  remotive: 'Remotive',
  remoteok: 'Remote OK',
  greenhouse: 'Greenhouse',
  lever: 'Lever',
  ashby: 'Ashby',
  workable: 'Workable',
  hiringroom: 'HiringRoom',
}
export const providerId = (code: Code) => codes.indexOf(code) + 1
// Career page platforms list the openings of one employer per board.
export const careerCodes = ['greenhouse', 'lever', 'ashby', 'workable', 'hiringroom'] as const
export type CareerCode = (typeof careerCodes)[number]
export const isCareer = (code: Code): code is CareerCode =>
  (careerCodes as readonly Code[]).includes(code)
export const jobBoards = codes.filter((code) => !isCareer(code))
export const maxCareerPages = 100
export type CareerPage = { code: CareerCode; board: string }
export const careerKey = ({ code, board }: CareerPage) => code + ':' + board.toLowerCase()
const careerHosts: Record<CareerCode, RegExp> = {
  greenhouse: /^(?:job-)?boards\.greenhouse\.io$/,
  lever: /^jobs\.lever\.co$/,
  ashby: /^jobs\.ashbyhq\.com$/,
  workable: /^apply\.workable\.com$/,
  hiringroom: /^(?!(?:www|api)\.)[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.hiringroom\.com$/,
}
const careerBases: Record<Exclude<CareerCode, 'hiringroom'>, string> = {
  greenhouse: 'https://boards.greenhouse.io/',
  lever: 'https://jobs.lever.co/',
  ashby: 'https://jobs.ashbyhq.com/',
  workable: 'https://apply.workable.com/',
}
/** The careers page link of a board. */
export const careerLink = ({ code, board }: CareerPage) =>
  code === 'hiringroom' ? `https://${board}.hiringroom.com/jobs` : careerBases[code] + board
// Employers excluded by the developer. FindChamba never suggests, searches or records them.
export const blockedEmployers = ['BairesDev', 'Chelsea Labs']
const compact = (name: string) =>
  name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[^a-z\d]/g, '')
/** An employer or board name containing a blocked name, ignoring case, spaces and punctuation. */
export const isBlocked = (name: string) =>
  blockedEmployers.some((blocked) => compact(name).includes(compact(blocked)))
/** Reads a careers page or job link, such as https://jobs.lever.co/example. */
export function careerPage(link: string): CareerPage | null {
  let url: URL
  try {
    url = new URL(/^https?:\/\//i.test(link) ? link : 'https://' + link)
  } catch {
    return null
  }
  const code = careerCodes.find((c) => careerHosts[c].test(url.hostname))
  if (code === 'hiringroom') {
    if (url.username || url.password || url.port) return null
    if (!/^\/(?:portal(?:\/jobs)?|jobs(?:\/get_vacancy\/[a-f\d]{24})?)\/?$/i.test(url.pathname))
      return null
    return { code, board: url.hostname.split('.')[0] }
  }
  const path = url.pathname.split('/')[1]
  // Embedded Greenhouse boards name the board in a parameter.
  const board = path === 'embed' ? url.searchParams.get('for') : path
  return code && board && /^[a-z\d][\w.-]{0,99}$/i.test(board) ? { code, board } : null
}
const boardLinks = (text: string) => text.split(/[\s,]+/).filter(Boolean)
/** Career pages are separated by lines, spaces or commas. Repeated boards count once. */
export function careerPages(text: string) {
  const pages = new Map<string, CareerPage>()
  const invalid: string[] = []
  const blocked: string[] = []
  for (const link of boardLinks(text)) {
    const page = careerPage(link)
    if (!page) invalid.push(link)
    else if (isBlocked(page.board)) blocked.push(link)
    else if (!pages.has(careerKey(page))) pages.set(careerKey(page), page)
  }
  return { pages: [...pages.values()], invalid, blocked }
}
/** Selected sources with something to search. A career platform needs at least one page. */
export function activeSources(search: { sources: readonly Code[]; careerPages?: string }) {
  const { pages } = careerPages(search.careerPages ?? '')
  return search.sources.filter((code) => !isCareer(code) || pages.some((p) => p.code === code))
}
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
  Untracked: ['Applied'],
  // Attempts started before schema version 3 may still be Pending.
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
export function roleSpelling(value: string, separator: '' | ' ' | '-') {
  return value
    .toLowerCase()
    .replace(/\b(front|back)[\s\p{Pd}]*end\b/gu, `$1${separator}end`)
    .replace(/\bfull[\s\p{Pd}]*stack\b/gu, `full${separator}stack`)
}
export const profileSchema = z.object({
  country: required('Country'),
  skills: words,
  languages: words,
  years: z.number().min(0, 'Experience cannot be negative').max(100).nullable(),
})
const bound = z.int().min(0).max(100).nullable()
export const maxTargetRoles = 6
export const maxTechnologies = 10
export const maxRequired = 5
export const preferencesSchema = z.object({
  roles: words.refine(
    (v) => split(v).length <= maxTargetRoles,
    `Enter up to ${maxTargetRoles} target roles`,
  ),
  technologies: words.refine(
    (v) => split(v).length <= maxTechnologies,
    `Enter up to ${maxTechnologies} technologies`,
  ),
  // How many of the technologies a job must mention.
  minTechnologies: z.int().min(1).max(maxRequired),
  exclude: words,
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
export const rangeMessage = 'Maximum years must be at least the minimum.'
// A blank maximum falls back to the experience in the profile.
export function validRange(
  years: number | null,
  { minYears, maxYears }: Pick<Preferences, 'minYears' | 'maxYears'>,
) {
  const max = experienceLimit(years, maxYears)
  return max === null || (minYears ?? 0) <= max
}
const sourceMessage = 'Select at least one source'
export const criteriaSchema = z.object({
  days: z.int().min(1).max(3650).nullable(),
  sources: z
    .array(z.enum(codes))
    .min(1, sourceMessage)
    .max(codes.length)
    .refine((v) => new Set(v).size === v.length),
})
export type Criteria = z.infer<typeof criteriaSchema>
// Discover sends target roles and every filter together and keeps them for the next search.
export const searchSchema = z
  .object({ ...criteriaSchema.shape, ...preferencesSchema.shape })
  .refine(
    (search) =>
      !split(search.technologies).length ||
      search.minTechnologies <= split(search.technologies).length,
    {
      message: 'Enter at least as many technologies as a job must mention',
      path: ['technologies'],
    },
  )
  .refine((search) => validRange(null, search), { message: rangeMessage, path: ['maxYears'] })
export type Search = z.infer<typeof searchSchema>
export const emptyPreferences: Preferences = {
  roles: '',
  technologies: '',
  minTechnologies: 1,
  exclude: '',
  arrangements: [],
  levels: [],
  minYears: null,
  maxYears: null,
}
export const defaults: Criteria = {
  days: null,
  sources: [...codes],
}
export const emptyProfile: Profile = { country: '', skills: '', years: null, languages: '' }
// Read both generations of single-choice preferences without rewriting run history.
type SingleArrangement = { arrangement: 'Any' | (typeof arrangements)[number] }
type LegacyPreferences = SingleArrangement & {
  roles: string
  exclude: string
  level: 'Any' | (typeof levels)[number]
  eligible: boolean
  experience: boolean
}
// Run snapshots retain the career boards used at search time. Searches before technologies
// returned may lack them, and older ones may carry a filter that required any one technology.
type TechnologyOptional = Partial<Pick<Preferences, 'technologies' | 'minTechnologies'>>
export type StoredPreferences = Criteria & { careerPages?: string } & TechnologyOptional &
  (
    | Omit<Preferences, 'technologies' | 'minTechnologies'>
    | (Omit<Preferences, 'arrangements' | 'technologies' | 'minTechnologies'> & SingleArrangement)
    | LegacyPreferences
  )
function selectedArrangements(input: StoredPreferences): Preferences['arrangements'] {
  if ('arrangements' in input) return input.arrangements
  return input.arrangement === 'Any' ? [] : [input.arrangement]
}
// Target roles stay blank until the first search.
const storedPreferences = preferencesSchema.extend({
  roles: z.string(),
  technologies: z.string().default(''),
  minTechnologies: preferencesSchema.shape.minTechnologies.default(1),
})
export function readPreferences(input: StoredPreferences): Preferences {
  const arrangements = selectedArrangements(input)
  if ('levels' in input) return storedPreferences.parse({ ...input, arrangements })
  const { roles, exclude, level, technologies = '', minTechnologies = 1 } = input
  const selected: Preferences['levels'] =
    level === 'Any'
      ? []
      : level === 'Junior'
        ? ['Trainee', 'Entry-level', 'Junior']
        : level === 'Mid-level'
          ? ['Mid-level', 'Semi-senior']
          : [level]
  return {
    ...emptyPreferences,
    roles,
    technologies,
    minTechnologies,
    exclude,
    arrangements,
    levels: selected,
  }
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
    technologies: criteria.technologies ?? '',
    minTechnologies: criteria.minTechnologies ?? 1,
    arrangements: selectedArrangements(criteria),
    eligible: true,
    maxYears: experienceLimit(profile.years, criteria.maxYears),
  }
}
export const command = z.discriminatedUnion('type', [
  z.object({ type: z.literal('profile'), profile: profileSchema }),
  z.object({ type: z.literal('adhoc'), criteria: searchSchema }),
  z.object({ type: z.literal('retry'), id }),
  z.object({ type: z.literal('cancel'), batch: z.uuid() }),
  z.strictObject({
    type: z.literal('review'),
    id,
    view: z.boolean().optional(),
    dismissed: z.boolean().optional(),
  }),
  z.object({
    type: z.literal('event'),
    job: id,
    attempt: id.optional(),
    key: z.uuid(),
    date: z.iso.date(),
    status: z.enum(['Applied', 'Interview', 'Offer', 'Rejected', 'Withdrawn']),
  }),
  // Applied to a posting that did not match, from Not matched.
  z.object({ type: z.literal('track'), posting: id, key: z.uuid(), date: z.iso.date() }),
  z.object({ type: z.literal('undo'), id }),
  z.object({ type: z.literal('details'), id, followUp: z.iso.date().nullable() }),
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
/** Everything a source returned for a posting besides its link, title and employer. */
export type PostingDetails = Omit<Posting, 'url' | 'title' | 'employer'>
// Why a scanned posting is not in the results: the first filter it failed, in checking order.
export const misses = {
  closed: 'Closed',
  role: 'Title',
  excluded: 'Excluded words',
  technology: 'Technologies',
  location: 'Location',
  arrangement: 'Work arrangement',
  seniority: 'Seniority',
  age: 'Posting age',
  experience: 'Experience',
} as const
export type Miss = keyof typeof misses
export type Outcome = 'matched' | Miss
export const missCodes = Object.keys(misses) as Miss[]
export type Rejection = { miss: Miss; detail: string }
export class InputError extends Error {}
