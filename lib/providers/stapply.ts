import { createHash } from 'node:crypto'
import { createWriteStream } from 'node:fs'
import { rm } from 'node:fs/promises'
import { pipeline } from 'node:stream/promises'
import { setImmediate as yieldToServer } from 'node:timers/promises'
import { z } from 'zod'
import { writeBatch, type Listing } from '../catalog'
import { companies } from '../companies'
import { downloadPath, type DB } from '../db'
import {
  boardKey,
  InputError,
  isBlocked,
  link,
  snapshotBoard,
  snapshotPlatforms,
  type Posting,
  type SnapshotCode,
} from '../model'
import { arrangementIn, clean, date, description, unique, value, words } from './shared'

const base = 'https://storage.stapply.ai/jobs/v1/'
export const manifestUrl = base + 'manifest.json'
export const snapshotUrl = (code: SnapshotCode) => base + code + '/jobs.parquet'
const manifest = z.object({
  generated_at: date.pipe(z.number().positive()),
  stale_sources: z.record(z.string(), z.unknown()).default({}),
  by_ats: z.record(z.string(), z.unknown()),
})
const fileInfo = z.object({
  parquet: link,
  parquet_sha256: z.string().regex(/^[a-f0-9]{64}$/),
  parquet_size_bytes: z
    .int()
    .positive()
    .max(512 * 1024 * 1024),
  rows: z.int().positive().max(1_000_000),
})
type FileInfo = z.infer<typeof fileInfo>
const posting = z.object({
  global_id: value,
  ats_type: value,
  title: value,
  company: value,
  url: link,
  apply_url: link.nullish(),
  location: description,
  country_iso: description,
  description,
  posted_at: date,
  fetched_at: date,
  application_deadline: date,
  workplace_type: description,
  is_remote: z.boolean().nullish(),
  is_stale: z.boolean().nullish(),
  employment_type: description,
  salary_summary: description,
})

async function* snapshotRows(path: string, rows: number) {
  const { DuckDBInstance } = await import('@duckdb/node-api')
  const instance = await DuckDBInstance.create(':memory:', {
    threads: '2',
    memory_limit: '256MB',
    temp_directory: '',
    autoinstall_known_extensions: 'false',
  })
  try {
    const conn = await instance.connect()
    try {
      const count = await conn.runAndReadAll('SELECT count(*) FROM read_parquet(?)', [path])
      if (Number(count.getRows()[0][0]) !== rows)
        throw new InputError('Unexpected snapshot row count')
      const result = await conn.stream(
        `
        SELECT global_id,ats_type,title,company,url,apply_url,location,country_iso,description,
          posted_at::VARCHAR AS posted_at, fetched_at::VARCHAR AS fetched_at,
          application_deadline::VARCHAR AS application_deadline,
          workplace_type,is_remote,is_stale,employment_type,salary_summary
        FROM read_parquet(?)`,
        [path],
      )
      try {
        for await (const chunk of result.yieldRowObjects()) yield* chunk
      } finally {
        result.closeSync()
      }
    } finally {
      conn.closeSync()
    }
  } finally {
    instance.closeSync()
  }
}

function parsePosting(row: z.infer<typeof posting>): Posting {
  return {
    key: row.global_id,
    title: clean(row.title),
    employer: clean(row.company),
    url: row.apply_url ?? row.url,
    postingUrl: row.url,
    location: unique([row.location, row.country_iso]),
    arrangement:
      arrangementIn(row.workplace_type?.replaceAll('_', '-')) ??
      (row.is_remote ? 'Remote' : arrangementIn(row.location)),
    terms: unique([words(row.employment_type), row.salary_summary]).join(' · '),
    posted: row.posted_at,
    expires: row.application_deadline,
    description: clean(row.description),
  }
}

