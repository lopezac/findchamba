import { and, eq, isNull, sql } from 'drizzle-orm'
import type { DB } from './db'
import { promote } from './catalog'
import { companyLinks } from './companies'
import {
  activeSources,
  type Command,
  type StoredPreferences,
  type Profile,
  criteriaSchema,
  emptyPreferences,
  readPreferences,
  type Snapshot,
  defaults,
  emptyProfile,
  providerId,
  codes,
  InputError,
  rangeMessage,
  validRange,
} from './model'
import { attempts, events, jobs, profiles, runs, sources } from './tables'

function requireRow<T>(value: T | undefined): T {
  if (!value) throw new InputError('Record no longer available')
  return value
}
export function settings(db: DB) {
  const row = db.select().from(profiles).get()
  const preferences = row ? readPreferences(row.preferences) : { ...emptyPreferences }
  return {
    profile: row ? { ...row.background, country: row.country } : emptyProfile,
    preferences,
    defaults: row ? criteriaSchema.parse(row.preferences) : defaults,
  }
}
function searchProfile(db: DB) {
  const { profile } = settings(db)
  if (!profile.country) throw new InputError('Add your country in Settings first.')
  return profile
}
function saveProfile(db: DB, { country, ...background }: Profile, preferences: StoredPreferences) {
  const data = { country, background, preferences }
  db.insert(profiles)
    .values({ id: 1, ...data })
    .onConflictDoUpdate({ target: profiles.id, set: data })
    .run()
}
// A retry keeps the link to a saved search from before saved searches were removed.
// The input keeps the selected sources. Only those with something to search run.
function start(db: DB, { searchId, ...input }: Snapshot & { searchId?: number | null }) {
  const selected = activeSources(input.criteria)
  if (!selected.length) throw new InputError('No failed sources to retry')
  const batch = crypto.randomUUID()
  const { id } = db
    .insert(runs)
    .values({ batch, searchId, input, started: Date.now() })
    .returning()
    .get()
  db.insert(sources)
    .values(selected.map((code) => ({ runId: id, providerId: providerId(code) })))
    .run()
  return { batch }
}
export function cancel(db: DB, batch: string) {
  db.$client
    .transaction(() => {
      db.$client
        .prepare(
          "UPDATE run_source SET status='cancelled' WHERE status='running' AND run_id IN (SELECT id FROM search_run WHERE batch=?)",
        )
        .run(batch)
      db.$client
        .prepare(
          "UPDATE search_run SET outcome='cancelled',finished_at=max(started_at,?) WHERE batch=? AND outcome='running'",
        )
        .run(Date.now(), batch)
    })
    .immediate()
}
type Event = Omit<Extract<Command, { type: 'event' }>, 'type'>
function record(db: DB, c: Event) {
  const prior = db.select().from(events).where(eq(events.key, c.key)).get()
  if (prior) {
    if (
      prior.status !== c.status ||
      prior.date !== c.date ||
      prior.origin !== 'web' ||
      (c.attempt && prior.attempt !== c.attempt)
    )
      throw new InputError('Action key already used')
    requireRow(
      db
        .select()
        .from(attempts)
        .where(and(eq(attempts.id, prior.attempt), eq(attempts.jobId, c.job)))
        .get(),
    )
    return
  }
  const attempt = c.attempt
    ? requireRow(
        db
          .select()
          .from(attempts)
          .where(and(eq(attempts.id, c.attempt), eq(attempts.jobId, c.job)))
          .get(),
      )
    : db.insert(attempts).values({ jobId: c.job, key: c.key }).returning().get()
  db.insert(events)
    .values({ attempt: attempt.id, status: c.status, date: c.date, key: c.key, origin: 'web' })
    .run()
}
export type Reply = { batch?: string }
export function act(db: DB, c: Command): Reply {
  return db.$client
    .transaction((): Reply => {
      switch (c.type) {
        case 'profile': {
          const current = settings(db)
          saveProfile(db, c.profile, { ...current.defaults, ...current.preferences })
          break
        }
        case 'adhoc': {
          const profile = searchProfile(db)
          const { criteria } = c
          if (!validRange(profile.years, criteria)) throw new InputError(rangeMessage)
          // Blank technologies use the profile skills. The run keeps the ones it used.
          const technologies = criteria.technologies.trim() || profile.skills
          if (!criteria.roles.trim() && !technologies.trim())
            throw new InputError(
              'Enter target roles or technologies, or add skills to your profile',
            )
          db.update(profiles).set({ preferences: criteria }).run()
          const careerPages = companyLinks(criteria.sources)
          const sources = activeSources({ ...criteria, careerPages })
          return start(db, {
            name: 'Quick search',
            profile,
            criteria: { ...criteria, technologies, sources, careerPages },
          })
        }
        case 'retry': {
          const { input, searchId } = requireRow(
            db.select().from(runs).where(eq(runs.id, c.id)).get(),
          )
          input.criteria.sources = db
            .select()
            .from(sources)
            .where(and(eq(sources.runId, c.id), eq(sources.status, 'failed')))
            .all()
            .map((s) => codes[s.providerId - 1])
          return start(db, { ...input, searchId })
        }
        case 'cancel':
          cancel(db, c.batch)
          break
        case 'review':
          db.update(jobs)
            .set({
              viewed: c.view ? sql`coalesce(${jobs.viewed},${Date.now()})` : undefined,
              dismissed: c.dismissed,
            })
            .where(eq(jobs.id, c.id))
            .run()
          break
        case 'event':
          record(db, c)
          break
        case 'track': {
          const job = promote(db, c.posting)
          const replay = db.select().from(events).where(eq(events.key, c.key)).get()
          if (!replay && db.select().from(attempts).where(eq(attempts.jobId, job)).get())
            throw new InputError('This job is already in Applications')
          record(db, { job, key: c.key, date: c.date, status: 'Applied' })
          break
        }
        case 'undo':
          db.update(events)
            .set({ undone: new Date().toISOString(), undoneBy: 'web' })
            .where(and(eq(events.id, c.id), isNull(events.undone)))
            .run()
          break
        case 'details':
          db.update(attempts).set({ followUp: c.followUp }).where(eq(attempts.id, c.id)).run()
          break
      }
      return {}
    })
    .immediate()
}
