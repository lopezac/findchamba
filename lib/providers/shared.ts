import { z } from 'zod'
import { type Posting } from '../model'

export const hour = 3600000
export type Page = { jobs: Posting[]; next?: string; partial?: boolean }
export type Adapter = {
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
export const description = z.string().nullish()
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
  (text ?? '')
    .replace(/[^\S\n]+/g, ' ')
    .replace(/ *\n+ */g, '\n')
    .trim()
    .slice(0, maxText)
/** Plain text from remote HTML, which is never rendered. */
export function plain(html?: string | null) {
  let text = html ?? ''
  // Greenhouse escapes its HTML once more.
  if (!/<[a-z/!]/i.test(text) && /&lt;\/?[a-z]/i.test(text)) text = decode(text)
  return clean(
    decode(
      text
        .replace(/<(?:br\b[^>]*|\/(?:p|div|li|h[1-6]))>/gi, '\n')
        .replace(/<li\b[^>]*>/gi, '\n• ')
        .replace(/<[^>]*>/g, ' '),
    ),
  )
}
/** A work arrangement named in a location or contract label. */
export function arrangementIn(
  ...labels: (string | null | undefined)[]
): Posting['arrangement'] | undefined {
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
