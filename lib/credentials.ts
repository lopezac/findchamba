import { randomUUID } from 'node:crypto'
import { realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, sep } from 'node:path'

// Credentials live beside the database, outside the checkout, SQLite and backups.
export function credentialPath(databasePath: string, suffix: string) {
  const directory = realpathSync(dirname(databasePath)) + sep
  if (directory.startsWith(realpathSync(process.cwd()) + sep)) {
    throw new Error('Use a database outside the checkout')
  }
  return databasePath + suffix
}

// Replace the file atomically with owner-only permissions.
export function writePrivate(path: string, text: string) {
  const temp = path + '.' + randomUUID()
  try {
    writeFileSync(temp, text, { mode: 0o600, flag: 'wx' })
    renameSync(temp, path)
  } finally {
    rmSync(temp, { force: true })
  }
}
