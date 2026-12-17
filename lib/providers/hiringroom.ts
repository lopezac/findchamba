import { load, type CheerioAPI } from 'cheerio/slim'
import { z } from 'zod'
import { InputError, isBlocked, type Posting } from '../model'
import {
  clean,
  date,
  description,
  employer,
  plain,
  unique,
  value,
  words,
  type Page,
} from './shared'

const posting = z.object({
  '@type': z.literal('JobPosting'),
  title: value,
  url: value,
  hiringOrganization: z.object({ name: description }).nullish(),
  jobLocation: z.object({ address: description }).nullish(),
  employmentType: description,
  description,
  datePosted: date,
  validThrough: date,
})
const pageSize = 10
const list = z.object({
  '@type': z.literal('ItemList'),
  numberOfItems: z.int().nonnegative().optional(),
  itemListElement: z.array(z.object({ item: posting })),
})
const arrangements = new Map<string, Posting['arrangement']>([
  ['remoto', 'Remote'],
  ['híbrido', 'Hybrid'],
  ['hibrido', 'Hybrid'],
  ['presencial', 'On-site'],
])

// Only an employer's vacancy links identify jobs. Ignore general CV forms and other hosts.
function vacancy(href: string, board: string) {
  const host = board + '.hiringroom.com'
  const url = URL.parse(href, 'https://' + host)
  if (
    !url ||
    !['https:', 'http:'].includes(url.protocol) ||
    url.host !== host ||
    url.username ||
    url.password
  )
    return
  const id = /^\/jobs\/get_vacancy\/([a-f\d]{24})\/?$/i.exec(url.pathname)?.[1]
  if (id) return { key: board + ':' + id, url: url.href }
}

function legacy($: CheerioAPI, board: string): Page {
  const name = clean($('.Hero__brand').first().text()) || employer(board)
  if (isBlocked(name)) return { jobs: [] }
  const jobs: Posting[] = []
  for (const element of $('.vacancyDataContainer a[href]')) {
    const card = $(element)
    const link = vacancy(card.attr('href')!, board)
    if (!link) continue
    const label = (selector: string) => clean(card.find(selector).first().parent().text())
    jobs.push({
      ...link,
      title: value.parse(clean(card.find('.name__vacancy').first().text())),
      employer: name,
      location: unique([label('.hr-Location-pin')]),
      arrangement: arrangements.get(label('.hr-Company').toLowerCase()),
      seniority: unique([label('.hr-Campus')]),
      terms: label('.hr-Clock'),
      description: '',
    })
  }
  if (
    !jobs.length &&
    $('#amountVacancies').text().trim() !== '0' &&
    !$('#noVacancy:not(.d-none)').length
  )
    throw new InputError('Unusable provider response')
  return { jobs, partial: true }
}

export function parseHiringRoom(raw: unknown, cursor: string, board: string): Page {
  const $ = load(value.parse(raw))
  if ($('.vacancyDataContainer').length) return legacy($, board)

  // The visible card uses HTTPS even when the structured metadata names an HTTP URL.
  const cards = new Map<
    string,
    { url: string; arrangement: Posting['arrangement']; seniority: string[] }
  >()
  for (const element of $('a[href*="/jobs/get_vacancy/"]')) {
    const card = $(element)
    const link = vacancy(card.attr('href')!, board)
    if (!link) continue
    const label = (selector: string) => clean(card.find(selector).first().parent().text())
    cards.set(link.key, {
      url: link.url,
      arrangement: arrangements.get(label('.lucide-layout-grid').toLowerCase()),
      seniority: unique([label('.lucide-graduation-cap')]),
    })
  }

  for (const script of $('script[type="application/ld+json"]')) {
    const data = JSON.parse($(script).text())
    if (data?.['@type'] !== 'ItemList') continue
    const { numberOfItems, itemListElement } = list.parse(data)
    const jobs = itemListElement.map(({ item }): Posting => {
      const link = vacancy(item.url, board)
      if (!link) throw new InputError('Invalid HiringRoom vacancy link')
      return {
        ...link,
        ...cards.get(link.key),
        title: value.parse(plain(item.title)),
        employer: plain(item.hiringOrganization?.name) || employer(board),
        location: unique([item.jobLocation?.address]),
        terms: words(item.employmentType),
        description: plain(item.description),
        posted: item.datePosted,
        expires: item.validThrough,
      }
    })
    const page = Number(cursor)
    return {
      jobs: jobs.filter((job) => !isBlocked(job.employer)),
      partial: numberOfItems == null && jobs.length === pageSize,
      next: jobs.length && page * pageSize < (numberOfItems ?? 0) ? String(page + 1) : undefined,
    }
  }
  throw new InputError('Unusable provider response')
}
