import { expect, it } from 'vitest'
import { migrations, openDatabase } from '../lib/db'
import { jobs } from '../lib/tables'
import { workspace } from '../lib/workspace'
import { temporary } from './helpers'

it('upgrades a populated version 1 database to the latest schema', () => {
  const { db, file } = temporary(1)
  db.insert(jobs).values({ discovered: 1 }).run()
  db.$client.close()
  const upgraded = openDatabase(file)
  const sql = upgraded.$client
  try {
    expect(sql.pragma('user_version', { simple: true })).toBe(migrations.length)
    expect(sql.pragma('foreign_key_check')).toEqual([])
    expect(workspace(upgraded).jobs).toHaveLength(1)
  } finally {
    sql.close()
  }
})
