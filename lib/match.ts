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
const countries = new Map<string, string>()
const isoCodes = new Map<string, string>()
// English names first, then Spanish and Portuguese ones such as "Estados Unidos".
for (const language of ['en', 'es', 'pt']) {
  const names = new Intl.DisplayNames(language, { type: 'region', fallback: 'none' })
  for (const a of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ') {
    for (const b of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ') {
      const label = names.of(a + b)
      if (!label) continue
      if (!countries.has(normalized(label))) countries.set(normalized(label), a + b)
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
  uae: 'AE',
  'czech republic': 'CZ',
  turkey: 'TR',
  'hong kong': 'HK',
}))
  countries.set(name, code)

const south = 'AR BO BR CL CO EC GF GY PE PY SR UY VE'
const central = 'BZ CR GT HN NI PA SV'
const latin = south + ' ' + central + ' CU DO HT MX PR'
const regions: Record<string, string> = {
  latam: latin,
  'latin america': latin,
  latinoamerica: latin,
  'america latina': latin,
  'south america': south,
  sudamerica: south,
  'central america': central,
  centroamerica: central,
  americas: latin + ' US CA',
  amer: latin + ' US CA',
  'north america': 'CA MX US',
}
// Regions a job description may name to say who can apply. "Americas" alone is too vague there.
const described = [
  'latam',
  'latin america',
  'latinoamerica',
  'america latina',
  'south america',
  'sudamerica',
]
const anywhere = [
  'worldwide',
  'anywhere',
  'global',
  'world',
  'anywhere in the world',
  'mundial',
  'todo el mundo',
]
// Cities, provinces and states that name a country on their own, so "Buenos Aires" counts as
// Argentina and "Warsaw" or "British Columbia" as abroad. A country named in the same label
// takes precedence. Names shared with other places, such as Santa Fe or Georgia, are left out.
const cities: Record<string, string> = Object.fromEntries(
  Object.entries({
    AR: 'buenos aires,caba,capital federal,ciudad autonoma de buenos aires,gran buenos aires,provincia de buenos aires,amba,cordoba,rosario,mendoza,la plata,mar del plata,tucuman,san miguel de tucuman,neuquen,bahia blanca,tandil,salta,entre rios,misiones,corrientes,chubut,rio negro,jujuy,chaco,santiago del estero,catamarca,la pampa,tierra del fuego',
    UY: 'montevideo',
    CL: 'santiago,santiago de chile,valparaiso,vina del mar,concepcion',
    CO: 'bogota,medellin,cali,barranquilla,bucaramanga',
    PE: 'lima,arequipa',
    EC: 'quito,guayaquil',
    PY: 'asuncion',
    BO: 'la paz,santa cruz de la sierra,cochabamba',
    VE: 'caracas',
    BR: 'sao paulo,rio de janeiro,belo horizonte,curitiba,porto alegre,florianopolis,recife,campinas,brasilia,santa catarina,minas gerais,parana,rio grande do sul,pernambuco',
    MX: 'mexico city,ciudad de mexico,cdmx,guadalajara,monterrey,queretaro,merida,jalisco,nuevo leon',
    US: 'new york,new york city,nyc,san francisco,sf,bay area,san francisco bay area,seattle,austin,boston,chicago,los angeles,denver,miami,atlanta,dallas,houston,palo alto,mountain view,menlo park,san mateo,san diego,portland,philadelphia,washington dc,salt lake city,alabama,alaska,arizona,arkansas,california,colorado,connecticut,delaware,florida,hawaii,idaho,illinois,indiana,iowa,kansas,kentucky,louisiana,maine,maryland,massachusetts,michigan,minnesota,mississippi,missouri,montana,nebraska,nevada,new hampshire,new jersey,new mexico,north carolina,north dakota,ohio,oklahoma,oregon,pennsylvania,rhode island,south carolina,south dakota,tennessee,texas,utah,vermont,virginia,washington,west virginia,wisconsin,wyoming',
    CA: 'toronto,vancouver,montreal,ottawa,calgary,waterloo,ontario,quebec,british columbia,alberta,manitoba,saskatchewan,nova scotia,new brunswick,newfoundland,prince edward island',
    GB: 'london,manchester,edinburgh,cambridge,oxford,england,scotland,wales,northern ireland',
    IE: 'dublin',
    DE: 'berlin,munich,hamburg,frankfurt',
    FR: 'paris',
    NL: 'amsterdam,rotterdam',
    ES: 'madrid,barcelona,valencia,malaga',
    PT: 'lisbon,lisboa,porto',
    PL: 'warsaw,krakow,wroclaw',
    IN: 'bangalore,bengaluru,hyderabad,pune,mumbai,new delhi,gurgaon,gurugram,chennai,noida,karnataka,maharashtra,telangana,tamil nadu,gujarat',
    IL: 'tel aviv',
    JP: 'tokyo',
    AU: 'sydney,melbourne,new south wales,queensland',
    AE: 'dubai,abu dhabi',
  }).flatMap(([code, list]) => list.split(',').map((city) => [city, code])),
)
// "Little Rock, AR" and "New York, NY" are in the United States.
const states = new Set(
  'al ak az ar ca co ct de fl ga hi id il in ia ks ky la me md ma mi mn ms mo mt ne nv nh nj nm ny nc nd oh ok pa ri sc sd tn tx ut vt va wa wv wi wy dc'.split(
    ' ',
  ),
)
// Labels such as "Remote - LATAM", "Buenos Aires, Argentina" or "USA, Canada, USA timezones".
const separators = /[,;|/()[\]]|\s[-–—]\s|\bor\b/
const filler =
  /\b(?:remote|hybrid|on-?site|in-office|office|fully|anywhere in|based in|time ?zones?|hq|headquarters)\b/g