async function* chunksOf(body: ReadableStream<Uint8Array>) {
  const reader = body.getReader()
  try {
    while (true) {
      const part = await reader.read()
      if (part.done) return
      yield part.value
    }
  } finally {
    await reader.cancel()
  }
}

export async function syncSnapshots(
  db: DB,
  run: number,
  request: typeof fetch,
  codes: SnapshotCode[],
) {
  const conn = db.$client
  const path = downloadPath(conn.name)
  const activity = conn.prepare('UPDATE refresh SET activity=? WHERE id=?')
  const report = (message: string) => activity.run(message, run)
  const status =
    conn.prepare(`INSERT INTO board_status VALUES (?,?,?,?,?) ON CONFLICT(board) DO UPDATE SET
    refresh_id=excluded.refresh_id,checked=coalesce(excluded.checked,board_status.checked),
    error=excluded.error,partial=excluded.partial`)
  async function responseFor(url: string, timeout: number) {
    const retry = conn
      .prepare("SELECT retry_after FROM provider WHERE code='stapply'")
      .pluck()
      .get() as number
    if (retry > Date.now()) throw new InputError('Stapply rate limit reached')
    const response = await request(new URL(url), {
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(timeout),
    })
    if (!response.ok || !response.body) {
      const retryAfter = response.headers.get('Retry-After')
      if (response.status === 429 || retryAfter) {
        const until =
          retryAfter && /^\d+$/.test(retryAfter)
            ? Date.now() + Number(retryAfter) * 1000
            : Date.parse(retryAfter ?? '')
        conn
          .prepare("UPDATE provider SET retry_after=? WHERE code='stapply'")
          .run(Math.max(Date.now() + 1000, until || Date.now() + 60000))
      }
      await response.body?.cancel()
      throw new InputError('Stapply returned HTTP ' + response.status)
    }
    return chunksOf(response.body)
  }

  async function loadManifest() {
    report('Checking Stapply snapshots')
    const chunks: Uint8Array[] = []
    let bytes = 0
    for await (const chunk of await responseFor(manifestUrl, 20_000)) {
      bytes += chunk.length
      if (bytes > 4 * 1024 * 1024) throw new InputError('Manifest too large')
      chunks.push(chunk)
    }
    return manifest.parse(JSON.parse(Buffer.concat(chunks).toString('utf8')))
  }

  async function download(name: string, file: FileInfo) {
    report('Downloading ' + name)
    const body = await responseFor(file.parquet, 10 * 60_000)
    const hash = createHash('sha256')
    const size = file.parquet_size_bytes
    let bytes = 0,
      last = 0
    await pipeline(
      body,
      async function* (chunks: AsyncIterable<Uint8Array>) {
        for await (const chunk of chunks) {
          bytes += chunk.length
          if (bytes > size) throw new InputError('Snapshot exceeds declared size')
          hash.update(chunk)
          if (Date.now() - last > 500) {
            report(
              `Downloading ${name} · ${Math.floor(bytes / 1e6)} of ${Math.ceil(size / 1e6)} MB`,
            )
            last = Date.now()
          }
          yield chunk
        }
      },
      createWriteStream(path, { flags: 'wx', mode: 0o600 }),
    )
    if (bytes !== size || hash.digest('hex') !== file.parquet_sha256)
      throw new InputError('Snapshot size or checksum mismatch')
  }

  const data = await loadManifest().catch(() => null)
  for (const code of codes) {
    const board = snapshotBoard(code)
    const name = snapshotPlatforms[code]
    try {
      if (!data) throw new InputError('Could not read the Stapply manifest')
      if (Object.hasOwn(data.stale_sources, code))
        throw new InputError('Stapply reports an outdated snapshot')
      const file = fileInfo.parse(data.by_ats[code])
      if (file.parquet !== snapshotUrl(code)) throw new InputError('Unexpected snapshot address')
      const previous = conn
        .prepare('SELECT checksum,generated FROM snapshot WHERE provider=?')
        .get(code) as { checksum: string | null; generated: number } | undefined
      if (previous && previous.generated > data.generated_at)
        throw new InputError('Outdated snapshot')
      if (previous?.checksum === file.parquet_sha256) {
        status.run(board, run, previous.generated, null, 0)
        continue
      }
      try {
        await download(name, file)
        report('Importing ' + name)
        await importSnapshot(db, run, code, file, data.generated_at, report)
      } finally {
        await rm(path, { force: true })
      }
    } catch (error) {
      status.run(
        board,
        run,
        null,
        error instanceof InputError
          ? error.message
          : error instanceof Error && error.name === 'TimeoutError'
            ? 'Stapply request timed out'
            : 'Could not load Stapply snapshot',
        0,
      )
    }
  }
  activity.run(null, run)
}

