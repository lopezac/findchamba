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
function controls(page: Page) {
  return {
    click: (name: string) => page.getByRole('button', { name, exact: true }).click(),
    fill: (label: string, value: string) => page.getByLabel(label).fill(value),
  }
}
function savedSearches(page: Page) {
  return page.locator('summary', { hasText: 'Saved searches' })
}
async function configure(page: Page, roles: string) {
  const { click, fill } = controls(page)
  await click('Preferences')
  await fill('Country', 'Argentina')
  await fill('Target roles', roles)
  await click('Save preferences')
  await expect(page.getByRole('dialog')).toHaveCount(0)
}
test('navigation and headings stay consistent across all three sections', async ({ page }) => {
  await page.goto('/')
  const sections = ['Discover', 'Applications', 'History']
  await expect(page.getByRole('navigation').getByRole('button')).toHaveText(sections)
  for (const width of [1536, 375]) {
    await page.setViewportSize({ width, height: 730 })
    for (const section of sections) {
      await controls(page).click(section)
      const title = page.getByRole('heading', { level: 1 })
      await expect(title).toHaveText(section)
      await expect(title).toHaveCSS('font-size', width === 375 ? '28px' : '32px')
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
  const setup = page.getByRole('button', { name: 'Set up preferences' })
  const search = page.getByRole('button', { name: 'Search jobs' })
  const runAll = page.getByRole('button', { name: 'Run all searches' })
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
      const expectedBottom = Math.min(height, top + 720) - 16
      const welcome = page.locator('.welcome')
      await expect(welcome).toBeInViewport({ ratio: 1 })
      await expect(page.locator('aside')).toBeInViewport({ ratio: 1 })
      await expect(page.getByLabel('Desired technologies')).toBeVisible()
      await expect(page.getByRole('button', { name: 'Filters' })).toBeHidden()
      const aside = await page.locator('aside').boundingBox()
      const panel = await welcome.boundingBox()
      expect(aside!.x + aside!.width).toBeLessThan(panel!.x)
      const heading = await page.getByRole('heading', { level: 1 }).boundingBox()
      const tabs = await page.locator('.tabs').boundingBox()
      expect(heading!.y + heading!.height / 2).toBeCloseTo(tabs!.y + tabs!.height / 2, 0)
      const bottom = await welcome.evaluate((element) => element.getBoundingClientRect().bottom)
      expect(bottom).toBeCloseTo(expectedBottom, 0)
      expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBe(height)
      await expect(search).toBeInViewport({ ratio: 1 })
      await expect(page.getByRole('button', { name: 'Save search' })).toBeInViewport({ ratio: 1 })
    }
  }
  await expect(setup).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
  await expect(search).toBeDisabled()
  await expect(runAll).toHaveCount(0)
  await checkLayout()
  await setup.click()
  await fill('Country', 'Argentina')
  await fill('Target roles', 'Backend')
  await click('Save preferences')
  await expect(search).toBeEnabled()
  await expect(setup).toHaveCount(0)
  await expect(runAll).toHaveCount(0)
  await click('Save search')
  await fill('Search name', 'Backend')
  await click('Save search')
  await expect(runAll).toBeEnabled()
  await checkLayout()
  const saved = page.locator('summary', { hasText: 'Saved searches' })
  await saved.click()
  await click('Edit Backend')
  await expect(page.getByLabel('Search name')).toHaveValue('Backend')
  await expect(page.locator('details.saved-searches')).toHaveJSProperty('open', false)
  await expect(page.getByRole('button', { name: 'Save changes' })).toBeInViewport({ ratio: 1 })
  await fill('Search name', 'Backend roles')
  await click('Save changes')
  await expect(search).toBeEnabled()
  await saved.click()
  await expect(page.getByRole('button', { name: 'Run Backend roles' })).toBeVisible()
  await page.setViewportSize({ width: 1280, height: 550 })
  await search.scrollIntoViewIfNeeded()
  await expect(search).toBeInViewport({ ratio: 1 })
  await page.keyboard.press('Escape')
  await expect(page.getByLabel('Desired technologies')).toBeVisible()
  await page.setViewportSize({ width: 375, height: 740 })
  const filters = page.getByRole('button', { name: 'Filters' })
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
test('profile, independent saved searches, combined discovery, restart and review', async ({
  page,
}) => {
  const { click, fill } = controls(page)
  await page.goto('/')
  await click('Preferences')
  await page.getByRole('dialog').getByLabel('Country').fill('Argentina')
  await fill('Existing skills', 'Python')
  await fill('Target roles', 'Backend, Engineer')
  await click('Save preferences')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await fill('Desired technologies', 'Go')
  await page.getByLabel('Jobicy').uncheck()
  await click('Save search')
  await fill('Search name', 'Engineering')
  await click('Save search')
  await savedSearches(page).click()
  await expect(page.getByRole('button', { name: 'Run Engineering' })).toBeVisible()
  await savedSearches(page).click()
  await click('Reset')
  await page.getByLabel('Jobicy').check()
  await page.getByLabel('Himalayas').uncheck()
  await page.getByLabel('Get on Board').uncheck()
  await click('Save search')
  await fill('Search name', 'Remote')
  await click('Save search')
  await savedSearches(page).click()
  await expect(page.getByRole('button', { name: 'Run Remote' })).toBeVisible()
  expect(existsSync(file + '.requests')).toBe(false)
  await click('Run all searches')
  await expect(page.getByRole('button', { name: 'Repeat' })).toHaveCount(2)
  const card = page.getByRole('article')
  await expect(card).toHaveCount(1)
  await expect(card.getByRole('link')).toHaveCount(4)
  await expect(card).toContainText('#1 Engineering')
  await expect(card).toContainText('#2 Remote')
  await stop()
  await start()
  await page.reload()
  await click('Run all searches')
  await expect(page.getByText('No new jobs')).toBeVisible()
  await page.getByRole('button', { name: /All results/ }).click()
  await expect(card).toHaveCount(1)
  await expect(page.getByRole('button', { name: /save job/i })).toHaveCount(0)
  await click('Backend Engineer')
  await expect(page.getByRole('button', { name: /save job/i })).toHaveCount(0)
  await expect(page.getByText('Skill gaps: Go').first()).toBeVisible()
  await fill('Personal notes', 'Read again')
  await click('Save notes')
  await expect(page.getByText('Notes saved')).toBeVisible()
  await click('Close')
  await click('Dismiss')
  await page.getByRole('button', { name: /Dismissed/ }).click()
  await click('Restore')
  await expect(card).toHaveCount(0)
  await page.getByRole('button', { name: /All results/ }).click()
  await click('Backend Engineer')
  await expect(page.getByLabel('Personal notes')).toHaveValue('Read again')
  await click('Close')
  await click('Discover')
  await savedSearches(page).click()
  await click('Run Remote')
  await expect(page.getByText('#5 Remote')).toBeVisible()
  await click('History')
  await click('#1 Engineering')
  // Either saved search can discover the shared job first.
  await page.getByRole('button', { name: /All results/ }).click()
  await expect(card).toHaveCount(1)
  const db = new Database(file, { readonly: true })
  expect(db.prepare('select count(*) from application').pluck().get()).toBe(0)
  db.close()
})
test('desktop preview, job selection and mobile navigation keep reviews separate', async ({
  page,
}) => {
  const db = new Database(file)
  db.exec(`INSERT INTO job(title, employer, discovered_at, notes) VALUES
    ('Engineer', 'Example', 1, 'First note'), ('Developer', 'Sample', 2, 'Second note')`)
  db.close()
  const { click } = controls(page)
  await page.goto('/')
  await expect(page.locator('header img')).toHaveAttribute('src', '/icon.svg')
  await expect(page.locator('link[rel="icon"]').first()).toHaveAttribute('href', /icon.svg/)
  await click('Applications')
  const details = page.getByRole('region', { name: 'Job details' })
  const rows = page.getByRole('article')
  await expect(details.getByLabel('Personal notes')).toHaveValue('Second note')
  await expect(rows).toHaveCount(2)
  const row = await rows.first().boundingBox()
  const panel = await details.boundingBox()
  expect(panel!.x).toBeGreaterThan(row!.x + row!.width)
  await expect(rows.getByText('Viewed')).toHaveCount(0)
  await click('Engineer')
  await expect(details.getByLabel('Personal notes')).toHaveValue('First note')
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
  await expect(details.getByLabel('Personal notes')).toHaveValue('Second note')
  await expect(rows.first()).toBeHidden()
  await click('Close')
  await expect(rows.first()).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(375)
})
test('existing manual jobs keep their notes and links without creating an application', async ({
  page,
}) => {
  const db = new Database(file)
  const url = 'https://example.org/jobs/referral'
  db.prepare(
    "INSERT INTO job(title, employer, manual_url, discovered_at, notes, saved) VALUES('Referral', 'Example', ?, 1, 'Call back', 1)",
  ).run(url)
  db.close()
  await page.goto('/')
  const { click } = controls(page)
  await click('Applications')
  await click('Referral')
  const details = page.getByRole('region', { name: 'Job details' })
  await expect(details.getByRole('link', { name: 'Original link' })).toHaveAttribute('href', url)
  await expect(details.getByLabel('Personal notes')).toHaveValue('Call back')
  await expect(details.getByRole('button', { name: 'Pending' })).toBeVisible()
  await expect(details.getByRole('button', { name: /save job/i })).toHaveCount(0)
})
test('application from Discover, corrections, follow-up and a second attempt entirely in the browser', async ({
  page,
}) => {
  const { click, fill } = controls(page)
  await page.goto('/')
  await configure(page, 'Backend')
  await click('Search jobs')
  await click('Backend Engineer')
  await fill('Event date', '2026-01-01')
  await click('Pending')
  await expect(page.getByText('Pending · Attempt #1')).toBeVisible()
  await click('Close')
  await click('Applications')
  await expect(page.getByRole('article')).toContainText('Pending')
  await click('Backend Engineer')
  await click('Undo')
  await expect(page.getByText('Untracked · Attempt #1')).toBeVisible()
  await click('Pending')
  await click('Applied')
  await click('Rejected')
  await expect(page.getByText('Rejected · Attempt #1')).toBeVisible()
  await click('Undo')
  await click('Interview')
  await click('Offer')
  await fill('Application notes', 'Meet team')
  await fill('Follow-up date', '2027-05-15')
  await click('Save application details')
  await expect(page.getByText('Changes saved')).toBeVisible()
  await click('New attempt')
  await click('Applied')
  await click('Withdrawn')
  await expect(page.getByText('Withdrawn · Attempt #2')).toBeVisible()
  await click('Close')
  await click('Applications')
  await click('Backend Engineer')
  await expect(page.getByText('Offer · Attempt #1')).toBeVisible()
  await expect(page.getByLabel('Application notes').last()).toHaveValue('Meet team')
  await expect(page.getByLabel('Follow-up date').last()).toHaveValue('2027-05-15')
})
test('ad hoc search, web submission, agent rejection, then web correction after expiry', async ({
  page,
}) => {
  const { click, fill } = controls(page)
  await page.goto('/')
  await configure(page, 'backend')
  await click('Search jobs')
  await expect(page.getByRole('button', { name: 'Repeat' })).toBeVisible()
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
  await configure(page, 'Backend Engineer')
  for (const name of ['Himalayas', 'Jobicy', 'Get on Board']) await page.getByLabel(name).uncheck()
  await click('Save search')
  await expect(page.getByText('Select at least one source')).toBeVisible()
  for (const name of ['Jobicy', 'Get on Board']) await page.getByLabel(name).check()
  await click('Search jobs')
  await expect(page.getByText('partial', { exact: true })).toBeVisible()
  await expect(page.getByRole('article')).toHaveCount(1)
  await click('Retry failed')
  await expect(page.getByText('#2 Quick search')).toBeVisible()
  await expect(page.getByText('No new jobs')).toBeVisible()
  await expect(page.locator('tbody tr')).toHaveCount(1)
  await expect(page.locator('tbody tr')).toContainText('Get on Board')
  await click('History')
  await expect(page.getByText('partial', { exact: true })).toBeVisible()
})
test('cancelling stops pagination without losing a committed page', async ({ page }) => {
  const { click } = controls(page)
  await page.goto('/')
  await configure(page, 'Backend')
  await page.getByLabel('Get on Board').uncheck()
  await page.getByLabel('Jobicy').uncheck()
  await click('Search jobs')
  await expect(page.getByRole('article')).toHaveCount(1)
  await click('Cancel')
  await expect(page.locator('tbody tr')).toContainText('cancelled')
  await page.reload()
  await expect(page.getByRole('article')).toHaveCount(1)
  await expect(page.locator('tbody tr')).toContainText('cancelled')
})

test('CV autofill asks for a missing key, previews edits and keeps the key out of search data', async ({
  page,
}) => {
  const { click, fill } = controls(page)
  const dialog = page.getByRole('dialog')
  const key = 'sk-synthetic-openai-key'
  const cv = {
    name: 'example.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('Argentina. Python and SQL for four years. Spanish, English.'),
  }
  await page.goto('/')
  await click('Preferences')
  await fill('Target roles', 'Engineer')
  await dialog.getByLabel('Country').fill('Chile')
  await click('Autofill from CV')
  await fill('OpenAI or Claude API key', 'wrong')
  await click('Save key')
  await expect(dialog.getByRole('alert')).toContainText('valid OpenAI')
  await fill('OpenAI or Claude API key', key)
  await click('Save key')
  await page.getByLabel('CV file').setInputFiles(cv)
  expect(existsSync(file + '.requests')).toBe(false)
  await click('Send to OpenAI')
  await expect(dialog.getByLabel('Country')).toHaveValue('Argentina')
  await expect(dialog.getByLabel('Existing skills')).toHaveValue('Python, SQL')
  await expect(dialog.getByLabel('Years of experience')).toHaveValue('4')
  await expect(dialog.getByLabel('Languages')).toHaveValue('Spanish, English')
  const snapshot = await (await page.request.get('/api')).json()
  expect(snapshot.profile.country).toBe('')
  expect(JSON.stringify(snapshot)).not.toContain(key)
  await click('Undo')
  await expect(dialog.getByLabel('Country')).toHaveValue('Chile')
  await click('Autofill from CV')
  await page.getByLabel('CV file').setInputFiles(cv)
  await click('Send to OpenAI')
  await expect(dialog.getByLabel('Country')).toHaveValue('Argentina')
  await dialog.getByLabel('Years of experience').fill('5')
  await click('Save preferences')
  await expect(dialog).toHaveCount(0)
  await stop()
  await start()
  await page.reload()
  await click('Preferences')
  await expect(dialog.getByLabel('Target roles')).toHaveValue('Engineer')
  await expect(dialog.getByLabel('Years of experience')).toHaveValue('5')
  await click('Close')
  await click('Preferences')
  await click('Manage API key')
  await expect(dialog.getByRole('status')).toContainText('Saved')
  await expect(dialog).not.toContainText(key)
  await click('Replace key')
  await fill('OpenAI or Claude API key', 'sk-synthetic-invalid-key')
  await click('Save key')
  await expect(dialog.getByRole('button', { name: 'Replace key' })).toBeVisible()
  await click('Close')
  await click('Preferences')
  await click('Autofill from CV')
  await page.getByLabel('CV file').setInputFiles(cv)
  await click('Send to OpenAI')
  await expect(dialog.getByRole('alert')).toContainText('permissions')
  await expect(dialog.getByLabel('Target roles')).toHaveValue('Engineer')
  await expect(dialog.getByLabel('Years of experience')).toHaveValue('5')
  await expect(dialog.getByLabel('OpenAI or Claude API key')).toBeVisible()
  await click('Close')
  await click('Preferences')
  await click('Manage API key')
  await click('Remove key')
  await expect(dialog.getByRole('status')).toContainText('Not configured')
  await click('Close')
  await click('Preferences')
  await click('Autofill from CV')
  await expect(dialog.getByLabel('OpenAI or Claude API key')).toBeVisible()
})

test('Preferences configures a key on mobile and the local API protects it', async ({
  page,
  request,
}) => {
  const { click, fill } = controls(page)
  await page.setViewportSize({ width: 375, height: 740 })
  const headers = { 'X-FindChamba': 'autofill' }
  const url = '/api/autofill'
  expect((await request.post(url, { headers, data: 'Example' })).status()).toBe(401)
  await page.goto('/')
  await click('Preferences')
  await click('Manage API key')
  await expect(page.getByRole('status')).toContainText('Not configured')
  await fill('OpenAI or Claude API key', 'sk-synthetic-openai-key')
  await click('Save key')
  await expect(page.getByRole('status')).toContainText('Saved')
  await click('Close')
  expect((await request.delete(url)).status()).toBe(403)
  expect(
    (
      await request.delete(url, { headers: { ...headers, Origin: 'https://example.org' } })
    ).status(),
  ).toBe(403)
  expect(await (await request.get(url, { headers })).json()).toEqual({ provider: 'openai' })
  await click('Preferences')
  await click('Autofill from CV')
  await page
    .getByLabel('CV file')
    .setInputFiles({ name: 'empty.pdf', mimeType: 'application/pdf', buffer: Buffer.alloc(0) })
  await click('Send to OpenAI')
  await expect(page.getByRole('dialog').getByRole('alert')).toContainText('nonempty')
  expect(existsSync(file + '.requests')).toBe(false)
  await page.getByLabel('CV file').setInputFiles({
    name: 'example.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from('%PDF-1.7 synthetic'),
  })
  await click('Send to OpenAI')
  await expect(page.getByRole('dialog').getByLabel('Country')).toHaveValue('Argentina')
  await click('Close')
  await click('Preferences')
  await expect(page.getByRole('dialog').getByLabel('Country')).toHaveValue('')
  await click('Manage API key')
  await click('Replace key')
  await fill('OpenAI or Claude API key', 'sk-ant-synthetic-claude-key')
  await click('Save key')
  await expect(page.getByRole('status')).toContainText('Claude')
  expect(await (await request.get(url, { headers })).json()).toEqual({ provider: 'anthropic' })
  await click('Autofill from CV')
  await page.getByLabel('CV file').setInputFiles({
    name: 'example.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('Synthetic CV'),
  })
  await expect(page.getByRole('dialog')).toContainText('Claude will receive your entire CV')
  await click('Send to Claude')
  await expect(page.getByRole('dialog').getByLabel('Country')).toHaveValue('Uruguay')
})

test('preferences apply automatically and reset only clears search filters', async ({ page }) => {
  const { click, fill } = controls(page)
  await page.setViewportSize({ width: 375, height: 740 })
  await page.goto('/')
  const aside = page.locator('aside')
  await expect(aside.getByRole('button', { name: 'Search jobs' })).toBeDisabled()
  for (const label of [
    'Country',
    'Target roles',
    'Existing skills',
    'Languages',
    'Years of experience',
    'Work arrangement',
    'Eligible in my country',
    'Filter by my experience',
  ]) {
    await expect(aside.getByLabel(label)).toHaveCount(0)
  }
  await expect(page.getByRole('button', { name: 'Set up preferences' })).toBeInViewport({
    ratio: 1,
  })
  await click('Set up preferences')
  const dialog = page.getByRole('dialog', { name: 'Preferences' })
  await expect(dialog.locator('form')).toHaveCount(1)
  const form = dialog.getByRole('form', { name: 'Preferences' })
  await expect(form.getByLabel('Country')).toBeVisible()
  await expect(form.getByLabel('Target roles')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Save preferences' })).toBeInViewport()
  await fill('Country', 'Argentina')
  await fill('Target roles', 'Backend')
  await fill('Years of experience', '2.17')
  await expect(page.getByLabel('Maximum years')).toHaveAttribute('placeholder', '3')
  const work = form.getByRole('group', { name: 'Work arrangement' })
  await expect(work.getByRole('checkbox')).toHaveCount(3)
  await expect(work.getByRole('checkbox', { checked: true })).toHaveCount(0)
  await work.getByLabel('Remote').check()
  await work.getByLabel('Hybrid').check()
  await fill('Minimum years', '4')
  await fill('Maximum years', '3')
  await click('Save preferences')
  await expect(page.getByRole('dialog').getByRole('alert')).toContainText('Maximum years')
  await fill('Minimum years', '0')
  for (const level of ['Trainee', 'Entry-level', 'Junior', 'Mid-level', 'Semi-senior'])
    await page.getByLabel(level, { exact: true }).check()
  await click('Save preferences')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await click('Filters')
  await fill('Desired technologies', 'Vue')
  await click('Reset')
  await page.reload()
  await click('Edit preferences')
  await expect(form.getByLabel('Country')).toHaveValue('Argentina')
  await expect(form.getByLabel('Target roles')).toHaveValue('Backend')
  await expect(form.getByLabel('Years of experience')).toHaveValue('2.17')
  await expect(page.getByLabel('Maximum years')).toHaveValue('3')
  await expect(page.getByLabel('Minimum years')).toHaveValue('0')
  await expect(work.getByLabel('Remote')).toBeChecked()
  await expect(work.getByLabel('Hybrid')).toBeChecked()
  await expect(work.getByLabel('On-site')).not.toBeChecked()
  await expect(
    form.getByRole('group', { name: 'Seniority titles' }).getByRole('checkbox', { checked: true }),
  ).toHaveCount(5)
  await click('Close')
  await click('Filters')
  await page.getByLabel('Himalayas').uncheck()
  await page.getByLabel('Get on Board').uncheck()
  await click('Done')
  await click('Search jobs')
  await expect(page.getByRole('button', { name: 'Repeat' })).toBeVisible()
  await expect(page.getByRole('article')).toHaveCount(1)
  await page.locator('summary').click()
  await expect(page.getByText(/0–3 years required/)).toBeVisible()
  await expect(page.getByText(/Remote, Hybrid/)).toBeVisible()
  await click('Preferences')
  await fill('Maximum years', '2')
  await click('Save preferences')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await click('Search jobs')
  await expect(page.getByText('#2 Quick search')).toBeVisible()
  await page.getByRole('button', { name: /All results/ }).click()
  await expect(page.getByText('No matches')).toBeVisible()
})
