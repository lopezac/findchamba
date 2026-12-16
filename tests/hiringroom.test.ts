import { describe, expect, it, vi } from 'vitest'
import { act } from '../lib/actions'
import { openDatabase } from '../lib/db'
import { careerLink, careerPage, careerPages, type Code } from '../lib/model'
import { adapters } from '../lib/providers'
import { execute } from '../lib/runner'
import { workspace } from '../lib/workspace'
import {
  hiringRoomJob,
  hiringRoomLink,
  hiringRoomPage,
  inputOf,
  profile,
  search,
  start,
  temporary,
} from './helpers'

const adapter = adapters.hiringroom
const portal = 'https://example.hiringroom.com/portal/jobs'
const board = 'https://example.hiringroom.com/jobs'
const path = new URL(hiringRoomLink).pathname
const legacy = `<h2 class="Hero__brand">Example &amp; Co</h2>
  <div class="vacancyDataContainer">
    <a href="${path}/candidates/new">General CV</a>
    <a href="${path}">
      <h4 class="name__vacancy">Backend Engineer</h4>
      <span><i class="hr-Location-pin"></i>Rosario, Argentina</span>
      <span><i class="hr-Company"></i>Presencial</span>
      <span><i class="hr-Clock"></i>Full-time</span>
      <span><i class="hr-Campus"></i>Junior</span>
    </a>
  </div>`

