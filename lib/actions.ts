import { and, eq, isNull, sql } from 'drizzle-orm'
import type { DB } from './db'
import {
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
} from './model'
import { attempts, events, jobs, profiles, runs, searches, selections, sources } from './tables'

function requireRow<T>(value: T | undefined): T {
  if (!value) throw new InputError('Record no longer available')
  return value
}
export function settings(db: DB) {
  const row = db.select().from(profiles).get()
  return {
    profile: row ? { ...row.background, country: row.country } : emptyProfile,
    preferences: row ? readPreferences(row.preferences) : emptyPreferences,
    defaults: row ? criteriaSchema.parse(row.preferences) : defaults,
  }
}
function searchSettings(db: DB) {
  const { profile, preferences } = settings(db)
  if (!profile.country || !preferences.roles)
    throw new InputError('Set your country and target roles in Preferences first.')
  return { profile, preferences }
}
function saveProfile(db: DB, { country, ...background }: Profile, preferences: StoredPreferences) {
  const data = { country, background, preferences }
  db.insert(profiles)
    .values({ id: 1, ...data })
    .onConflictDoUpdate({ target: profiles.id, set: data })
    .run()
}
function start(db: DB, inputs: (Snapshot & { searchId?: number | null })[]) {
  if (!inputs.length) throw new InputError('Save a search first')
  const batch = crypto.randomUUID()
  const started = Date.now()
  for (const { searchId, ...input } of inputs) {
    if (!input.criteria.sources.length) throw new InputError('No failed sources to retry')
    const { id } = db.insert(runs).values({ batch, searchId, input, started }).returning().get()
    db.insert(sources)
      .values(input.criteria.sources.map((code) => ({ runId: id, providerId: providerId(code) })))
      .run()
  }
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
export type Reply = { batch?: string }
export function act(db: DB, c: Command): Reply {
  return db.$client
    .transaction((): Reply => {
      switch (c.type) {
        case 'profile':
          saveProfile(db, c.profile, { ...settings(db).defaults, ...c.preferences })
          break
        case 'save': {
          const { preferences } = searchSettings(db)
          db.update(profiles)
            .set({ preferences: { ...c.criteria, ...preferences } })
            .run()
          const data = { name: c.name, criteria: c.criteria }
          const row = c.id
            ? db.update(searches).set(data).where(eq(searches.id, c.id)).returning().get()
            : db.insert(searches).values(data).returning().get()
          const searchId = requireRow(row).id
          db.delete(selections).where(eq(selections.searchId, searchId)).run()
          db.insert(selections)
            .values(c.criteria.sources.map((code) => ({ searchId, providerId: providerId(code) })))
            .run()
          break
        }
        case 'adhoc': {
          const { profile, preferences } = searchSettings(db)
          const criteria = { ...c.criteria, ...preferences }
          db.update(profiles).set({ preferences: criteria }).run()
          return start(db, [{ name: 'Quick search', profile, criteria }])
        }
        case 'run': {
          const saved = db
            .select()
            .from(searches)
            .where(c.id ? eq(searches.id, c.id) : undefined)
            .orderBy(searches.id)
            .all()
          const { profile, preferences } = searchSettings(db)
          return start(
            db,
            saved.map(({ id, name, criteria }) => ({
              name,
              profile,
              searchId: id,
              criteria: { ...criteriaSchema.parse(criteria), ...preferences },
            })),
          )
        }
        case 'repeat': {
          const { input, searchId } = requireRow(
            db.select().from(runs).where(eq(runs.id, c.id)).get(),
          )
          if (c.failedOnly)
            input.criteria.sources = db
              .select()
              .from(sources)
              .where(and(eq(sources.runId, c.id), eq(sources.status, 'failed')))
              .all()
              .map((s) => codes[s.providerId - 1])
          return start(db, [{ ...input, searchId }])
        }
        case 'cancel':
          cancel(db, c.batch)
          break
        case 'review':
          db.update(jobs)
            .set({
              viewed: c.view ? sql`coalesce(${jobs.viewed},${Date.now()})` : undefined,
              dismissed: c.dismissed,
              notes: c.notes,
            })
            .where(eq(jobs.id, c.id))
            .run()
          break
        case 'event': {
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
            break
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
            .values({
              attempt: attempt.id,
              status: c.status,
              date: c.date,
              key: c.key,
              origin: 'web',
            })
            .run()
          break
        }
        case 'undo':
          db.update(events)
            .set({ undone: new Date().toISOString(), undoneBy: 'web' })
            .where(and(eq(events.id, c.id), isNull(events.undone)))
            .run()
          break
        case 'details':
          db.update(attempts)
            .set({ notes: c.notes, followUp: c.followUp })
            .where(eq(attempts.id, c.id))
            .run()
          break
      }
      return {}
    })
    .immediate()
}
