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
test('profile, independent saved searches, combined discovery, restart and review', async ({
  page,
}) => {
  const { click, fill } = controls(page)
  await page.goto('/')
  await expect(page.getByRole('button', { name: 'Run all searches' })).toBeDisabled()
  await click('My profile')
  await page.getByRole('dialog').getByLabel('Country').fill('Argentina')
  await page.getByRole('dialog').getByLabel('Existing skills').fill('Python')
  await click('Save profile')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await fill('Target roles', 'Backend')
  await page.getByText('More filters').click()
  await fill('Desired technologies', 'Go')
  await page.getByLabel('Jobicy').uncheck()
  await click('Save search')
  await fill('Search name', 'Engineering')
  await click('Save search')
  await expect(page.getByRole('button', { name: 'Run Engineering' })).toBeVisible()
  await fill('Target roles', 'Engineer')
  await page.getByLabel('Jobicy').check()
  await page.getByLabel('Himalayas').uncheck()
  await page.getByLabel('Get on Board').uncheck()
  await click('Save search')
  await fill('Search name', 'Remote')
  await click('Save search')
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
  await click('Save job')
  await expect(page.getByRole('button', { name: 'Unsave job' })).toBeVisible()
  await click('View details')
  await expect(page.getByText('Skill gaps: Go').first()).toBeVisible()
  await fill('Personal notes', 'Read again')
  await click('Save notes')
  await expect(page.getByText('Notes saved')).toBeVisible()
  await click('Close')
  await click('Dismiss')
  await page.getByRole('button', { name: /Dismissed/ }).click()
  await click('Restore')
  await expect(card).toHaveCount(0)
  await click('Saved jobs')
  await click('View details')
  await expect(page.getByLabel('Personal notes')).toHaveValue('Read again')
  await click('Close')
  await click('Discover')
  await click('Run Remote')
  await expect(page.getByText('#5 Remote')).toBeVisible()
  await click('History')
  await click('#1 Engineering')
  await expect(card).toHaveCount(1)
  const db = new Database(file, { readonly: true })
  expect(db.prepare('select count(*) from application').pluck().get()).toBe(0)
  db.close()
})
test('manual application, corrections, follow-up and a second attempt entirely in the browser', async ({
  page,
}) => {
  const { click, fill } = controls(page)
  await page.goto('/')
  await click('Add job')
  await fill('Title', 'Referral')
  await fill('Employer', 'Example')
  await page.getByRole('dialog').getByRole('button', { name: 'Add job' }).click()
  await fill('Event date', '2026-01-01')
  await click('Pending')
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
  await click('View details')
  await expect(page.getByText('Offer · Attempt #1')).toBeVisible()
  await expect(page.getByLabel('Application notes').last()).toHaveValue('Meet team')
  await expect(page.getByLabel('Follow-up date').last()).toHaveValue('2027-05-15')
})
test('ad hoc search, web submission, agent rejection, then web correction after expiry', async ({
  page,
}) => {
  const { click, fill } = controls(page)
  await page.goto('/')
  await fill('Target roles', 'backend')
  await page.getByRole('textbox', { name: 'Country' }).fill('Argentina')
  await click('Search jobs')
  await expect(page.getByRole('button', { name: 'Repeat' })).toBeVisible()
  await click('View details')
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
  await click('View details')
  await expect(page.getByText('2026-01-02 · Rejected · agent')).toBeVisible()
  await click('Undo')
  await expect(page.getByText('Corrected by web')).toBeVisible()
  await fill('Event date', '2026-01-03')
  await click('Interview')
  await expect(page.getByText('Interview · Attempt #1')).toBeVisible()
  await expect(page.getByText('Applied 2026-01-01')).toBeVisible()
})

test('validates sources, isolates a failed board and retries only that board', async ({ page }) => {
  const { click, fill } = controls(page)
  await page.goto('/')
  await fill('Target roles', 'Backend Engineer')
  await page.getByRole('textbox', { name: 'Country' }).fill('Argentina')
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
  const { click, fill } = controls(page)
  await page.goto('/')
  await fill('Target roles', 'Backend')
  await page.getByRole('textbox', { name: 'Country' }).fill('Argentina')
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
