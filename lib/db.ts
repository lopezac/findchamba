import Database from 'better-sqlite3'
import { drizzle } from 'drizzle-orm/better-sqlite3'
import { mkdirSync, readFileSync, rmSync } from 'node:fs'
import { dirname, join, isAbsolute } from 'node:path'
import { homedir } from 'node:os'
import { careerCodes } from './model'

export const downloadPath = (catalog: string) => catalog + '.stapply.parquet.part'
const migrations = ['001-catalog.sql', '002-applied.sql', '003-snapshots.sql']
export function openDatabase(path: string) {
  if (!isAbsolute(path)) throw Error('Use an absolute path for FINDCHAMBA_CATALOG_DB')
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 })
  const conn = new Database(path)
  try {
    const version = conn.pragma('user_version', { simple: true }) as number
    const app = conn.pragma('application_id', { simple: true })
    if (
      version > migrations.length ||
      (version
        ? app !== 0x46434a42
        : app !== 0 || conn.prepare('SELECT 1 FROM sqlite_master LIMIT 1').get())
    )
      throw Error('Expected a new or compatible FindChamba job catalog')
    conn.pragma('foreign_keys=ON')
    conn.pragma('journal_mode=WAL')
    conn
      .transaction(() => {
        for (let i = version; i < migrations.length; i++) {
          conn.exec(readFileSync(join(process.cwd(), 'migrations', migrations[i]), 'utf8'))
          conn.pragma('user_version=' + (i + 1))
        }
        for (const code of [...careerCodes, 'stapply'])
          conn.prepare('INSERT OR IGNORE INTO provider(code) VALUES (?)').run(code)
        conn
          .prepare(
            'UPDATE refresh SET activity=NULL,interrupted=1,finished=? WHERE finished IS NULL',
          )
          .run(Date.now())
        conn.prepare('DELETE FROM page_cache WHERE expires<=?').run(Date.now())
      })
      .immediate()
    // A killed server may leave its one in-flight download behind.
    rmSync(downloadPath(path), { force: true })
    return drizzle(conn)
  } catch (error) {
    conn.close()
    throw error
  }
}
export type DB = ReturnType<typeof openDatabase>
const local = globalThis as typeof globalThis & { findchambaCatalog?: DB }
export function database() {
  return (local.findchambaCatalog ??= openDatabase(
    process.env.FINDCHAMBA_CATALOG_DB || join(homedir(), '.local/share/findchamba/catalog.sqlite'),
  ))
}
