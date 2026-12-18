import { eq, sql } from 'drizzle-orm'
import { sqliteTable, text } from 'drizzle-orm/sqlite-core'
import { z } from 'zod'
import type { DB } from './db'
import { employerKey } from './model'

const companies = sqliteTable('blacklist', {
  key: text().primaryKey(),
  name: text().notNull(),
  reason: text().notNull(),
})
const name = z
  .string()
  .trim()
  .max(500)
  .refine((value) => !!employerKey(value))
const reason = z.string().trim().max(500)
export const blacklistChange = z.discriminatedUnion('action', [
  z.object({ action: z.literal('save'), name, reason }),
  z.object({ action: z.literal('rename'), name, newName: name }),
  z.object({ action: z.literal('reason'), name, reason }),
  z.object({ action: z.literal('remove'), name }),
])
export type BlacklistChange = z.infer<typeof blacklistChange>

export function blacklist(db: DB) {
  return db
    .select()
    .from(companies)
    .orderBy(sql`${companies.name} COLLATE NOCASE`)
    .all()
}

export function changeBlacklist(db: DB, change: BlacklistChange) {
  const key = employerKey(change.name)
  if (change.action === 'rename') {
    // A colliding employer key must leave both companies and their reasons intact.
    const result = db.run(sql`
      UPDATE OR IGNORE blacklist
      SET key = ${employerKey(change.newName)}, name = ${change.newName}
      WHERE key = ${key}
    `)
    return result.changes === 1
  }
  if (change.action === 'reason') {
    return (
      db.update(companies).set({ reason: change.reason }).where(eq(companies.key, key)).run()
        .changes === 1
    )
  }
  if (change.action === 'remove') {
    db.delete(companies).where(eq(companies.key, key)).run()
  } else {
    db.insert(companies)
      .values({ key, name: change.name, reason: change.reason })
      .onConflictDoUpdate({ target: companies.key, set: { reason: change.reason } })
      .run()
  }
  return true
}
