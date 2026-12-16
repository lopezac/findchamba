import { randomUUID } from 'node:crypto'
import { existsSync, realpathSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, sep } from 'node:path'
import { keyProvider, keySchema, providers, type Provider } from './autofill'

const suffixes: Record<Provider, string> = { openai: '.openai-key', anthropic: '.anthropic-key' }
const names = Object.keys(providers) as Provider[]

// Keep credentials separate from profile snapshots and SQLite backups.
// Only one key is active: saving a key for one provider removes the other.
export function apiKey(databasePath: string) {
  const path = (provider: Provider) => databasePath + suffixes[provider]
  const directory = realpathSync(dirname(databasePath)) + sep
  if (directory.startsWith(realpathSync(process.cwd()) + sep)) {
    throw new Error('Use a database outside the checkout')
  }
  const provider = () => names.find((name) => existsSync(path(name))) ?? null
  return {
    provider,
    read() {
      const name = provider()
      return name && { provider: name, key: keySchema.parse(readFileSync(path(name), 'utf8')) }
    },
    remove: () => names.forEach((name) => rmSync(path(name), { force: true })),
    save(key: string) {
      const parsed = keySchema.parse(key)
      const target = keyProvider(parsed)
      const temp = path(target) + '.' + randomUUID()
      try {
        writeFileSync(temp, parsed, { mode: 0o600, flag: 'wx' })
        renameSync(temp, path(target))
      } finally {
        rmSync(temp, { force: true })
      }
      for (const name of names) if (name !== target) rmSync(path(name), { force: true })
      return target
    },
  }
}
