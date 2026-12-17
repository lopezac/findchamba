import { describe, expect, it } from 'vitest'
import { careers as adapters } from '../lib/providers/careers'
import { hiringRoomJob, hiringRoomLink, hiringRoomPage } from './helpers'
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

  it('only follows the known redirect to the same employer', () => {
    expect(adapter.redirectCursor!(new URL(portal), board)).toBe('legacy')
    for (const target of ['https://other.hiringroom.com/jobs', '/login', '//example.org/jobs'])
      expect(adapter.redirectCursor!(new URL(portal), target)).toBeUndefined()
    expect(adapter.redirectCursor!(new URL(board), '/jobs')).toBeUndefined()
  })
})
