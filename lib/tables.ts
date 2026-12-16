import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core'
import type {
  Evidence,
  Facts,
  Outcome,
  PostingDetails,
  Profile,
  Snapshot,
  Status,
  StoredPreferences,
} from './model'

const pk = () => integer().primaryKey()
const ref = (key: string) => integer(key).notNull()
const flag = (key: string) => integer(key, { mode: 'boolean' }).notNull().default(false)
export const profiles = sqliteTable('profile', {
  id: pk(),
  country: text().notNull(),
  background: text({ mode: 'json' }).$type<Omit<Profile, 'country'>>().notNull(),
  preferences: text({ mode: 'json' }).$type<StoredPreferences>().notNull(),
})
// saved_search and search_source stay in the schema for runs started from saved searches.
export const runs = sqliteTable('search_run', {
  id: pk(),
  batch: text().notNull(),
  searchId: integer('search_id'),
  input: text('input_snapshot', { mode: 'json' }).$type<Snapshot>().notNull(),
  started: ref('started_at'),
  finished: integer('finished_at'),
  outcome: text().notNull().default('running'),
})
export const sources = sqliteTable('run_source', {
  runId: ref('run_id'),
  providerId: ref('provider_id'),
  status: text().notNull().default('running'),
  scanned: integer().notNull().default(0),
  error: text(),
  retry: integer('retry_after'),
})
export const jobs = sqliteTable('job', {
  id: pk(),
  vacancy: text('vacancy_key'),
  title: text(),
  employer: text(),
  manualUrl: text('manual_url'),
  discovered: integer('discovered_at'),
  viewed: integer('viewed_at'),
  dismissed: flag('dismissed'),
})
export const listings = sqliteTable('listing', {
  id: pk(),
  jobId: ref('job_id'),
  providerId: ref('provider_id'),
  key: text('source_key').notNull(),
  url: text('original_url'),
  facts: text({ mode: 'json' }).$type<Facts>(),
  seen: ref('last_seen_at'),
})
export const results = sqliteTable('result', {
  runId: ref('run_id'),
  jobId: ref('job_id'),
  fresh: flag('was_new'),
})
export const support = sqliteTable('result_listing', {
  runId: ref('run_id'),
  jobId: ref('job_id'),
  listingId: ref('listing_id'),
  providerId: ref('provider_id'),
  evidence: text({ mode: 'json' }).$type<Evidence>(),
})
// Every scanned posting, once per source, and each search's outcome for it.
export const postings = sqliteTable('posting', {
  id: pk(),
  providerId: ref('provider_id'),
  key: text('source_key').notNull(),
  url: text().notNull(),
  title: text().notNull(),
  employer: text().notNull(),
  details: text({ mode: 'json' }).$type<PostingDetails>().notNull(),
  firstSeen: ref('first_seen_at'),
  lastSeen: ref('last_seen_at'),
})
export const observations = sqliteTable('observation', {
  runId: ref('run_id'),
  postingId: ref('posting_id'),
  outcome: text().$type<Outcome>().notNull(),
  detail: text(),
})
export const attempts = sqliteTable('application', {
  id: pk(),
  jobId: ref('job_id'),
  key: text('first_key').notNull(),
  followUp: text('follow_up_on'),
})
export const events = sqliteTable('application_event', {
  id: pk(),
  attempt: ref('application_id'),
  key: text('action_key').notNull(),
  date: text('occurred_on').notNull(),
  status: text().$type<Status>().notNull(),
  origin: text().notNull(),
  undone: text('undone_at'),
  undoneBy: text('undone_by'),
})
