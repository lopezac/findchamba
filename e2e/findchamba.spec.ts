import { test, expect, type Page } from '@playwright/test'
import { spawn, type ChildProcess } from 'node:child_process'
import { once } from 'node:events'
import { mkdtempSync, rmSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import Database from 'better-sqlite3'

let dir: string, file: string, server: ChildProcess
async function start() {
  server = spawn(
    process.execPath,
    [
      '--import',
      './e2e/providers.mjs',
      'node_modules/next/dist/bin/next',
      'start',
      '-H',
      '127.0.0.1',
      '-p',
      '3278',
    ],
    {
      env: { ...process.env, FINDCHAMBA_DB: file, NEXT_TELEMETRY_DISABLED: '1' },
      stdio: 'inherit',
    },
  )
  await expect
    .poll(async () =>
      fetch('http://127.0.0.1:3278/api')
        .then((r) => r.ok)
        .catch(() => false),
    )
    .toBe(true)
  expect(server.exitCode).toBeNull()
}
async function stop() {
  if (server.exitCode === null && server.signalCode === null) {
    const exited = once(server, 'exit')
    server.kill()
    await exited
  }
}
test.beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'findchamba-browser-'))
  file = join(dir, 'browser.sqlite')
  await start()
})
test.afterEach(async () => {
  await stop()
  rmSync(dir, { recursive: true })
})
const completed = (page: Page) => page.locator('.run-summary[data-outcome="completed"]')
function controls(page: Page) {
  return {
    click: (name: string) => page.getByRole('button', { name, exact: true }).click(),
    fill: (label: string, value: string) => page.getByLabel(label).fill(value),
  }
}
async function configure(page: Page, roles: string) {
  const { click, fill } = controls(page)
  await click('Settings')
  await fill('Country', 'Argentina')
  await click('Save profile')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await fill('Target roles', roles)
}
// Keep journeys focused on the shared job boards unless they exercise career pages.
async function configureJobBoards(page: Page, roles: string) {
  await configure(page, roles)
  await page.getByLabel('Career pages').uncheck()
}
test('navigation, headings and footer stay consistent across sections', async ({ page }) => {
  await page.goto('/')
  const sections = ['Discover', 'Applications', 'History']
  await expect(page.getByRole('navigation').getByRole('button')).toHaveText(sections)
  const footer = page.getByRole('contentinfo')
  await expect(footer.getByRole('link', { name: 'Axel Lopez' })).toHaveAttribute(
    'href',
    'https://axellopez.dev',
  )
  const github = footer.getByRole('link', { name: 'GitHub' })
  await expect(github).toHaveAttribute('href', 'https://github.com/lopezac/findchamba')
  await expect(github).toHaveText('')
  await expect(github.locator('svg')).toBeVisible()
  const height = 730
  for (const width of [1536, 375]) {
    await page.setViewportSize({ width, height })
    const credit = await footer.getByText('Built by').boundingBox()
    const icon = await github.boundingBox()
    expect(credit!.x).toBeCloseTo(width - icon!.x - icon!.width, 0)
    for (const section of sections) {
      await controls(page).click(section)
      const title = page.getByRole('heading', { level: 1 })
      await expect(title).toHaveText(section)
      await expect(title).toHaveCSS('font-size', width === 375 ? '28px' : '32px')
      await expect(footer).toBeInViewport({ ratio: 1 })
      expect(await footer.evaluate((el) => el.getBoundingClientRect().bottom)).toBe(height)
      await expect(page.getByRole('button', { name: 'Add job' })).toHaveCount(0)
      await expect(
        page.getByText('Find new opportunities that match your preferences.'),
      ).toHaveCount(0)
    }
  }
})
test('Discover fills short desktops and limits panel growth on tall screens', async ({ page }) => {
  const { click, fill } = controls(page)
  await page.goto('/')
  const setup = page.getByRole('button', { name: 'Set up profile' })
  const search = page.getByRole('button', { name: 'Search jobs' })
  async function checkLayout() {
    for (const [width, height] of [
      [3072, 1458],
      [1920, 1080],
      [1536, 730],
      [1366, 768],
      [1280, 720],
    ]) {
      await page.setViewportSize({ width, height })
      const top = await page
        .locator('.workspace')
        .evaluate((element) => element.getBoundingClientRect().top)
      const footer = await page.getByRole('contentinfo').boundingBox()
      const expectedBottom = Math.min(footer!.y, top + 720) - 16
      const welcome = page.locator('.welcome')
      await expect(welcome).toBeInViewport({ ratio: 1 })
      await expect(page.locator('aside')).toBeInViewport({ ratio: 1 })
      await expect(page.getByLabel('Posted within (days)')).toBeVisible()
      await expect(page.getByRole('button', { name: 'Filters', exact: true })).toBeHidden()
      const aside = await page.locator('aside').boundingBox()
      const panel = await welcome.boundingBox()
      expect(aside!.x + aside!.width).toBeLessThan(panel!.x)
      expect(aside!.y).toBeCloseTo(panel!.y, 0)
      // Target roles sit in the search bar above the results, not in the filters sidebar.
      const roles = await page.getByLabel('Target roles').boundingBox()
      expect(roles!.x).toBeGreaterThan(aside!.x + aside!.width)
      expect(roles!.y + roles!.height).toBeLessThan(aside!.y)
      await expect(page.getByRole('button', { name: /Not interested/ })).toHaveCount(0)
      const bottom = await welcome.evaluate((element) => element.getBoundingClientRect().bottom)
      expect(bottom).toBeCloseTo(expectedBottom, 0)
      expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBe(height)
      await expect(search).toBeInViewport({ ratio: 1 })
    }
  }
  await expect(setup).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
  await expect(search).toBeDisabled()
  for (const name of ['Save search', 'Edit preferences', 'Run all searches'])
    await expect(page.getByRole('button', { name })).toHaveCount(0)
  await checkLayout()
  await setup.click()
  await fill('Country', 'Argentina')
  await click('Save profile')
  await expect(search).toBeEnabled()
  await expect(setup).toHaveCount(0)
  await checkLayout()
  await page.setViewportSize({ width: 1280, height: 550 })
  await search.scrollIntoViewIfNeeded()
  await expect(search).toBeInViewport({ ratio: 1 })
  await expect(page.getByLabel('Posted within (days)')).toBeVisible()
  await page.setViewportSize({ width: 375, height: 740 })
  const filters = page.getByRole('button', { name: 'Filters', exact: true })
  const [toggle, submit] = [await filters.boundingBox(), await search.boundingBox()]
  expect(toggle!.y).toBe(submit!.y)
  expect(toggle!.x + toggle!.width).toBeLessThan(submit!.x)
  const drawer = page.getByRole('region', { name: 'Filters' })
  await expect(drawer).toBeHidden()
  await filters.click()
  await expect(drawer).toBeInViewport({ ratio: 1 })
  expect((await drawer.boundingBox())!.x).toBe(0)
  await expect(drawer).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(drawer).toBeHidden()
  await expect(filters).toBeFocused()
  await filters.click()
  await click('Done')
  await expect(drawer).toBeHidden()
  await expect(search).toBeEnabled()
})
test('Discover fits the results and application controls on a scaled desktop', async ({ page }) => {
  // Browser content area on a 1920 × 1080 screen at 125% scaling.
  const viewport = { width: 1536, height: 729 }
  await page.setViewportSize(viewport)
  await page.goto('/')
  await configureJobBoards(page, 'Software Engineer')
  const { click } = controls(page)
  await click('Search jobs')
  await expect(completed(page)).toBeVisible()
  await page.evaluate(() => document.fonts.ready)

  const rows = page.getByRole('article')
  const details = page.getByRole('region', { name: 'Job details' })
  await expect(rows).toHaveCount(7)
  const summary = page.getByRole('heading', { name: '7 jobs found · 7 new' })
  await expect(summary).toBeVisible()
  // The search bar shares the title row and the result count starts the results column.
  const heading = await page.getByRole('heading', { level: 1 }).boundingBox()
  const roles = await page.getByLabel('Target roles').boundingBox()
  expect(heading!.y + heading!.height / 2).toBeCloseTo(roles!.y + roles!.height / 2, 0)
  const aside = await page.locator('aside').boundingBox()
  const bar = await page.locator('.results-bar').boundingBox()
  expect(aside!.y).toBeCloseTo(bar!.y, 0)
  await expect(rows.first()).toContainText('Remote · 48 locations')
  await expect(rows.first()).not.toContainText('Example region')
  await expect(rows.first()).toBeInViewport({ ratio: 1 })
  await expect(rows.nth(4)).toBeInViewport({ ratio: 1 })
  await expect(details).toBeInViewport({ ratio: 1 })
  await expect(details.getByRole('link', { name: 'Apply' })).toBeInViewport({ ratio: 1 })
  await expect(details.getByRole('button', { name: 'Applied' })).toBeInViewport({ ratio: 1 })
  await expect(details.getByRole('button', { name: 'Not interested' })).toBeInViewport({ ratio: 1 })
  // The results fill the first screen and the footer starts just below it.
  const footer = page.getByRole('contentinfo')
  expect(await footer.evaluate((el) => el.getBoundingClientRect().top)).toBe(viewport.height)

  const locations = details.locator('summary', { hasText: '48 locations' })
  await expect(locations).toContainText('UTC offsets -8, -7, -6, -5, -4, -3, -2')
  const end = details.getByText(/Example region 47/)
  await expect(end).toBeHidden()
  await locations.click()
  await expect(end).toBeVisible()
  await details.getByRole('button', { name: 'Not interested' }).scrollIntoViewIfNeeded()
  await expect(rows.first()).toBeInViewport({ ratio: 1 })
  await click('Software Engineer, API')
  await expect(details.getByRole('heading', { name: 'Software Engineer, API' })).toBeInViewport()
  await expect(details.getByText(/Remote · Argentina · UTC/)).toBeVisible()
  await expect(rows.last().getByText('Viewed')).toBeInViewport({ ratio: 1 })
  await expect(rows.last()).toBeInViewport({ ratio: 1 })
  expect(await page.evaluate(() => window.scrollY)).toBe(0)

  // Opening the last filter group scrolls the filters without extending the page.
  const height = () => page.evaluate(() => document.documentElement.scrollHeight)
  const pageHeight = await height()
  const filters = page.getByRole('region', { name: 'Filters' })
  await filters.locator('summary', { hasText: 'Career page links' }).click()
  await expect(filters.getByLabel('Career page links')).toBeVisible()
  expect(await height()).toBe(pageHeight)
})
test('profile, combined discovery, restart and review', async ({ page }) => {
  const { click, fill } = controls(page)
  await page.goto('/')
  await click('Settings')
  await page.getByRole('dialog').getByLabel('Country').fill('Argentina')
  await fill('Existing skills', 'Python')
  await click('Save profile')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await fill('Target roles', 'Backend, Engineer')
  expect(existsSync(file + '.requests')).toBe(false)
  await expect(page.getByLabel('Career pages')).toBeChecked()
  await click('Search jobs')
  // The default boards respect the per-platform request interval even with synthetic feeds.
  await expect(completed(page)).toBeVisible({ timeout: 35000 })
  const cache = new Database(file, { readonly: true })
  const count = cache.prepare('SELECT count(*) FROM page_cache WHERE provider_id >= 6')
  expect(count.pluck().get()).toBe(67)
  cache.close()
  const card = page.getByRole('article')
  await expect(card).toHaveCount(1)
  await expect(card.getByRole('link')).toHaveCount(4)
  await expect(page.getByRole('button', { name: '#1 Quick search' })).toBeVisible()
  await stop()
  await start()
  await page.reload()
  await click('Search jobs')
  await expect(page.getByRole('heading', { name: '1 job found · 0 new' })).toBeVisible()
  await expect(card).toHaveCount(1)
  await expect(card.getByText('New')).toHaveCount(0)
  await page.getByLabel('New jobs only').check()
  await expect(page.getByText('No new jobs')).toBeVisible()
  await expect(card).toHaveCount(0)
  await click('Show all jobs')
  await expect(page.getByLabel('New jobs only')).not.toBeChecked()
  await expect(card).toHaveCount(1)
  await expect(page.getByRole('button', { name: /save job/i })).toHaveCount(0)
  await click('Backend Engineer')
  await expect(page.getByRole('button', { name: /save job/i })).toHaveCount(0)
  const details = page.getByRole('region', { name: 'Job details' })
  await expect(details.getByRole('button', { name: 'Pending' })).toHaveCount(0)
  await details.getByRole('button', { name: 'Not interested' }).click()
  await expect(card).toHaveCount(0)
  await expect(page.getByText('All jobs set aside')).toBeVisible()
  const setAside = page.getByRole('button', { name: 'Not interested (1)' })
  await setAside.click()
  await click('Restore')
  await expect(card).toHaveCount(0)
  await expect(page.getByText('No jobs set aside')).toBeVisible()
  await click('Back to results')
  await expect(setAside).toHaveCount(0)
  await card.getByRole('button', { name: 'Not interested' }).click()
  await expect(card).toHaveCount(0)
  await setAside.click()
  await click('Restore')
  await click('Back to results')
  await expect(card).toHaveCount(1)
  await click('Discover')
  await click('Search jobs')
  await expect(page.getByText('#3 Quick search')).toBeVisible()
  await click('History')
  await click('#1 Quick search')
  await expect(card).toHaveCount(1)
  await expect(card.getByText('New')).toBeVisible()
  const db = new Database(file, { readonly: true })
  expect(db.prepare('select count(*) from application').pluck().get()).toBe(0)
  db.close()
})
test('Discover puts new jobs first and filters the current results on mobile', async ({ page }) => {
  const { click } = controls(page)
  await page.goto('/')
  await configureJobBoards(page, 'Software Engineer, Engineer')
  await page.getByLabel('Himalayas').uncheck()
  await click('Search jobs')
  await expect(page.getByRole('heading', { name: '1 job found · 1 new' })).toBeVisible()
  await expect(completed(page)).toBeVisible()
  await page.getByLabel('Himalayas').check()
  await click('Search jobs')
  await expect(page.getByRole('heading', { name: '8 jobs found · 7 new' })).toBeVisible()
  const rows = page.getByRole('article')
  await expect(rows.getByText('New', { exact: true })).toHaveCount(7)
  await expect(rows.last()).toContainText('Backend Engineer')
  await page.setViewportSize({ width: 375, height: 740 })
  const newOnly = page.getByLabel('New jobs only')
  await newOnly.check()
  await expect(rows).toHaveCount(7)
  await expect(page.getByRole('heading', { name: '7 new jobs' })).toBeVisible()
  await rows.first().getByRole('button', { name: 'Not interested' }).click()
  await expect(rows).toHaveCount(6)
  await click('Not interested (1)')
  await expect(rows).toHaveCount(1)
  await click('Back to results')
  await expect(rows).toHaveCount(6)
  await click('Filters')
  await click('Reset')
  await click('Done')
  await expect(newOnly).toBeChecked()
  await expect(rows).toHaveCount(6)
  await newOnly.uncheck()
  await expect(rows).toHaveCount(7)
  await expect(page.getByRole('heading', { name: '7 jobs found · 6 new' })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(375)
})

test('desktop preview, job selection and mobile navigation keep reviews separate', async ({
  page,
}) => {
  const db = new Database(file)
  db.exec(`INSERT INTO job(title, employer, discovered_at) VALUES
    ('Engineer', 'Example', 1), ('Developer', 'Sample', 2)`)
  db.close()
  const { click } = controls(page)
  await page.goto('/')
  await expect(page.locator('header img')).toHaveAttribute('src', '/icon.svg')
  await expect(page.locator('link[rel="icon"]').first()).toHaveAttribute('href', /icon.svg/)
  await click('Applications')
  const details = page.getByRole('region', { name: 'Job details' })
  const rows = page.getByRole('article')
  await expect(details.getByRole('heading', { name: 'Developer', exact: true })).toBeVisible()
  await expect(rows).toHaveCount(2)
  const row = await rows.first().boundingBox()
  const panel = await details.boundingBox()
  expect(panel!.x).toBeGreaterThan(row!.x + row!.width)
  await expect(rows.getByText('Viewed')).toHaveCount(0)
  await click('Engineer')
  await expect(details.getByRole('heading', { name: 'Engineer', exact: true })).toBeVisible()
  await expect(rows.last()).toContainText('Viewed')
  await expect(rows.first()).not.toContainText('Viewed')
  await page.keyboard.press('Escape')
  await expect(details).toBeHidden()
  await expect(page.getByRole('button', { name: 'Engineer' })).toBeFocused()
  await page.setViewportSize({ width: 375, height: 740 })
  await page.reload()
  await click('Applications')
  await expect(details).toBeHidden()
  await click('Developer')
  await expect(details.getByRole('heading', { name: 'Developer', exact: true })).toBeVisible()
  await expect(rows.first()).toBeHidden()
  await click('Close')
  await expect(rows.first()).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(375)
})
test('existing manual jobs keep their links without creating an application', async ({ page }) => {
  const db = new Database(file)
  const url = 'https://example.org/jobs/referral'
  db.prepare(
    "INSERT INTO job(title, employer, manual_url, discovered_at, saved) VALUES('Referral', 'Example', ?, 1, 1)",
  ).run(url)
  db.close()
  await page.goto('/')
  const { click } = controls(page)
  await click('Applications')
  await click('Referral')
  const details = page.getByRole('region', { name: 'Job details' })
  await expect(details.getByRole('link', { name: 'Original link' })).toHaveAttribute('href', url)
  await expect(details.getByRole('button', { name: 'Applied' })).toBeVisible()
  await expect(details.getByRole('button', { name: 'Not interested' })).toBeVisible()
  await expect(details.getByRole('button', { name: 'Pending' })).toHaveCount(0)
  await expect(details.getByRole('button', { name: /save job/i })).toHaveCount(0)
})
test('application from Discover, corrections, follow-up and a second attempt entirely in the browser', async ({
  page,
}) => {
  const { click, fill } = controls(page)
  await page.goto('/')
  await configureJobBoards(page, 'Backend')
  await click('Search jobs')
  await click('Backend Engineer')
  await fill('Event date', '2026-01-01')
  await click('Applied')
  await expect(page.getByText('Applied · Attempt #1')).toBeVisible()
  await click('Close')
  await click('Applications')
  await expect(page.getByRole('article')).toContainText('Applied')
  await click('Backend Engineer')
  await click('Undo')
  await expect(page.getByText('Untracked · Attempt #1')).toBeVisible()
  await click('Applied')
  await click('Rejected')
  await expect(page.getByText('Rejected · Attempt #1')).toBeVisible()
  await click('Undo')
  await click('Interview')
  await click('Offer')
  await fill('Follow-up date', '2027-05-15')
  await click('Save follow-up')
  await expect(page.getByText('Follow-up saved')).toBeVisible()
  await click('New attempt')
  await click('Applied')
  await click('Withdrawn')
  await expect(page.getByText('Withdrawn · Attempt #2')).toBeVisible()
  await click('Close')
  await click('Applications')
  await click('Backend Engineer')
  await expect(page.getByText('Offer · Attempt #1')).toBeVisible()
  await expect(page.getByLabel('Follow-up date').last()).toHaveValue('2027-05-15')
})
test('ad hoc search, web submission, agent rejection, then web correction after expiry', async ({
  page,
}) => {
  const { click, fill } = controls(page)
  await page.goto('/')
  await configureJobBoards(page, 'backend')
  await click('Search jobs')
  await expect(completed(page)).toBeVisible({ timeout: 15000 })
  await click('Backend Engineer')
  await fill('Event date', '2026-01-01')
  await click('Applied')
  await expect(page.getByText('Applied · Attempt #1')).toBeVisible()
  const db = new Database(file)
  db.exec(`PRAGMA foreign_keys=ON; BEGIN IMMEDIATE;
 INSERT INTO application_event(application_id,action_key,occurred_on,status,origin)
 SELECT id,'fixture-rejection','2026-01-02','Rejected','agent' FROM application_state WHERE status='Applied';
 UPDATE listing SET expires_at=0;
 COMMIT;`)
  db.close()
  await page.reload()
  await click('Applications')
  await expect(page.getByText(/All source listings expired/)).toBeVisible()
  await click('Unavailable opportunity #1')
  await expect(page.getByText('2026-01-02 · Rejected · agent')).toBeVisible()
  await click('Undo')
  await expect(page.getByText('Corrected by web')).toBeVisible()
  await fill('Event date', '2026-01-03')
  await click('Interview')
  await expect(page.getByText('Interview · Attempt #1')).toBeVisible()
  await expect(page.getByText('Applied 2026-01-01')).toBeVisible()
})

test('validates sources, isolates a failed board and retries only that board', async ({ page }) => {
  const { click } = controls(page)
  await page.goto('/')
  await configureJobBoards(page, 'Backend Engineer')
  for (const name of ['Himalayas', 'Jobicy', 'Get on Board', 'Remotive', 'Remote OK'])
    await page.getByLabel(name).uncheck()
  await click('Search jobs')
  await expect(page.getByText('Select at least one source')).toBeVisible()
  for (const name of ['Jobicy', 'Get on Board']) await page.getByLabel(name).check()
  await click('Search jobs')
  await expect(page.getByText('partial', { exact: true })).toBeVisible()
  await expect(page.getByRole('article')).toHaveCount(1)
  await click('Retry failed')
  await expect(page.getByText('#2 Quick search')).toBeVisible()
  await expect(page.getByRole('heading', { name: '1 job found · 0 new' })).toBeVisible()
  await expect(page.getByRole('article')).toHaveCount(1)
  await expect(page.locator('.run-summary')).toHaveCount(1)
  await click('History')
  await expect(page.getByText('partial', { exact: true })).toBeVisible()
  const retried = page.locator('.run', { hasText: '#2 Quick search' }).locator('tbody tr')
  await expect(retried).toHaveCount(1)
  await expect(retried).toContainText('Get on Board')
})
test('cancelling stops pagination without losing a committed page', async ({ page }) => {
  const { click } = controls(page)
  await page.goto('/')
  await configureJobBoards(page, 'Backend')
  for (const name of ['Get on Board', 'Jobicy', 'Remotive', 'Remote OK'])
    await page.getByLabel(name).uncheck()
  await click('Search jobs')
  await expect(page.getByRole('article')).toHaveCount(1)
  await click('Cancel')
  await expect(page.locator('.run-summary[data-outcome="cancelled"]')).toContainText('cancelled')
  await page.reload()
  await expect(page.getByRole('article')).toHaveCount(1)
  await click('History')
  await expect(page.locator('tbody tr')).toContainText('cancelled')
})
test('career page defaults can be edited, disabled and restored across searches', async ({
  page,
}) => {
  const { click, fill } = controls(page)
  await page.goto('/')
  await configure(page, 'Engineer')
  const careers = page.getByLabel('Career pages')
  const summary = page.locator('summary', { hasText: 'Career page links' })
  const links = page.getByLabel('Career page links')
  const restore = page.getByRole('button', { name: 'Restore suggested companies' })
  await expect(careers).toBeChecked()
  await expect(summary).toContainText('67 added')
  await summary.click()
  await expect(restore).toHaveCount(0)
  const original = (await links.inputValue()).split('\n')
  const custom = 'https://jobs.lever.co/example'
  const edited = [...original.slice(1), custom].join('\n')
  await fill('Career page links', [...original, custom].join('\n'))
  await page.locator('summary', { hasText: 'Greenhouse' }).click()
  await click('Remove airtable from Greenhouse')
  await expect(links).toHaveValue(edited)
  await expect(restore).toBeEnabled()
  await careers.uncheck()
  await click('Search jobs')
  await expect(completed(page)).toBeVisible()
  await page.reload()
  await expect(careers).not.toBeChecked()
  await summary.click()
  await expect(links).toHaveValue(edited)
  await restore.click()
  await expect(careers).not.toBeChecked()
  await expect(links).toHaveValue(edited + '\n' + original[0])
  await expect(summary).toContainText('68 added')
  await expect(restore).toHaveCount(0)
  await fill(
    'Career page links',
    Array.from({ length: 34 }, (_, i) => 'jobs.lever.co/custom' + i).join('\n'),
  )
  await expect(restore).toBeDisabled()
  await expect(page.getByText(/Remove some links first/)).toBeVisible()
  await fill('Career page links', '')
  await click('Search jobs')
  await expect(page.getByText('#2 Quick search')).toBeVisible()
  await page.reload()
  await expect(careers).toBeDisabled()
  await summary.click()
  await expect(links).toHaveValue('')
  await restore.click()
  await expect(links).toHaveValue(original.join('\n'))
  await expect(careers).toBeChecked()
  await expect(restore).toHaveCount(0)
})
test('career pages search each company board and name a missing one', async ({ page }) => {
  const { click, fill } = controls(page)
  await page.goto('/')
  await configure(page, 'Integration')
  const filters = page.getByRole('region', { name: 'Filters' })
  const careers = filters.getByLabel('Career pages')
  await expect(careers).toBeChecked()
  await filters.locator('summary', { hasText: 'Career page links' }).click()
  await fill('Career page links', '')
  await expect(careers).toBeDisabled()
  await fill('Career page links', 'https://example.org/careers')
  await expect(filters).toContainText('Not recognized: https://example.org/careers')
  await click('Search jobs')
  await expect(page.getByRole('search', { name: 'Job search' }).getByRole('alert')).toContainText(
    'Not a Greenhouse, Lever, Ashby or Workable career page',
  )
  await fill('Career page links', 'https://jobs.lever.co/example\nboards.greenhouse.io/missing')
  await expect(careers).toBeChecked()
  await expect(filters).toContainText('2 added')
  for (const name of ['Himalayas', 'Get on Board', 'Jobicy', 'Remotive', 'Remote OK'])
    await filters.getByLabel(name).uncheck()
  await click('Search jobs')
  await expect(page.getByRole('article')).toHaveCount(1)
  await expect(page.getByRole('region', { name: 'Job details' })).toContainText('Lever')
  await click('History')
  await expect(page.getByText('Greenhouse · Career page not found (missing)')).toBeVisible()
  await expect(page.locator('.run tbody tr')).toHaveCount(2)
  await page.reload()
  await expect(page.getByLabel('Career page links')).toHaveValue(/jobs\.lever\.co\/example/)
})

// Stands in for OpenAI's authorization page and returns to the app's callback. The code carries
// the nonce and PKCE challenge to the synthetic token endpoint in e2e/providers.mjs.
async function authorize(page: Page, answer: Record<string, string> = {}) {
  const requests: URLSearchParams[] = []
  await page.route('https://auth.openai.com/**', (route) => {
    const params = new URL(route.request().url()).searchParams
    requests.push(params)
    const code = { nonce: params.get('nonce'), challenge: params.get('code_challenge') }
    const callback = new URL(params.get('redirect_uri')!)
    const query = {
      code: Buffer.from(JSON.stringify(code)).toString('base64url'),
      state: params.get('state')!,
      client_id: 'oaiapp_synthetic',
      iss: 'https://auth.openai.com',
      ...answer,
    }
    for (const [name, value] of Object.entries(query)) callback.searchParams.set(name, value)
    return route.fulfill({ status: 302, headers: { location: callback.href } })
  })
  return requests
}

test('CV autofill signs in with ChatGPT, previews edits and keeps tokens out of search data', async ({
  page,
}) => {
  const { click } = controls(page)
  const dialog = page.getByRole('dialog')
  const cv = {
    name: 'example.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('Argentina. Python and SQL for four years. Spanish, English.'),
  }
  const requests = await authorize(page)
  await page.goto('/')
  await click('Settings')
  await click('Autofill from CV')
  await expect(dialog).toContainText('Use your ChatGPT plan')
  await expect(page.getByLabel('CV file')).toHaveCount(0)
  await click('Continue with ChatGPT')
  await expect(
    dialog.getByRole('heading', { name: 'You’re using your ChatGPT plan' }),
  ).toBeVisible()
  await expect(page).toHaveURL('http://127.0.0.1:3278/')
  expect(Object.fromEntries(requests[0])).toMatchObject({
    client_id: 'dynamic_agent_client',
    agent_name_hint: 'FindChamba',
    redirect_uri: 'http://127.0.0.1:3278/auth/callback',
    resource: 'https://api.openai.com/v1',
  })
  await click('Got it')
  await expect(dialog).toContainText('Using ChatGPT plan')
  await expect(dialog).toContainText('user@example.org')
  await expect(dialog.getByRole('link', { name: 'Manage usage' })).toHaveAttribute(
    'href',
    'https://chatgpt.com/settings/usage',
  )
  await expect(page.getByLabel('CV file')).toBeFocused()
  await dialog.getByLabel('Country').fill('Chile')
  await page.getByLabel('CV file').setInputFiles(cv)
  await click('Send to ChatGPT')
  await expect(dialog.getByLabel('Country')).toHaveValue('Argentina')
  await expect(dialog.getByLabel('Existing skills')).toHaveValue('Python, SQL')
  await expect(dialog.getByLabel('Years of experience')).toHaveValue('4')
  await expect(dialog.getByLabel('Languages')).toHaveValue('Spanish, English')
  const snapshot = await (await page.request.get('/api')).json()
  expect(snapshot.profile.country).toBe('')
  expect(JSON.stringify(snapshot)).not.toContain('synthetic-')
  await click('Undo')
  await expect(dialog.getByLabel('Country')).toHaveValue('Chile')
  await click('Autofill from CV')
  await page.getByLabel('CV file').setInputFiles(cv)
  await click('Send to ChatGPT')
  await expect(dialog.getByLabel('Country')).toHaveValue('Argentina')
  await dialog.getByLabel('Years of experience').fill('5')
  await click('Save profile')
  await expect(dialog).toHaveCount(0)

  // The sign-in survives a restart. A usage limit links to ChatGPT settings.
  await stop()
  await start()
  await page.reload()
  await click('Settings')
  await expect(dialog.getByLabel('Country')).toHaveValue('Argentina')
  await expect(dialog.getByLabel('Years of experience')).toHaveValue('5')
  await click('Autofill from CV')
  await expect(dialog).not.toContainText('You’re using your ChatGPT plan')
  await page.getByLabel('CV file').setInputFiles({ ...cv, buffer: Buffer.from('Usage limit') })
  await click('Send to ChatGPT')
  const alert = dialog.getByRole('alert')
  await expect(alert).toContainText('Usage limit reached')
  await expect(alert.getByRole('link', { name: 'Manage usage' })).toBeVisible()
  await expect(dialog.getByLabel('Country')).toHaveValue('Argentina')

  // Signing out keeps the registration, so the next sign-in reuses its client.
  await click('Sign out')
  await expect(dialog.getByRole('button', { name: 'Use a different account' })).toBeVisible()
  await expect(page.getByLabel('CV file')).toHaveCount(0)
  await click('Continue with ChatGPT')
  await expect(page.getByLabel('CV file')).toBeVisible()
  await expect(dialog).not.toContainText('You’re using your ChatGPT plan')
  expect(requests[1].get('client_id')).toBe('oaiapp_synthetic')
  expect(requests[1].get('login_hint')).toBe('user@example.org')
  expect(requests[1].has('agent_name_hint')).toBe(false)
  expect(requests[1].get('ext_agent_host_id')).toBe(requests[0].get('ext_agent_host_id'))
})

test('Settings explains a declined sign-in on mobile and the local API protects it', async ({
  page,
  request,
}) => {
  const { click } = controls(page)
  await page.setViewportSize({ width: 375, height: 740 })
  const headers = { 'X-FindChamba': 'autofill' }
  const dialog = page.getByRole('dialog')
  const url = '/api/autofill'
  expect((await request.post(url, { headers, data: 'Example' })).status()).toBe(401)
  expect((await request.post('/api/chatgpt')).status()).toBe(403)
  expect((await request.delete('/api/chatgpt')).status()).toBe(403)
  expect(
    (
      await request.post('/api/chatgpt', {
        headers: { ...headers, Origin: 'https://example.org' },
      })
    ).status(),
  ).toBe(403)
  const unknown = await request.get('/auth/callback?state=unknown&code=x', { maxRedirects: 0 })
  expect(unknown.status()).toBe(303)
  expect(unknown.headers().location).toBe('/?chatgpt=expired')
  expect(await (await request.get(url, { headers })).json()).toEqual({ connected: false })

  await authorize(page, { error: 'access_denied' })
  await page.goto('/')
  await click('Settings')
  await click('Autofill from CV')
  await click('Continue with ChatGPT')
  await expect(dialog.getByRole('alert')).toContainText('wasn’t allowed')
  await expect(page).toHaveURL('http://127.0.0.1:3278/')
  await expect(page.getByLabel('CV file')).toHaveCount(0)
  expect(existsSync(file + '.requests')).toBe(false)
  await click('Close')
  await page.goto('/?chatgpt=expired')
  await expect(dialog.getByRole('alert')).toContainText('sign-in expired')
})

test('one Fullstack role discovers all three spellings without duplicate results', async ({
  page,
}) => {
  const { click } = controls(page)
  await page.goto('/')
  await configureJobBoards(page, 'Fullstack')
  await page.getByLabel('Himalayas').uncheck()
  await page.getByLabel('Jobicy').uncheck()
  await click('Search jobs')
  await expect(completed(page)).toBeVisible()
  await expect(page.getByRole('article')).toHaveCount(3)
  for (const name of ['Fullstack Developer', 'Full Stack Engineer', 'Full-Stack Engineer'])
    await expect(page.getByRole('button', { name, exact: true })).toBeVisible()
  await click('History')
  await expect(page.locator('.run-details summary')).toContainText('3 matched · 0 known · 3 new')
})

test('the sixth target role matches a joined spelling and survives reload', async ({ page }) => {
  const { click } = controls(page)
  const roles = 'Platform, Mobile, Security, Cloud, Data, Back end'
  await page.goto('/')
  await configureJobBoards(page, roles)
  await page.getByLabel('Himalayas').uncheck()
  await page.getByLabel('Get on Board').uncheck()
  await click('Search jobs')
  await expect(page.getByRole('article')).toContainText('Backend Engineer')
  await expect(page.getByRole('region', { name: 'Job details' })).toContainText(
    'Title matches “Back end”',
  )
  await page.reload()
  await expect(page.getByLabel('Target roles')).toHaveValue(roles)
})

test('search filters stay in Discover, persist with each search and reset keeps the roles', async ({
  page,
}) => {
  const { click, fill } = controls(page)
  await page.setViewportSize({ width: 375, height: 740 })
  await page.goto('/')
  const jobSearch = page.getByRole('search', { name: 'Job search' })
  await expect(jobSearch.getByRole('button', { name: 'Search jobs' })).toBeDisabled()
  for (const label of [
    'Country',
    'Existing skills',
    'Languages',
    'Years of experience',
    'Eligible in my country',
    'Filter by my experience',
  ]) {
    await expect(jobSearch.getByLabel(label)).toHaveCount(0)
  }
  await expect(page.getByRole('button', { name: 'Set up profile' })).toBeInViewport({
    ratio: 1,
  })
  await click('Set up profile')
  const dialog = page.getByRole('dialog', { name: 'Settings' })
  await expect(dialog.locator('form')).toHaveCount(1)
  const form = dialog.getByRole('form', { name: 'Profile' })
  await expect(form.getByLabel('Country')).toBeVisible()
  for (const label of ['Target roles', 'Work arrangement', 'Minimum years', 'Exclude keywords'])
    await expect(dialog.getByLabel(label)).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Save profile' })).toBeInViewport()
  await fill('Country', 'Argentina')
  await fill('Years of experience', '2.17')
  await click('Save profile')
  await expect(dialog).toHaveCount(0)

  const roles = jobSearch.getByLabel('Target roles')
  await expect(roles).toBeInViewport({ ratio: 1 })
  await roles.fill('Backend')
  const filters = page.getByRole('region', { name: 'Filters' })
  const pending = page.getByText('Changes apply on your next search.')
  await click('Filters')
  await expect(filters.getByLabel('Maximum years')).toHaveAttribute('placeholder', '3')
  const work = filters.getByRole('group', { name: 'Work arrangement' })
  await expect(work.getByRole('checkbox')).toHaveCount(3)
  await expect(work.getByRole('checkbox', { checked: true })).toHaveCount(0)
  await expect(work).toContainText('Any')
  await work.getByLabel('Remote').check()
  await work.getByLabel('Hybrid').check()
  await expect(work).not.toContainText('Any')
  await fill('Minimum years', '4')
  await fill('Maximum years', '3')
  await click('Done')
  await expect(pending).toBeVisible()
  await click('Search jobs')
  await expect(jobSearch.getByRole('alert')).toContainText('Maximum years')
  // A blank maximum uses the profile's 2.17 years, rounded up to 3.
  await click('Filters')
  await fill('Maximum years', '')
  await click('Done')
  await click('Search jobs')
  await expect(jobSearch.getByRole('alert')).toContainText('Maximum years')
  await click('Filters')
  await fill('Minimum years', '0')
  const seniority = filters.locator('summary', { hasText: 'Seniority' })
  await expect(seniority).toContainText('Any')
  await seniority.click()
  for (const level of ['Trainee', 'Entry-level', 'Junior', 'Mid-level', 'Semi-senior'])
    await filters.getByLabel(level, { exact: true }).check()
  await expect(seniority).toContainText('5 selected')
  await fill('Exclude keywords', 'blockchain')
  await filters.getByLabel('Himalayas').uncheck()
  await filters.getByLabel('Get on Board').uncheck()
  await filters.getByLabel('Career pages').uncheck()
  await click('Done')
  await expect(page.getByRole('button', { name: 'Filters', exact: true })).toContainText('5')
  await click('Search jobs')
  await expect(completed(page)).toBeVisible()
  await expect(jobSearch.getByRole('alert')).toHaveCount(0)
  await expect(pending).toHaveCount(0)
  await expect(page.getByRole('article')).toHaveCount(1)
  await click('History')
  await page.locator('.run-details summary').click()
  await expect(page.getByText(/0–3 years required/)).toBeVisible()
  await expect(page.getByText(/Remote, Hybrid/)).toBeVisible()
  await expect(page.getByText(/Exclude blockchain/)).toBeVisible()

  await page.reload()
  await expect(roles).toHaveValue('Backend')
  await click('Filters')
  await expect(work.getByLabel('Remote')).toBeChecked()
  await expect(work.getByLabel('Hybrid')).toBeChecked()
  await expect(work.getByLabel('On-site')).not.toBeChecked()
  await expect(seniority).toContainText('5 selected')
  await expect(filters.getByLabel('Minimum years')).toHaveValue('0')
  await expect(filters.getByLabel('Maximum years')).toHaveValue('')
  await expect(filters.getByLabel('Exclude keywords')).toHaveValue('blockchain')
  await expect(filters.getByLabel('Himalayas')).not.toBeChecked()
  await expect(filters.getByLabel('Get on Board')).not.toBeChecked()
  await expect(filters.getByLabel('Jobicy')).toBeChecked()
  await click('Reset')
  await expect(work.getByRole('checkbox', { checked: true })).toHaveCount(0)
  await expect(seniority).toContainText('Any')
  await expect(filters.getByLabel('Minimum years')).toHaveValue('')
  await expect(filters.getByLabel('Exclude keywords')).toHaveValue('')
  await expect(filters.getByLabel('Himalayas')).toBeChecked()
  await click('Done')
  await expect(roles).toHaveValue('Backend')
  await expect(pending).toBeVisible()
  // Reset changes only the form until the next search.
  await page.reload()
  await click('Filters')
  await expect(work.getByLabel('Remote')).toBeChecked()
  await fill('Maximum years', '2')
  await click('Done')
  await click('Search jobs')
  await expect(page.getByText('#2 Quick search')).toBeVisible()
  await expect(page.getByText('No matches')).toBeVisible()
})