async function importSnapshot(
  db: DB,
  run: number,
  code: SnapshotCode,
  file: FileInfo,
  generated: number,
  report: (message: string) => void,
) {
  const board = snapshotBoard(code)
  const conn = db.$client
  const current = conn
    .prepare('SELECT source_key,fingerprint FROM listing WHERE board=? AND active=1')
    .raw()
    .iterate(board) as Iterable<[string, string]>
  const missing = new Map(current)
  let count = 0,
    invalid = 0,
    accepted = 0
  let batch: Listing[] = []
  // Once a new batch is committed, replaying the previous file must also read
  // its rows, even if the new import was interrupted before completion.
  let started = false
  function flush() {
    if (!batch.length) return
    if (!started) {
      conn.prepare('UPDATE snapshot SET checksum=NULL WHERE provider=?').run(code)
      started = true
    }
    writeBatch(db, run, board, batch)
    batch = []
  }
  let last = Date.now()
  for await (const raw of snapshotRows(downloadPath(conn.name), file.rows)) {
    count++
    if (count % 100 === 0) {
      if (Date.now() - last > 500) {
        report(
          `Importing ${snapshotPlatforms[code]} · ${count.toLocaleString('en')} of ${file.rows.toLocaleString('en')}`,
        )
        last = Date.now()
      }
      await yieldToServer()
    }
    const row = posting.safeParse(raw).data
    if (!row || row.ats_type !== code) {
      invalid++
      continue
    }
    if (isBlocked(row.company) || isBlocked(row.url) || isBlocked(row.apply_url ?? '')) continue
    const key = 'id:' + row.global_id
    if (row.is_stale) {
      // A failed upstream board check cannot establish withdrawal.
      missing.delete(key)
      continue
    }
    accepted++
    const post = parsePosting(row)
    const fingerprint = createHash('sha256').update(JSON.stringify(post)).digest('base64')
    const previous = missing.get(key)
    missing.delete(key)
    if (previous === fingerprint) continue
    batch.push({ post, seen: row.fetched_at ?? generated, fingerprint })
    if (batch.length >= 50) flush()
  }
  if (count !== file.rows || !accepted) throw new InputError('Incomplete or empty snapshot')
  flush()
  conn
    .transaction(() => {
      if (!invalid) {
        const retire = conn.prepare('UPDATE listing SET active=0 WHERE board=? AND source_key=?')
        for (const key of missing.keys()) retire.run(board, key)
        // After a complete first import, retire listings from superseded direct boards.
        conn
          .prepare(
            `UPDATE listing SET active=0 WHERE active=1 AND board GLOB ? AND board<>?
          AND board NOT IN (SELECT value FROM json_each(?))`,
          )
          .run(code + ':*', board, JSON.stringify(companies.map(boardKey)))
        conn
          .prepare('INSERT OR REPLACE INTO snapshot VALUES(?,?,?,?)')
          .run(code, file.parquet_sha256, generated, count)
      }
      conn
        .prepare('INSERT OR REPLACE INTO board_status VALUES(?,?,?,NULL,?)')
        .run(board, run, generated, Number(invalid > 0))
    })
    .immediate()
}
