import { geography } from './location'
import type { Posting } from './model'
const normalized = (s: string) => s.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').trim()
const escape = (word: string) => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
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
type Level = string
function level(s: string): Level | undefined {
  if (/\b(semi[ -]?(?:senior|sr)|ssr)\b/.test(s)) return 'Semi-senior'
  if (/\b(mid(?:dle|weight)?|intermediate)\b/.test(s)) return 'Mid-level'
  if (/\b(trainee|intern|internship)\b/.test(s)) return 'Entry'
  if (/\bentry(?:[ -]?level)?\b/.test(s)) return 'Entry'
  if (/\b(junior|jr)\b/.test(s)) return 'Junior'
  if (/\bprincipal\b/.test(s)) return 'Principal'
  if (/\bstaff\b/.test(s)) return 'Staff'
  if (/\blead\b/.test(s)) return 'Lead'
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
  javascript: ['Java Script'],
  postgresql: ['postgres'],
  postgres: ['postgresql'],
  aws: ['amazon web services'],
}
/** Whether a text mentions a technology in any common spelling, ignoring case. */
export function mentions(text: string, technology: string) {
  const key = normalized(technology)
  if (key === 'javascript' && /(?<![.\w])JS(?!\w)/.test(text)) return true
  // "Express.js", "ExpressJS" and "Express JS" are one technology.
  const base = /^(.+?)[\s.-]?js$/.exec(key)?.[1]
  const spellings = base && key !== 'js' ? [base + '.js', base + 'js', base + ' js'] : []
  return [technology, ...(aliases[key] ?? []), ...spellings].some((word) => contains(text, word))
}

const technologies = [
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
  'Rust',
  'C#',
  '.NET',
  'C++',
  'Elixir',
  'Erlang',
  'Swift',
  'Objective-C',
  'iOS',
  'Android',
  'Flutter',
  'Dart',
  'Angular',
  'Vue.js',
  'Svelte',
  'React',
  'React Native',
  'Node.js',
  'Next.js',
  'NestJS',
  'TypeScript',
  'JavaScript',
  'Salesforce',
  'SAP',
  'WordPress',
  'Shopify',
  'HTML',
  'CSS',
  'Sass',
  'Tailwind CSS',
  'SQL',
  'PostgreSQL',
  'MongoDB',
  'MySQL',
  'Redis',
  'GraphQL',
  'Docker',
  'Kubernetes',
  'Terraform',
  'AWS',
  'Azure',
  'GCP',
  'Linux',
  'Git',
  'Kafka',
  'Spark',
  'Snowflake',
  'Figma',
  'Playwright',
  'Cypress',
  'Selenium',
  'PyTorch',
  'TensorFlow',
  'Spring',
  'Express.js',
  'Bash',
  'Power BI',
  'Tableau',
]
aliases.go = ['golang']
aliases['.net'] = ['dotnet', 'asp.net']
aliases.gcp = ['google cloud']
const roles: [string, RegExp][] = [
  ['Full-stack', /\bfull[ -]?stack\b/],
  ['Backend', /\bback[ -]?end\b/],
  ['Frontend', /\bfront[ -]?end\b/],
  ['Mobile', /\b(ios|android|flutter|react native|mobile|movil)\b/],
  [
    'DevOps & Infrastructure',
    /\b(devops|sre|site reliability|cloud|infrastructure|platform engineer|sysadmin|systems engineer|kubernetes|infraestructura)\b/,
  ],
  [
    'Data & Analytics',
    /\b(data (?:engineer(?:ing)?|analyst|scientist|science|analytics|architect)|analytics engineer|datos|business intelligence|database|dba)\b/,
  ],
  ['AI & Machine Learning', /\b(ai|ia|machine learning|mlops|ml|llm|deep learning)\b/],
  ['QA & Testing', /\b(qa|sdet|tester|test automation|software test|quality assurance|testing)\b/],
  ['Security', /\b(cyber ?security|security engineer|infosec|devsecops|ciberseguridad|appsec)\b/],
  ['Product Design', /\b(ux|ui|product designer|diseno de producto)\b/],
  ['Product Management', /\b(product (?:manager|owner|management)|gerente de producto)\b/],
  [
    'IT & Support',
    /\b(it engineer|it support|it specialist|help ?desk|technical support|soporte tecnico|network engineer|systems administrator)\b/,
  ],
  [
    'Engineering Management',
    /\b(engineering manager|manager, engineering|head of engineering|director of engineering|cto|tech lead)\b/,
  ],
]
const unrelated =
  /\b(sales|marketing|account executive|account manager|hr|human resources|recruit\w*|talent|financial|finance|legal|lawyer|accountant|ventas|comercial|contador|administrativ\w*|recepcionista|customer success|business development|mechanical|civil|industrial|facilities|warehouse|payroll)\b/
const software =
  /\b(software|developers?|programmer|programador\w*|desarrollador\w*|desenvolvedor\w*|swe|web engineer|web dev|ingenieria de sistemas|solutions architect|aplicaciones|application engineer|solutions engineer|research engineer|web crawlers|website|product engineer|ingeniero de sistemas|embedded engineer)\b/
export function classify(job: Posting) {
  const title = normalized(job.title).replace(/\p{Pd}/gu, '-')
  // A product name or customer segment can mention a technology in a sales role.
  const businessRole =
    /\b(account (executive|director|manager)|business development|recruiter|partnerships|sales (development|director|manager|representative)|marketing manager|customer success|recruiting coordinator)\b/.test(
      title,
    )
  const labels = businessRole
    ? ['Unrelated']
    : roles.filter(([, pattern]) => pattern.test(title)).map(([name]) => name)
  if (!labels.length) {
    const technical =
      software.test(title) ||
      (/\bengineer\b/.test(title) && technologies.some((t) => mentions(job.title, t)))
    labels.push(
      technical && !/\bbusiness developer\b/.test(title)
        ? 'Software Engineering'
        : unrelated.test(title)
          ? 'Unrelated'
          : 'Unclassified',
    )
  }
  const provided = seniority(job.seniority ?? [])
  const levels = provided.length ? provided : seniority([job.title])
  const years = requiredYears(job.description)
  let levelEvidence = provided.length ? 'Employer level' : levels.length ? 'Job title' : ''
  if (!levels.length && years !== null) {
    levels.push(years <= 1 ? 'Entry' : years <= 2 ? 'Junior' : years <= 4 ? 'Mid-level' : 'Senior')
    levelEvidence = 'Estimated from ' + years + '+ years of experience'
  }
  const text = job.title + ' ' + job.description
  return {
    roles: labels,
    levels,
    levelEvidence,
    skills: technologies.filter((t) => mentions(text, t)),
    geo: geography(job),
  }
}
