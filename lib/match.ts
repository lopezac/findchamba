import {
  type Posting,
  type Snapshot,
  type Evidence,
  type Miss,
  type Preferences,
  type Rejection,
  isBlocked,
  roleSpelling,
  runFilters,
  split,
} from './model'

const normalized = (s: string) => s.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').trim()
const names = new Intl.DisplayNames('en', { type: 'region', fallback: 'none' })
const countries = new Map<string, string>()
const isoCodes = new Map<string, string>()
for (const a of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ') {
  for (const b of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ') {
    const label = names.of(a + b)
    if (label) {
      countries.set(normalized(label), a + b)
      isoCodes.set((a + b).toLowerCase(), a + b)
    }
  }
}
for (const [name, code] of Object.entries({
  usa: 'US',
  'u.s.': 'US',
  'u.s.a.': 'US',
  uk: 'GB',
  brasil: 'BR',
  mexico: 'MX',
  'united states of america': 'US',
}))
  countries.set(name, code)

const south = 'AR BO BR CL CO EC GF GY PE PY SR UY VE'
const central = 'BZ CR GT HN NI PA SV'
const latin = south + ' ' + central + ' CU DO HT MX PR'
const regions: Record<string, string> = {
  latam: latin,
  'latin america': latin,
  latinoamerica: latin,
  'south america': south,
  sudamerica: south,
  'central america': central,
  centroamerica: central,
  americas: latin + ' US CA',
  amer: latin + ' US CA',
  'north america': 'CA MX US',
}
const anywhere = ['worldwide', 'anywhere', 'global', 'world', 'anywhere in the world']
// Labels such as "Remote - LATAM", "Buenos Aires, Argentina" or "USA, Canada, USA timezones".
const separators = /[,;|/()[\]]|\s[-–—]\s|\bor\b/
const filler =
  /\b(?:remote|hybrid|on-?site|in-office|office|fully|anywhere in|based in|time ?zones?)\b/g
function placeName(part: string) {
  const key = part.trim().replace(/[- ]only$/, '')
  if (anywhere.includes(key)) return key
  return key
    .replace(filler, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[- ]only$/, '')
}
function inPlace(key: string, country: string, code: string | undefined, alone: boolean) {
  // Two-letter codes count only alone: "Little Rock, AR" is in the United States.
  if (anywhere.includes(key) || (key === normalized(country) && (alone || key.length > 2)))
    return true
  if (!code) return null
  if (Object.hasOwn(regions, key)) return regions[key].split(' ').includes(code)
  if (
    ['emea', 'europe', 'asia', 'apac', 'africa', 'eu', 'oceania'].includes(key) &&
    latin.split(' ').includes(code)
  )
    return false
  const found = countries.get(key) ?? (alone ? isoCodes.get(key) : undefined)
  return found ? found === code : null
}
const offsets: Record<string, number[]> = {
  AR: [-3],
  UY: [-3],
  BR: [-2, -3, -4, -5],
  CO: [-5],
  PE: [-5],
  MX: [-5, -6, -7, -8],
  CL: [-3, -4, -6],
  US: [-5, -6, -7, -8, -9, -10],
  CA: [-3.5, -4, -5, -6, -7, -8],
}
export function eligibility(country: string, locations: string[], zones?: number[]) {
  const own = normalized(country)
  const code = countries.get(own) ?? isoCodes.get(own)
  // A label qualifies through any place it lists and fails only through a known one.
  const matches = locations.map((label) => {
    const keys = normalized(label).split(separators).map(placeName).filter(Boolean)
    const found = keys.map((key) => inPlace(key, country, code, keys.length === 1))
    return found.includes(true) ? true : found.includes(false) ? false : null
  })
  if (matches.length && matches.every((v) => v === false)) return false
  if (zones?.length) {
    if (!code || !offsets[code]) return null
    if (!offsets[code].some((zone) => zones.includes(zone))) return false
  }
  return matches.includes(true) ? true : null
}

