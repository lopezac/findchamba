import { createHash } from 'node:crypto'
import { existsSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs'
import Database from 'better-sqlite3'
import { DuckDBInstance } from '@duckdb/node-api'
import { expect, it, vi } from 'vitest'
import { temporary } from './helpers'
import { browse } from '../lib/browse'
import { detail, review } from '../lib/catalog'
import { downloadPath, openDatabase } from '../lib/db'
import { defaults } from '../lib/filters'
import { snapshotCodes } from '../lib/model'
import { manifestUrl, snapshotUrl } from '../lib/providers/stapply'
import { execute, progress, sources, start } from '../lib/runner'

async function fixture(file: string, rows: number, company?: string) {
  const path = file + '.fixture'
  const instance = await DuckDBInstance.create(':memory:')
  const conn = await instance.connect()
  try {
    await conn.run(`COPY (SELECT 'ashby:'||i AS global_id,'ashby' AS ats_type,
      'Junior Backend Engineer' AS title,${company ? `'${company}'` : "'Example '||i"} AS company,
      'https://example.org/jobs/'||i AS url,
      'https://example.org/apply/'||i||'?utm_source=original' AS apply_url,
      'LATAM' AS location,NULL::VARCHAR AS country_iso, 'TypeScript' AS description,
      TIMESTAMP '2026-03-02 11:00:00' AS posted_at, NULL::TIMESTAMP AS fetched_at,
      NULL::TIMESTAMP AS application_deadline,'remote' AS workplace_type,
      TRUE AS is_remote,FALSE AS is_stale,'FULL_TIME' AS employment_type,NULL::VARCHAR AS salary_summary
      FROM range(1, ${rows + 1}) t(i)) TO '${path.replaceAll("'", "''")}' (FORMAT PARQUET, COMPRESSION ZSTD)`)
    const bytes = readFileSync(path)
    unlinkSync(path)
    return {
      bytes,
      info: {
        rows,
        parquet: snapshotUrl('ashby'),
        parquet_size_bytes: bytes.length,
        parquet_sha256: createHash('sha256').update(bytes).digest('hex'),
      },
    }
  } finally {
    conn.closeSync()
    instance.closeSync()
  }
}

it('streams verified snapshots, reuses completed files and retires absences only on a complete import', async () => {
  const { db, file } = temporary()
  const first = await fixture(file, 2)
  const second = await fixture(file, 1, 'New Example 1')
  let data = first
  let info = first.info
  const request = vi.fn(async (url: RequestInfo | URL) => {
    if (String(url) === manifestUrl)
      return Response.json({ generated_at: '2026-03-03T00:00:00Z', by_ats: { ashby: info } })
    expect(String(url)).toBe(snapshotUrl('ashby'))
    return new Response(new Uint8Array(data.bytes))
  })
  const sync = async () => {
    await execute(db, start(db)!, request, [], ['ashby'])
    expect(existsSync(downloadPath(file))).toBe(false)
    return progress(db).run
  }
  browse(db, defaults, 0, 0)
  expect(await sync()).toMatchObject({ done: 1, failed: 0, partial: 0, interrupted: 0 })
  const query = () => browse(db, { ...defaults, country: 'AR', level: ['Junior'] }, 0, 0)
  expect(query().total).toBe(2)
  const original = detail(db, 1)!
  expect(original.sources[0]).toMatchObject({
    url: 'https://example.org/apply/1?utm_source=original',
    facts: {
      postingUrl: 'https://example.org/jobs/1',
      employer: 'Example 1',
      arrangement: 'Remote',
    },
  })
  await sync()
  expect(request).toHaveBeenCalledTimes(3)
  info = { ...second.info, parquet_sha256: '0'.repeat(64) }
  data = second
  expect(await sync()).toMatchObject({ failed: 1 })
  expect(query().total).toBe(2)
  info = { ...second.info, rows: 3 }
  expect(await sync()).toMatchObject({ failed: 1 })
  expect(query().total).toBe(2)
  info = second.info
  expect(await sync()).toMatchObject({ failed: 0 })
  expect(query().total).toBe(1)
  expect(query().items[0].employer).toBe('New Example 1')
  expect(detail(db, 1)?.discovered).toBe(original.discovered)
  expect(detail(db, 2)?.sources[0].active).toBe(false)
  expect(sources(db).find((s) => s.board === 'ashby')?.rows).toBe(1)
})

it('rejects untrusted URLs, isolates missing slices and cleans abandoned downloads on restart', async () => {
  const { db, file } = temporary()
  const request = vi.fn(async () =>
    Response.json({
      generated_at: '2026-03-03T00:00:00Z',
      by_ats: {
        ashby: {
          rows: 1,
          parquet: 'https://example.org/jobs.parquet',
          parquet_sha256: '0'.repeat(64),
          parquet_size_bytes: 12,
        },
      },
    }),
  )
  await execute(db, start(db)!, request, [], snapshotCodes)
  expect(request).toHaveBeenCalledTimes(1)
  expect(progress(db).run).toMatchObject({ done: 7, failed: 7 })
  start(db)
  db.$client.close()
  writeFileSync(downloadPath(file), 'partial')
  const reopened = openDatabase(file)
  try {
    expect(existsSync(downloadPath(file))).toBe(false)
    expect(progress(reopened).run?.interrupted).toBe(1)
  } finally {
    reopened.$client.close()
  }
})

it('upgrades a populated catalog and preserves discovery and review flags across the switch to snapshots', async () => {
  const { file } = temporary()
  const path = file + '.previous'
  const old = new Database(path)
  old.exec(readFileSync('migrations/001-catalog.sql', 'utf8'))
  old.exec(readFileSync('migrations/002-applied.sql', 'utf8'))
  old.exec(`PRAGMA user_version=2;
    INSERT INTO refresh(id,started,finished) VALUES(1,1,5);
    INSERT INTO job(id,vacancy,discovered) VALUES(23,'${createHash('sha256').update('https://example.org/jobs/1').digest('hex')}',2);
    INSERT INTO listing(board,source_key,job_id,url,facts,description,seen,refresh_id)
    VALUES('ashby:example','id:one',23,'https://example.org/jobs/1',
      '{"roles":["Backend"],"levels":[],"skills":[],"geo":{"codes":[],"limited":false,"local":[]}}','',2,1)`)
  old.close()
  const db = openDatabase(path)
  try {
    expect(browse(db, defaults, 0, 0).total).toBe(1)
    review(db, 23, 'dismiss')
    const { info, bytes } = await fixture(file, 1)
    await execute(
      db,
      start(db)!,
      async (url) =>
        String(url) === manifestUrl
          ? Response.json({ generated_at: '2026-03-03T00:00:00Z', by_ats: { ashby: info } })
          : new Response(new Uint8Array(bytes)),
      [],
      ['ashby'],
    )
    expect(progress(db).run?.failed).toBe(0)
    expect(browse(db, defaults, 0, 0)).toMatchObject({ hidden: 1, available: 1 })
    expect(detail(db, 23)).toMatchObject({
      discovered: 2,
      dismissed: true,
      sources: [
        { board: 'ashby:@stapply', active: true },
        { board: 'ashby:example', active: false },
      ],
    })
  } finally {
    db.$client.close()
  }
})

it('backfills employers and rechecks snapshots that previously skipped companies on upgrade', async () => {
  const { file } = temporary()
  const path = file + '.previous'
  const { info, bytes } = await fixture(file, 1, 'BairesDev')
  const old = new Database(path)
  for (const migration of ['001-catalog.sql', '002-applied.sql', '003-snapshots.sql'])
    old.exec(readFileSync('migrations/' + migration, 'utf8'))
  // Early v3 installations had a stricter checksum column than the current v3 migration.
  old.exec(`DROP TABLE snapshot;
    CREATE TABLE snapshot (
      provider TEXT PRIMARY KEY, checksum TEXT NOT NULL, generated INTEGER NOT NULL, rows INTEGER NOT NULL
    ) STRICT;
    PRAGMA user_version=3;
    INSERT INTO refresh(id,started,finished) VALUES(1,1,5);
    INSERT INTO job(id,discovered,opened,applied) VALUES(23,2,1,1);
    INSERT INTO listing(board,source_key,job_id,url,facts,description,seen,refresh_id)
    VALUES('hiringroom:example','id:one',23,'https://example.org/jobs/23',
      '{"employer":"Anyone.AI","roles":["Backend"],"levels":[],"skills":[],"geo":{}}','',2,1)`)
  old.prepare("INSERT INTO snapshot VALUES('ashby',?,1,1)").run(info.parquet_sha256)
  old.close()
  const db = openDatabase(path)
  try {
    expect(db.$client.prepare('SELECT * FROM snapshot').get()).toEqual({
      provider: 'ashby',
      checksum: null,
      generated: 1,
      rows: 1,
    })
    expect(browse(db, defaults, 0, 0)).toMatchObject({ total: 0, blacklisted: 1 })
    const filters = { ...defaults, showBlacklisted: true }
    expect(browse(db, filters, 0, 0).items).toMatchObject([
      { id: 23, opened: true, applied: true, discovered: 2 },
    ])
    expect(browse(db, { ...filters, hideApplied: true }, 0, 0)).toMatchObject({
      total: 0,
      applied: 1,
      blacklisted: 0,
    })
    await execute(
      db,
      start(db)!,
      async (url) =>
        String(url) === manifestUrl
          ? Response.json({ generated_at: '2026-03-03T00:00:00Z', by_ats: { ashby: info } })
          : new Response(new Uint8Array(bytes)),
      [],
      ['ashby'],
    )
    expect(progress(db).run?.failed).toBe(0)
    expect(browse(db, defaults, 0, 0)).toMatchObject({ total: 0, blacklisted: 2 })
    expect(browse(db, filters, 0, 0).items).toMatchObject([
      { employer: 'BairesDev' },
      { id: 23, employer: 'Anyone.AI', applied: true },
    ])
  } finally {
    db.$client.close()
  }
})