describe('HiringRoom career pages', () => {
  it('extracts a single employer from both portals and individual vacancies', () => {
    const links = [board, portal, 'EXAMPLE.hiringroom.com/portal/', hiringRoomLink + '?source=test']
    const page = { code: 'hiringroom', board: 'example' } as const
    expect(careerPages(links.join('\n'))).toEqual({ pages: [page], blocked: [], invalid: [] })
    expect(careerLink(page)).toBe(board)
    expect(adapter.queries({ careerPages: links.join('\n'), roles: 'Dev, QA' })).toEqual([
      'example',
    ])
    expect(careerPages('chelsea-labs.hiringroom.com/jobs').blocked).toHaveLength(1)
    for (const bad of [
      'hiringroom.com/jobs',
      'www.hiringroom.com/jobs',
      'api.hiringroom.com/jobs',
      'example.hiringroom.com.example.org/jobs',
      'a.b.hiringroom.com/jobs',
      'me@example.hiringroom.com/jobs',
      'example.hiringroom.com:123/jobs',
      'example.hiringroom.com/admin',
      hiringRoomLink + '/candidates/new',
    ])
      expect(careerPage(bad)).toBeNull()
  })

  it('combines structured data with the visible vacancy by ID and preserves the original link', () => {
    const html =
      `<a href="${hiringRoomLink}?source=portal">
      <span><svg class="lucide-layout-grid"></svg>Híbrido</span>
      <span><svg class="lucide-graduation-cap"></svg>Semi Senior</span></a>` +
      hiringRoomPage(
        [
          {
            ...hiringRoomJob,
            url: hiringRoomLink.replace('https:', 'http:'),
            description: '<p>Python &amp; Go</p>',
            employmentType: 'FULL_TIME',
            datePosted: '2026-02-01',
            validThrough: '2026-03-01',
          },
        ],
        15,
      )
    const first = adapter.parse(html, '1', 'example')
    expect(first.jobs).toEqual([
      {
        key: 'example:0123456789abcdef01234567',
        title: 'Backend Engineer',
        url: hiringRoomLink + '?source=portal',
        employer: 'Example',
        location: ['Buenos Aires, Argentina'],
        arrangement: 'Hybrid',
        seniority: ['Semi Senior'],
        description: 'Python & Go',
        terms: 'Full time',
        posted: Date.parse('2026-02-01'),
        expires: Date.parse('2026-03-01'),
      },
    ])
    expect(first.next).toBe('2')
    expect(adapter.url('example', first.next!).href).toBe(portal + '?page=2')
    expect(adapter.parse(html, '2', 'example').next).toBeUndefined()
    expect(adapter.parse(legacy, 'legacy', 'example').jobs).toMatchObject([
      {
        url: hiringRoomLink,
        employer: 'Example & Co',
        title: 'Backend Engineer',
        location: ['Rosario, Argentina'],
        arrangement: 'On-site',
        terms: 'Full-time',
        seniority: ['Junior'],
        description: '',
      },
    ])
  })

  it('distinguishes empty boards from unexpected HTML and invalid vacancy links', () => {
    const empty = '<div id="amountVacancies">0</div><div class="vacancyDataContainer"></div>'
    expect(adapter.parse(empty, 'legacy', 'example').jobs).toEqual([])
    for (const html of [
      '<html>Please log in</html>',
      '<div class="vacancyDataContainer"></div>',
      hiringRoomPage([{ ...hiringRoomJob, url: 'https://other.hiringroom.com' + path }]),
      hiringRoomPage([{ ...hiringRoomJob, url: 'javascript:alert(1)' }]),
      hiringRoomPage([{ ...hiringRoomJob, title: '' }]),
    ])
      expect(() => adapter.parse(html, '1', 'example')).toThrow()
  })

  it('recognizes only the legacy redirect and reuses both requests', async () => {
    const { db } = temporary()
    const fetcher = vi.fn<typeof fetch>(async (input, init) => {
      expect(init).toMatchObject({ headers: { Accept: 'text/html' }, redirect: 'manual' })
      return String(input) === portal
        ? Response.redirect(board.replace('https:', 'http:'), 307)
        : new Response(legacy)
    })
    for (const fresh of [1, 0]) {
      await execute(db, start(db, ['hiringroom'], 'Backend', board), fetcher)
      expect(workspace(db).runs[0]).toMatchObject({ outcome: 'completed', matched: 1, fresh })
    }
    expect(fetcher.mock.calls.map(([url]) => String(url))).toEqual([portal, board])
    for (const target of ['https://other.hiringroom.com/jobs', '/login', '//example.org/jobs'])
      expect(adapter.redirectCursor!(new URL(portal), target)).toBeUndefined()
    expect(adapter.redirectCursor!(new URL(board), '/jobs')).toBeUndefined()
  })

  it('bounds portal reads and rejects oversized responses before parsing or caching', async () => {
    const { db } = temporary()
    const fetcher = vi.fn(async () => new Response(new Uint8Array(4 * 1024 * 1024 + 1)))
    await execute(db, start(db, ['hiringroom'], 'Backend', board), fetcher)
    expect(workspace(db).runs[0].sources[0].error).toBe('Career page too large (example)')
    expect(db.$client.prepare('SELECT count(*) FROM page_cache').pluck().get()).toBe(0)
    expect(adapter.pages).toBe(3)
    expect(adapter.interval).toBe(2000)
  })

  it('caches only current, allowed vacancies and never caches the raw portal', async () => {
    const { db } = temporary()
    const expired = {
      ...hiringRoomJob,
      url: hiringRoomLink.slice(0, -1) + '8',
      title: 'Expired Backend',
      validThrough: '2000-01-01',
    }
    const blocked = { ...hiringRoomJob, hiringOrganization: { name: 'Chelsea Labs' } }
    const html = '<!-- private page markup -->' + hiringRoomPage([hiringRoomJob, expired, blocked])
    const fetcher = vi.fn(async () => new Response(html))
    for (const role of ['Backend', 'Engineer']) {
      await execute(db, start(db, ['hiringroom'], role, board), fetcher)
      expect(workspace(db).runs[0].matched).toBe(1)
    }
    expect(fetcher).toHaveBeenCalledTimes(1)
    const cache = db.$client.prepare('SELECT page FROM page_cache').pluck().get()
    expect(cache).not.toMatch(/private page markup|Expired Backend|Chelsea Labs/)
    const kept = db.$client.prepare(
      'SELECT p.title, o.outcome FROM observation o JOIN posting p ON p.id=o.posting_id WHERE o.run_id=1',
    )
    expect(kept.all()).toEqual([
      { title: hiringRoomJob.title, outcome: 'matched' },
      { title: 'Expired Backend', outcome: 'closed' },
    ])
  })

  it.each([true, false])(
    'preserves the version 5 Career pages checkbox (%s) and history',
    (enabled) => {
      const { db, file } = temporary(5)
      const sources: Code[] = enabled ? ['jobicy', 'lever'] : ['jobicy']
      act(db, { type: 'profile', profile })
      act(db, {
        type: 'adhoc',
        criteria: { ...search, sources },
      })
      const input = inputOf(db)
      db.$client.close()
      const upgraded = openDatabase(file)
      try {
        const state = workspace(upgraded)
        expect(state.defaults.sources).toEqual(enabled ? [...sources, 'hiringroom'] : sources)
        expect(state.preferences).not.toHaveProperty('careerPages')
        expect(state.runs[0].input).toEqual(input)
      } finally {
        upgraded.$client.close()
      }
    },
  )
})
