import { z } from 'zod'
import { maxTechnologies, roleSpelling, split, type arrangements, type Posting } from '../model'

export const hour = 3600000
export const day = 24 * hour
export type Page = { jobs: Posting[]; next?: string }
/** What a search asks for. Runs saved before career pages or technologies have none. */
export type Terms = {
  roles: string
  technologies?: string
  careerPages?: string
  /** The profile country, for boards that filter by where applicants may live. */
  country?: string
}
export type Adapter = {
  /** Requests for one search: role keywords, career boards or one shared feed (''). */
  queries: (terms: Terms) => string[]
  url: (query: string, cursor: string) => URL
  /** HTML adapters receive bounded text instead of decoded JSON. */
  html?: boolean
  /** Recognize a portal redirect as another fixed cursor. Never fetch the Location directly. */
  redirectCursor?: (url: URL, location: string) => string | undefined
  parse: (raw: unknown, cursor: string, query: string) => Page
  /** Shortest time between two requests to the provider. */
  interval: number
  /** Longest reuse of a fetched page by later searches. */
  reuse: number
  /** Most pages per query. */
  pages: number
}

export const value = z.string().trim().min(1)
export const id = z.union([value, z.number()]).nullish()
export const list = z.array(z.string()).nullish()
export const description = z.string().nullish()
export const epoch = z
  .number()
  .nullish()
  .transform((n) => (n ? n * 1000 : undefined))
// Times without an offset are UTC.
export const date = z
  .string()
  .nullish()
  .transform((s) =>
    s
      ? Date.parse(s.replace(/^(\d{4}-\d\d-\d\d)[ T](\d\d:\d\d:\d\d(?:\.\d+)?)$/, '$1T$2Z')) ||
        undefined
      : undefined,
  )

const maxText = 20000
const named: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  ndash: '–',
  mdash: '—',
  hellip: '…',
  lsquo: '‘',
  rsquo: '’',
  ldquo: '“',
  rdquo: '”',
  laquo: '«',
  raquo: '»',
  bull: '•',
  middot: '·',
  iexcl: '¡',
  iquest: '¿',
  ordf: 'ª',
  ordm: 'º',
  deg: '°',
  euro: '€',
  szlig: 'ß',
}
const marks: Record<string, string> = {
  acute: '\u0301',
  grave: '\u0300',
  circ: '\u0302',
  tilde: '\u0303',
  uml: '\u0308',
  cedil: '\u0327',
}
function decode(text: string) {
  return text.replace(
    /&(?:#(\d{1,7})|#x([\da-f]{1,6})|([a-z]{2,8}));/gi,
    (entity, decimal?: string, hex?: string, name?: string) => {
      if (name) {
        if (Object.hasOwn(named, name)) return named[name]
        const accent = /^([a-z])(acute|grave|circ|tilde|uml|cedil)$/i.exec(name)
        return accent ? (accent[1] + marks[accent[2]]).normalize() : entity
      }
      const point = decimal ? Number(decimal) : parseInt(hex!, 16)
      return point > 0 && point < 0x110000 ? String.fromCodePoint(point) : entity
    },
  )
}
/** Collapses whitespace and bounds the size of a text for matching and display. */
export const clean = (text?: string | null) =>
  (text ?? '').replace(/\s+/g, ' ').trim().slice(0, maxText)
/** Plain text from remote HTML, which is never rendered. */
export function plain(html?: string | null) {
  let text = html ?? ''
  // Greenhouse escapes its HTML once more.
  if (!/<[a-z/!]/i.test(text) && /&lt;\/?[a-z]/i.test(text)) text = decode(text)
  return clean(decode(text.replace(/<[^>]*>/g, ' ')))
}
/**
 * Up to three spellings of each role, then each technology. Overlapping terms share queries.
 * Boards that ignore spacing and hyphens get one spelling.
 */
export function keywords(
  { roles, technologies }: Terms,
  spellings: readonly ('' | ' ' | '-')[] = ['', ' ', '-'],
) {
  const queries = new Set<string>()
  for (const role of split(roles)) {
    // Apply one separator throughout a phrase to bound expansion to three queries.
    for (const separator of spellings) queries.add(roleSpelling(role, separator))
  }
  // Profile skills can stand in for technologies, so bound them like typed ones.
  for (const technology of split(technologies ?? '').slice(0, maxTechnologies))
    queries.add(technology.toLowerCase())
  return [...queries]
}
/** A work arrangement named in a location or contract label. */
export function arrangementIn(
  ...labels: (string | null | undefined)[]
): (typeof arrangements)[number] | undefined {
  const text = labels.join(' ')
  if (/\bhybrid\b/i.test(text)) return 'Hybrid'
  if (/\bremote\b/i.test(text)) return 'Remote'
  if (/\b(?:on-?site|in[- ]office)\b/i.test(text)) return 'On-site'
}
/** Readable words from codes such as full_time or FullTime. */
export const words = (code?: string | null) =>
  (code ?? '')
    .replace(/[_-]+/g, ' ')
    .replace(/(?<=[a-z])(?=[A-Z])/g, ' ')
    .toLowerCase()
    .replace(/^\w/, (c) => c.toUpperCase())
    .trim()
/** An employer name from a board name such as acme-labs. */
export const employer = (board: string) =>
  board
    .split(/[-_.]+/)
    .filter(Boolean)
    .map((part) => part[0].toUpperCase() + part.slice(1))
    .join(' ')
export const unique = (values: (string | null | undefined)[]) => [
  ...new Set(values.map((v) => v?.trim()).filter((v): v is string => !!v)),
]