function placeName(part: string) {
  const key = part.trim().replace(/[- ]only$/, '')
  if (anywhere.includes(key)) return key
  return key
    .replace(filler, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[- ]only$/, '')
    .replace(/^the /, '')
}
const latinCode = (code: string) => latin.split(' ').includes(code)
/** What one place says about a country: inside it, outside it or unknown. */
function place(key: string, country: string, code: string | undefined, alone: boolean) {
  if (anywhere.includes(key)) return { open: true }
  // Two-letter codes count only alone: "Little Rock, AR" is in the United States.
  if (key === normalized(country) && (alone || key.length > 2)) return { open: true, local: true }
  if (!code) return null
  if (Object.hasOwn(regions, key)) return { open: regions[key].split(' ').includes(code) }
  if (
    ['emea', 'europe', 'asia', 'apac', 'africa', 'eu', 'oceania'].includes(key) &&
    latinCode(code)
  )
    return { open: false }
  const found = countries.get(key) ?? (alone ? isoCodes.get(key) : undefined)
  if (found) return { open: found === code, local: found === code }
  return null
}
type Openness = { open: boolean | null; local: boolean; via?: string }
/** Whether one location label is open to a country, and whether it places the job inside it. */
function label(text: string, country: string, code: string | undefined): Openness {
  const keys = normalized(text).split(separators).map(placeName).filter(Boolean)
  const found = keys.map((key) => place(key, country, code, keys.length === 1))
  const inside = found.find((f) => f?.open)
  if (inside) return { open: true, local: !!inside.local, via: text }
  if (found.some((f) => f)) return { open: false, local: false, via: text }
  // Only cities and state codes are left. A city of the country outranks a state code.
  const towns = keys.flatMap((key) => (Object.hasOwn(cities, key) ? [cities[key]] : []))
  if (code && towns.includes(code)) return { open: true, local: true, via: text }
  if (towns.length) return { open: false, local: false, via: text }
  // Labels such as "Colombia based" or "London UK" name a country among other words.
  const named = keys.flatMap((key) => {
    const words = ' ' + key + ' '
    return [...countries].filter(([name]) => words.includes(' ' + name + ' ')).map(([, c]) => c)
  })
  if (named.length)
    return {
      open: !!code && named.includes(code),
      local: !!code && named.includes(code),
      via: text,
    }
  if (keys.length > 1 && keys.some((key) => states.has(key)))
    return { open: code === 'US', local: code === 'US', via: text }
  return { open: null, local: false }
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
const escape = (word: string) => word.replace(/[.*+?^$()|[\]\\{}]/g, '\\$&')
// Phrases that keep a job to applicants outside Latin America, whatever else the text says.
const restricted =
  /\b(?:(?:must|should|need to|required to)\s+(?:be\s+)?(?:currently\s+)?(?:based|located|living|residing|reside|live)\s+(?:in|within)\s+(?:the\s+)?(?:us|u\.s\.?|usa|united states|uk|united kingdom|eu|europe|canada)\b|(?:us|u\.s\.)[- ]based\s+(?:candidates|applicants|only)|(?:legally\s+)?(?:authori[sz]ed|eligible)\s+to\s+work\s+in\s+the\s+(?:us|u\.s\.?|united states|uk|united kingdom)\b|(?:us|u\.s\.)\s+citizens?(?:hip)?\b|security\s+clearance)/i
/**
 * Whether a job is open to applicants in a country: true or false on evidence, otherwise
 * null. Location labels decide first. When they name nothing, the title or description may
 * name the country, one of its cities or a region that includes it. Requirements to live or
 * be authorized to work elsewhere rule out jobs that are not placed in the country. Hybrid
 * and on-site jobs must be inside the country.
 */
export function openTo(
  country: string,
  job: Pick<Posting, 'location' | 'offsets' | 'description' | 'arrangement'> & {
    title?: string
  },
): Openness {
  const own = normalized(country)
  const code = countries.get(own) ?? isoCodes.get(own)
  const labels = job.location.map((text) => label(text, country, code))
  let result: Openness = labels.find((l) => l.open && l.local) ??
    labels.find((l) => l.open) ??
    labels.find((l) => l.open === false) ?? { open: null, local: false }
  // Titles such as "LATAM Software Engineer" count as well.
  const text = normalized((job.title ?? '') + ' ' + (job.description ?? ''))
  if (result.open === null && code) {
    // Single-word cities such as Salta or Rosario are too often ordinary words or names.
    const terms = [
      own,
      ...Object.keys(cities).filter((city) => cities[city] === code && city.includes(' ')),
      ...described.filter((region) => regions[region].split(' ').includes(code)),
    ]
    const named = terms.find((term) => new RegExp('\\b' + escape(term) + '\\b').test(text))
    // The text can place a job only when its labels name no place, not even an unknown one.
    const placed = job.location.some((l) => normalized(l).split(separators).some(placeName))
    if (named)
      result = {
        open: true,
        local: !placed && (named === own || cities[named] === code),
        via: 'mentions ' + named,
      }
  }
  // Countries outside Latin America may legitimately ask for local work authorization.
  if (result.open !== false && !result.local && code && latinCode(code) && restricted.test(text))
    result = { open: false, local: false, via: 'description limits it to another country' }
  if (result.open && job.offsets?.length) {
    if (!code || !offsets[code]) return { ...result, open: null }
    if (!offsets[code].some((zone) => job.offsets!.includes(zone)))
      return { open: false, local: false, via: 'time zones' }
  }
  // A hybrid or on-site job is useful only within reach. Unplaced ones count as outside.
  if (result.open !== false && job.arrangement && job.arrangement !== 'Remote' && !result.local)
    return {
      open: false,
      local: false,
      via: job.arrangement.toLowerCase() + (result.open ? ' outside ' + country : ' with no place'),
    }
  return result
}
/** Whether location labels are open to a country: true, false or unknown (null). */
export function eligibility(country: string, locations: string[], zones?: number[]) {
  return openTo(country, { location: locations, offsets: zones, description: '' }).open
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
// Technologies that are also everyday words count only when capitalized, as in "React".
const everyday = new Set([
  'react',
  'node',
  'express',
  'next',
  'nest',
  'go',
  'rust',
  'swift',
  'spring',
])
function contains(text: string, word: string) {
  const lower = word.toLowerCase()
  const strict = everyday.has(lower)
  const pattern = strict
    ? `${lower[0].toUpperCase()}(?:${lower.slice(1)}|${lower.slice(1).toUpperCase()})`
    : escape(word)
  const flags = strict ? 'u' : 'iu'
  return new RegExp('(?<![\\p{L}\\d])' + pattern + '(?![\\p{L}\\d])', flags).test(text)
}
// Other common spellings of a technology. Next.js stays out of the bare form: "next" is a word.
const aliases: Record<string, string[]> = {
  'node.js': ['node', 'nodejs', 'node js'],
  node: ['node.js', 'nodejs'],
  nodejs: ['node.js', 'node'],
  'next.js': ['nextjs', 'next js'],
  nextjs: ['next.js'],
  react: ['react.js', 'reactjs'],
  'react.js': ['react', 'reactjs'],
  'vue.js': ['vue', 'vuejs'],
  vue: ['vue.js', 'vuejs'],
  'nest.js': ['nestjs'],
  nestjs: ['nest.js'],
  'express.js': ['expressjs'],
  javascript: ['js'],
  postgresql: ['postgres'],
  postgres: ['postgresql'],
  aws: ['amazon web services'],
}
/** Whether a text mentions a technology in any common spelling, ignoring case. */
export function mentions(text: string, technology: string) {
  const key = normalized(technology)
  // "Express.js", "ExpressJS" and "Express JS" are one technology.
  const base = /^(.+?)[\s.-]?js$/.exec(key)?.[1]
  const spellings = base && key !== 'js' ? [base + '.js', base + 'js', base + ' js'] : []
  return [technology, ...(aliases[key] ?? []), ...spellings].some((word) => contains(text, word))
}
/** One name per technology, so Node, Node.js and NodeJS compare equal. */
function canonical(technology: string) {
  const key = normalized(technology)
    .replace(/[\s.-]*js$/, '')
    .replace(/[\s.-]/g, '')
  const same: Record<string, string> = {
    golang: 'go',
    postgresql: 'postgres',
    rubyonrails: 'rails',
    aspnet: 'net',
    dotnet: 'net',
  }
  return same[key] ?? key
}
// Languages and frameworks a title may name. A title that names only ones outside your
// stack, such as "Java Developer", is someone else's job. Cloud platforms stay out:
// "Full-Stack Developer GCP" still fits a Node.js developer.
const titled = [
  'Java',
  'Kotlin',
  'Scala',
  'PHP',
  'Laravel',
  'Symfony',
  'Ruby',
  'Rails',
  'Python',
  'Django',
  'Flask',
  'FastAPI',
  'Go',
  'Golang',
  'Rust',
  'C#',
  '.NET',
  'ASP.NET',
  'C++',
  'Elixir',
  'Erlang',
  'Clojure',
  'Swift',
  'Objective-C',
  'iOS',
  'Android',
  'Flutter',
  'Dart',
  'Angular',
  'Vue',
  'Svelte',
  'Ember',
  'React',
  'React Native',
  'Node.js',
  'Next.js',
  'NestJS',
  'TypeScript',
  'JavaScript',
  'Salesforce',
  'SAP',
  'ABAP',
  'WordPress',
  'Shopify',
  'Magento',
  'Drupal',
  'Liferay',
  'Dynamics 365',
  'ServiceNow',
  'COBOL',
  'Perl',
  'Delphi',
]
// Titles of software development jobs, used when no target role is given.
const developer =
  /\b(?:developers?|(?<!business )development|engineer\w*|ingenier\w*|programm\w*|programador\w*|desarrollad\w*|desenvolved\w*|software|full ?stack|front ?end|back ?end|devops|web ?dev\w*|devs?)\b/

const reject = (miss: Miss, detail: string): Rejection => ({ miss, detail })
/** The match evidence, or the first filter the posting fails. Blocked employers give null. */
export function assess(p: Posting, input: Snapshot, at: number): Evidence | Rejection | null {
  // Blocked employers are never recorded, matched or not.
  if (isBlocked(p.employer)) return null
  const { profile, criteria: c } = input
  const filters = runFilters(input)
  const title = roleSpelling(normalized(p.title), '')
  const roles = split(c.roles)
  const requested = split(filters.technologies)
  const reasons: string[] = []
  if (roles.length) {
    const role = roles.find((r) => title.includes(roleSpelling(normalized(r), '')))
    if (!role) return reject('role', 'Title has none of ' + roles.join(', '))
    reasons.push('Title matches “' + role + '”')
  } else {
    // A title can name the job by its technology, such as "React Native Specialist".
    const named = requested.find((t) => mentions(p.title, t))
    if (!developer.test(roleSpelling(normalized(p.title), ' ')) && !named)
      return reject('role', 'Not a software development title')
    reasons.push('Development role')
  }
  const text = [p.title, p.description, ...(p.tags ?? [])].join(' ')
  const excluded = split(c.exclude).find((word) => contains(text + ' ' + p.employer, word))
  if (excluded) return reject('excluded', 'Mentions ' + excluded)
  // Your stack is the search's technologies plus the skills in your profile.
  const stack = new Set([...requested, ...split(profile.skills)].map(canonical))
  // Any JavaScript framework or runtime makes a JavaScript title yours.
  if (
    ['node', 'typescript', 'react', 'next', 'vue', 'angular', 'svelte', 'nest', 'express'].some(
      (t) => stack.has(t),
    )
  )
    stack.add('javascript')
  const inTitle = titled.filter((t) => mentions(p.title, t))
  if (stack.size && inTitle.length && !inTitle.some((t) => stack.has(canonical(t))))
    return reject('technology', 'Title names ' + inTitle.join(', ') + ', outside your stack')
  const unknown: string[] = []
  const found = requested.filter((t) => mentions(text, t))
  if (requested.length) {
    const needed = Math.min(filters.minTechnologies, requested.length)
    if (!p.tags?.length && !p.description.trim()) unknown.push('Technologies')
    else if (found.length < needed)
      return reject(
        'technology',
        found.length
          ? `Mentions ${found.join(', ')}, needs ${needed} of ${requested.join(', ')}`
          : 'None of ' + requested.join(', '),
      )
  }
  // Remote jobs that name no place stay, marked unknown. Any sign of another country rules a job out.
  const where = openTo(profile.country, p)
  if (filters.eligible && where.open === false)
    return reject(
      'location',
      'Not open to ' + profile.country + (where.via ? ' (' + where.via + ')' : ''),
    )
  if (where.open === null) unknown.push('Location eligibility')
  else
    reasons.push(
      (where.open ? 'Open to ' : 'Restricted in ') +
        profile.country +
        (where.via && where.via !== profile.country ? ' (' + where.via + ')' : ''),
    )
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
  const existing = split(profile.skills)
  const mentioned = [...existing, ...split(profile.languages)].filter((skill) =>
    mentions(text, skill),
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
