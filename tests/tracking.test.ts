import { expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { act } from '../lib/actions'
import { migrations, openDatabase, type DB } from '../lib/db'
import { jobs } from '../lib/tables'
import { workspace } from '../lib/workspace'
import { temporary } from './helpers'
import { transitions, type Command, type Status } from '../lib/model'

function seedJob(db: DB) {
  db.insert(jobs).values({ discovered: 1 }).run()
}
type Event = Extract<Command, { type: 'event' }>
// The cast lets tests send statuses the web app never offers, such as Pending.
const event = (status: Status, attempt?: number, date = '2026-01-02'): Event => ({
  type: 'event',
  status: status as Event['status'],
  job: 1,
  attempt,
  date,
  key: crypto.randomUUID(),
})
it('upgrades populated version 1 and enforces both halves of a new attempt', () => {
  const { db, file } = temporary(1)
  seedJob(db)
  db.$client.close()
  const upgraded = openDatabase(file)
  const sql = upgraded.$client
  try {
    expect(sql.pragma('user_version', { simple: true })).toBe(migrations.length)
    expect(() => sql.exec("INSERT INTO application(job_id,first_key) VALUES(1,'orphan')")).toThrow()
    expect(() => act(upgraded, event('Offer'))).toThrow(/transition/)
    expect(workspace(upgraded).jobs[0]).toMatchObject({ attempts: [] })
    expect(sql.pragma('foreign_key_check')).toEqual([])
  } finally {
    sql.close()
  }
})
it('upgrades version 2 by removing notes and letting a Pending attempt reach Applied', () => {
  const { db, file } = temporary(2)
  seedJob(db)
  db.$client.exec(`BEGIN;
    UPDATE job SET notes='Call back';
    INSERT INTO application(job_id,first_key,notes) VALUES(1,'legacy','Meet team');
    INSERT INTO application_event(application_id,action_key,occurred_on,status,origin)
      VALUES(1,'legacy','2026-01-01','Pending','web');
    COMMIT;`)
  db.$client.close()
  const upgraded = openDatabase(file)
  const sql = upgraded.$client
  try {
    const columns = (table: string) =>
      sql.prepare('SELECT name FROM pragma_table_info(?)').pluck().all(table)
    expect(columns('job')).not.toContain('notes')
    expect(columns('application')).not.toContain('notes')
    expect(() => act(upgraded, event('Interview', 1))).toThrow(/transition/)
    act(upgraded, event('Applied', 1))
    expect(sql.prepare('SELECT status, applied_on FROM application_state').get()).toEqual({
      status: 'Applied',
      applied_on: '2026-01-02',
    })
    expect(() => act(upgraded, event('Pending'))).toThrow(/transition/)
    expect(sql.pragma('foreign_key_check')).toEqual([])
  } finally {
    sql.close()
  }
})
it('executes the documented agent SQL and permits exact retries', () => {
  const { db } = temporary()
  seedJob(db)
  const examples = [...readFileSync('AGENTS.md', 'utf8').matchAll(/```sql\n([\s\S]*?)\n```/g)].map(
    (m) => m[1],
  )
  expect(examples).toHaveLength(3)
  const execute = (n: number, values: Record<string, string | number>) =>
    db.$client
      .transaction(() => {
        for (const statement of examples[n].split(';').filter((s) => s.trim()))
          db.$client.prepare(statement).run(values)
      })
      .immediate()
  const start = { key: crypto.randomUUID(), job: 1, status: 'Applied', date: '2026-01-02' }
  const update = { ...start, key: crypto.randomUUID(), attempt: 1, latest: 1, status: 'Rejected' }
  execute(0, start)
  execute(0, start)
  execute(1, update)
  execute(1, update)
  execute(2, { attempt: 1, job: 1, latest: 2 })
  act(db, event('Interview', 1))
  expect(workspace(db).jobs[0].attempts[0].events).toMatchObject([
    { status: 'Applied', origin: 'agent' },
    { status: 'Rejected', undoneBy: 'agent' },
    { status: 'Interview', origin: 'web' },
  ])
})
it('checks chronology, real dates, latest-only undo, and replay through both paths', () => {
  const { db } = temporary()
  seedJob(db)
  const first = event('Applied')
  act(db, first)
  act(db, first)
  const interview = event('Interview', 1)
  act(db, interview)
  act(db, interview)
  const sql = db.$client
  const insert = sql.prepare(
    "INSERT INTO application_event(application_id,action_key,occurred_on,status,origin) VALUES(1,?,?,?,'agent')",
  )
  const state = () => sql.prepare('SELECT * FROM application_state').get()
  expect(() => act(db, event('Offer', 1, '2025-12-31'))).toThrow(/precedes/)
  expect(() => insert.run('a', '2025-12-31', 'Offer')).toThrow(/precedes/)
  expect(() => insert.run('b', '2026-02-30', 'Offer')).toThrow()
  expect(() => insert.run('c', '2026-03-01', 'Applied')).toThrow(/transition/)
  expect(() => sql.exec("UPDATE application SET follow_up_on='2026-02-31'")).toThrow()
  expect(() => act(db, { type: 'undo', id: 1 })).toThrow()
  expect(() => sql.exec("UPDATE application_event SET status='Interview' WHERE id=2")).toThrow()
  expect(() => sql.exec('DELETE FROM application_event')).toThrow()
  expect(state()).toMatchObject({ status: 'Interview', applied_on: '2026-01-02' })
  insert.run('agent1', '2026-01-03', 'Rejected')
  insert.run('agent1', '2026-01-03', 'Rejected')
  act(db, { type: 'undo', id: 3 })
  expect(state()).toMatchObject({ status: 'Interview', applied_on: '2026-01-02' })
  act(db, { type: 'undo', id: 2 })
  expect(state()).toMatchObject({ status: 'Applied', applied_on: '2026-01-02' })
  act(db, { type: 'undo', id: 1 })
  expect(state()).toMatchObject({ status: null, applied_on: null })
  expect(workspace(db).jobs[0].attempts[0].events).toHaveLength(3)
})
it('exercises the transition matrix against SQLite', () => {
  const { db } = temporary()
  seedJob(db)
  const paths = {
    Untracked: [],
    Applied: ['Applied'],
    Interview: ['Applied', 'Interview'],
    Offer: ['Applied', 'Offer'],
    Rejected: ['Applied', 'Rejected'],
    Withdrawn: ['Applied', 'Withdrawn'],
  } as const
  for (const [current, path] of Object.entries(paths)) {
    for (const target of ['Pending', ...Object.keys(paths).slice(1)] as Status[]) {
      const run = () =>
        db.$client.transaction(() => {
          let id: number | undefined
          for (const status of [...path, target]) {
            act(db, event(status, id))
            id ??= db.$client.prepare('select max(id) from application').pluck().get() as number
          }
        })()
      const allowed: readonly Status[] = transitions[current as keyof typeof paths]
      if (allowed.includes(target)) expect(run).not.toThrow()
      else expect(run).toThrow(/transition/)
    }
  }
})

it('makes a consistent verified backup using the documented procedure while SQLite is open', async () => {
  const { db, file } = temporary()
  seedJob(db)
  act(db, event('Applied'))
  const script = readFileSync('AGENTS.md', 'utf8').split("\u003c\u003c'JS'\n")[1].split('\nJS\n')[0]
  const { execFileSync } = await import('node:child_process')
  const { dirname } = await import('node:path')
  const copyPath = execFileSync(process.execPath, ['--input-type=module'], {
    input: script,
    encoding: 'utf8',
    env: { ...process.env, HOME: dirname(file), FINDCHAMBA_DB: file },
  }).trim()
  const copy = openDatabase(copyPath)
  try {
    expect(workspace(copy)).toEqual(workspace(db))
  } finally {
    copy.$client.close()
  }
})
