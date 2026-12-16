import Database from 'better-sqlite3'
import { drizzle } from 'drizzle-orm/better-sqlite3'
import { mkdirSync, readFileSync } from 'node:fs'
import { dirname, join, isAbsolute } from 'node:path'
import { homedir } from 'node:os'

export const migrations = [
  '001-discovery.sql',
  '002-tracking.sql',
  '003-applied-only.sql',
  '004-sources.sql',
  '005-career-defaults.sql',
  '006-hiringroom.sql',
]
export function openDatabase(path: string, target = migrations.length) {
  if (!isAbsolute(path)) throw new Error('Use an absolute database path')
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 })
  const conn = new Database(path)
  conn.pragma('foreign_keys = ON')
  conn.pragma('journal_mode = WAL')
  conn.pragma('secure_delete = ON')
  conn
    .transaction(() => {
      const version = conn.pragma('user_version', { simple: true }) as number
      if (version > target) throw new Error('Database requires a newer FindChamba version')
      for (let i = version; i < target; i++) {
        conn.exec(readFileSync(join(process.cwd(), 'migrations', migrations[i]), 'utf8'))
        conn.pragma('user_version = ' + (i + 1))
      }
    })
    .immediate()
  return drizzle(conn)
}
export type DB = ReturnType<typeof openDatabase>

export function expire(db: DB, now = Date.now()) {
  db.$client
    .transaction(() => {
      db.$client.prepare('DELETE FROM page_cache WHERE expires_at<=?').run(now)
      db.$client
        .prepare(
          'UPDATE result_listing SET evidence=NULL WHERE evidence IS NOT NULL AND evidence_until<=?',
        )
        .run(now)
      db.$client
        .prepare(
          "UPDATE result_listing SET evidence=NULL WHERE listing_id IN (SELECT id FROM listing WHERE availability='active' AND expires_at<=?)",
        )
        .run(now)
      db.$client
        .prepare(
          "UPDATE listing SET availability='expired', facts=NULL, original_url=NULL WHERE availability='active' AND expires_at<=?",
        )
        .run(now)
    })
    .immediate()
}

const local = globalThis as typeof globalThis & { findchamba?: DB }
export function database() {
  if (!local.findchamba) {
    const path =
      process.env.FINDCHAMBA_DB ||
      join(homedir(), '.local', 'share', 'findchamba', 'findchamba.sqlite')
    const db = openDatabase(path)
    // One local server owns execution. Recover interruptions after process exit.
    db.$client
      .transaction(() => {
        db.$client.exec("UPDATE run_source SET status='cancelled' WHERE status='running'")
        db.$client
          .prepare(
            "UPDATE search_run SET outcome='cancelled', finished_at=max(started_at,?) WHERE outcome='running'",
          )
          .run(Date.now())
      })
      .immediate()
    expire(db)
    setInterval(() => expire(db), 30000).unref()
    local.findchamba = db
  }
  return local.findchamba
}