export function requiredYears(text: string) {
  const matches = text.matchAll(
    /\b(\d{1,2}(?:[.,]\d+)?)(?:\s*(?:[-–—]|to|a)\s*\d+)?\s*\+?\s*(?:years?|yrs?|años?)\s*(?:of |de |['’] )?(?:[\w+-]+ ){0,3}(?:experience|experiencia)\b/gi,
  )
  const values = []
  for (const match of matches) {
    const context =
      text
        .slice(Math.max(0, match.index - 40), match.index)
        .split(/[.!?;\n]/)
        .at(-1) ?? ''
    if (
      /\b(our|company|team|combined|preferred|optional|we have)\b/i.test(context) ||
      /^\s*(?:is )?(preferred|desirable|optional|a plus)/i.test(
        text.slice(match.index + match[0].length),
      )
    )
      continue
    values.push(Number(match[1].replace(',', '.')))
  }
  if (values.length) return Math.max(...values)
  return /\b(?:no (?:prior )?experience (?:required|needed)|sin experiencia)\b/i.test(text)
    ? 0
    : null
}
type Level = Preferences['levels'][number]
function level(s: string): Level | undefined {
  if (/\b(semi[ -]?(?:senior|sr)|ssr)\b/.test(s)) return 'Semi-senior'
  if (/\b(mid(?:dle|weight)?|intermediate)\b/.test(s)) return 'Mid-level'
  if (/\b(trainee|intern|internship)\b/.test(s)) return 'Trainee'
  if (/\bentry(?:[ -]?level)?\b/.test(s)) return 'Entry-level'
  if (/\b(junior|jr)\b/.test(s)) return 'Junior'
  if (/\b(lead|principal|staff)\b/.test(s)) return 'Lead'
  if (/\b(senior|sr)\b/.test(s)) return 'Senior'
  if (/\bmanager\b/.test(s)) return 'Manager'
  if (/\bdirector\b/.test(s)) return 'Director'
  if (/\bexecutive\b/.test(s)) return 'Executive'
}
function seniority(labels: string[]) {
  const found = new Set<Level>()
  for (const label of labels) {
    for (const part of normalized(label)
      .replaceAll('_', ' ')
      .split(/[,/|&]|\bor\b/)) {
      const value = level(part)
      if (value) found.add(value)
    }
  }
  return [...found]
}
function contains(text: string, word: string) {
  const escaped = word.replace(/[.*+?^$()|[\]\\]/g, '\\$&')
  return new RegExp('(?<![\\p{L}\\d])' + escaped + '(?![\\p{L}\\d])', 'iu').test(text)
}

const reject = (miss: Miss, detail: string): Rejection => ({ miss, detail })
/** The match evidence, or the first filter the posting fails. Blocked employers give null. */
export function assess(p: Posting, input: Snapshot, at: number): Evidence | Rejection | null {
  // Blocked employers are never recorded, matched or not.
  if (isBlocked(p.employer)) return null
  const { profile, criteria: c } = input
  const filters = runFilters(input)
  const title = roleSpelling(normalized(p.title), '')
  const roles = split(c.roles)
  const role = roles.find((r) => title.includes(roleSpelling(normalized(r), '')))
  if (!role) return reject('role', 'Title has none of ' + roles.join(', '))
  const text = [p.title, p.description, ...(p.tags ?? [])].join(' ')
  const excluded = split(c.exclude).find((word) => contains(text + ' ' + p.employer, word))
  if (excluded) return reject('excluded', 'Mentions ' + excluded)
  const reasons = ['Title matches “' + role + '”']
  const unknown: string[] = []
  const eligible = eligibility(profile.country, p.location, p.offsets)
  if (filters.eligible && eligible === false)
    return reject('location', 'Not open to ' + profile.country)
  if (eligible === null) unknown.push('Location eligibility')
  else reasons.push((eligible ? 'Eligible in ' : 'Restricted in ') + profile.country)
  if (!p.arrangement) unknown.push('Work arrangement')
  else if (filters.arrangements.length && !filters.arrangements.includes(p.arrangement))
    return reject('arrangement', p.arrangement)
  else reasons.push(p.arrangement)
  const provided = seniority(p.seniority ?? [])
  const levels = provided.length ? provided : seniority([p.title])
  if (!levels.length) unknown.push('Seniority')
  else if (filters.levels.length && !levels.some((v) => filters.levels.includes(v)))
    return reject('seniority', levels.join(' / '))
  else reasons.push(levels.join(' / '))
  if (!p.posted) unknown.push('Posting date')
  else {
    const days = Math.max(0, (at - p.posted) / 86400000)
    if (c.days !== null && days > c.days)
      return reject('age', Math.floor(days * 10) / 10 + ' days old at search')
    reasons.push(Math.floor(days) + ' days old at search')
  }
  const minimum = requiredYears(p.description)
  if (minimum === null) unknown.push('Required experience')
  else {
    if (
      minimum < (filters.minYears ?? 0) ||
      (filters.maxYears !== null && minimum > filters.maxYears)
    )
      return reject(
        'experience',
        minimum ? 'Requires ' + minimum + '+ years' : 'Requires no experience',
      )
    reasons.push('Experience: ' + minimum + '+ years')
  }
  // A retry keeps the technology filter of runs from before it was removed.
  const requested = split(c.technologies ?? '')
  const found = requested.filter((skill) => contains(text, skill))
  if (requested.length && !found.length) {
    if (p.tags?.length || p.description.trim())
      return reject('technology', 'None of ' + requested.join(', '))
    unknown.push('Technologies')
  }
  const existing = split(profile.skills)
  const mentioned = [...existing, ...split(profile.languages)].filter((skill) =>
    contains(text, skill),
  )
  if (mentioned.length) reasons.push('Matches your profile: ' + mentioned.join(', '))
  if (found.length) reasons.push('Technologies: ' + found.join(', '))
  const gaps = found.filter(
    (skill) => !existing.some((have) => normalized(have) === normalized(skill)),
  )
  return { reasons, unknown, gaps }
}
export const isMatch = (result: Evidence | Rejection | null): result is Evidence =>
  !!result && 'reasons' in result
/** The match evidence, or null when the posting fails a filter. */
export function match(p: Posting, input: Snapshot, at: number): Evidence | null {
  const result = assess(p, input, at)
  return isMatch(result) ? result : null
}
