import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach } from 'vitest'
import { openDatabase } from '../lib/db'
const cleanup: (() => void)[] = []
afterEach(() => {
  while (cleanup.length) cleanup.pop()!()
})
export function temporary() {
  const dir = mkdtempSync(join(tmpdir(), 'findchamba-'))
  const file = join(dir, 'test.sqlite')
  const db = openDatabase(file)
  cleanup.push(() => {
    db.$client.close()
    rmSync(dir, { recursive: true })
  })
  return { db, file }
}
export const hiringRoomLink =
  'https://example.hiringroom.com/jobs/get_vacancy/0123456789abcdef01234567'
export function hiringRoomPage(items: unknown[], total = items.length) {
  return `<script type="application/ld+json">${JSON.stringify({
    '@type': 'ItemList',
    numberOfItems: total,
    itemListElement: items.map((item) => ({ item })),
  })}</script>`
}
export const hiringRoomJob = {
  '@type': 'JobPosting',
  url: hiringRoomLink,
  title: 'Backend Engineer',
  hiringOrganization: { name: 'Example' },
  jobLocation: { address: 'Buenos Aires, Argentina' },
}
