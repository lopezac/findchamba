# Contributing to FindChamba

## Working conventions

- Read the [README](README.md) and check the relevant code and tests before making changes. Check the [migrations](migrations/) when changing persistence.
- Keep documentation lightweight. Update the README when setup, usage or verification changes. Confirm the license choice before adding a license.
- Use **FindChamba** in prose and `findchamba` in package and service names. Write repository content, code, comments, tests, workflow names, internal messages and commits in English.
- Use synthetic fixtures. Keep personal profiles, applications, CVs, databases, backups, tokens and private exports out of Git, logs and workflow definitions.
- Send a CV to OpenAI only on explicit request and never store it locally. Keep ChatGPT sign-in tokens on the server, outside SQLite, browser storage, logs and backups.
- Before adding a provider, check its current access terms. Document allowed use, attribution, original links, retention and request limits with the adapter. Keep live provider calls out of routine tests.

## Implementation conventions

- Keep one Next.js application and one npm package. Use typed server-side [adapters](lib/providers/README.md), Zod at input boundaries and Drizzle with versioned SQL migrations. Keep provider access on demand and test without live traffic.
- Manage career pages in [companies.json](sources/companies.json) through [companies.ts](lib/companies.ts). Follow the [source contribution guide](sources/README.md). Verify the public board and test changes. Keep Sources read-only and refresh only on demand.
- Merge listings only on reliable vacancy evidence. Keep original application links unchanged. Evaluate each listing independently and treat missing information as unknown.
- Record first discovery atomically with the first listing. Keep it independent of views and dismissal.
- Bound provider requests and reuse cached pages across searches. Keep every scanned posting, link, fact and match explanation in the local database without expiry. Only the request cache expires. Make unclassified and unrelated postings reviewable through the role filter.
- Keep FindChamba local and usable offline. Do not add a required external service, CLI, agent, automatic applications or scheduling. Review actual usage before prioritizing new providers, statistics, filters or Spanish UI support.
- Earlier research used the separate `job-radar` project. Preserve its MIT notice if reusing substantial code. Do not copy personal data.

## Local catalog

The Jobs app uses a separate [catalog schema](migrations/001-catalog.sql) in `~/.local/share/findchamba/catalog.sqlite` or the absolute `FINDCHAMBA_CATALOG_DB` override. Never open the previous database as the catalog. The Jobs app has no application tracking.

## Working with application records

The following instructions apply only to a separately requested update of a legacy installation. The migration files referenced here belong to that installation.

Only make requested changes to the user's local database. Keep every tracking action available in the web app. The tracking migration (`migrations/002-tracking.sql`) enforces status transitions, event dates and undo rules for both web and agent updates.

- Verify the database path and schema version before writing. Use a consistent local SQLite backup before bulk changes. Keep backups outside Git.
- Match the job and application attempt using reliable evidence. If several applications fit, leave them unchanged and ask the user to identify the right one. A lack of email is never evidence of rejection.
- Enable foreign keys, use a transaction and recheck the current record before writing. Record the event date, use `agent` as the origin and reuse the action key on retries. Use the documented undo operation for corrections. Preserve unrelated history.
- Verify the result after committing and report changed and unresolved records. Access email only through separately authorized tools. Keep mail contents and credentials out of the database and repository.

### Local database and backup

The default database is `~/.local/share/findchamba/findchamba.sqlite`. Check for an absolute `FINDCHAMBA_DB` override in the server environment. Open the existing file without creating a new one. Verify `PRAGMA database_list` and `PRAGMA user_version` before writing. This release uses **version 7** from discovery (`migrations/001-discovery.sql`), tracking (`migrations/002-tracking.sql`), applied-only tracking (`migrations/003-applied-only.sql`), more sources (`migrations/004-sources.sql`), default career pages (`migrations/005-career-defaults.sql`), HiringRoom (`migrations/006-hiringroom.sql`) and kept postings (`migrations/007-keep-postings.sql`). Stop if the path or version differs from the intended installation.

For a consistent backup including committed WAL data, run this from the repository root after `npm ci`. It uses the installed SQLite driver and a new private destination under your home directory. Verify the source path first. Keep backups outside Git and remove copies you no longer need.

```sh
node --input-type=module <<'JS'
import Database from 'better-sqlite3'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { mkdtempSync } from 'node:fs'

const path = process.env.FINDCHAMBA_DB || join(homedir(), '.local/share/findchamba/findchamba.sqlite')
const db = new Database(path, { readonly: true, fileMustExist: true })
if (db.pragma('user_version', { simple: true }) !== 7) throw Error('Unexpected schema')
const dest = join(mkdtempSync(join(homedir(), 'findchamba-backup-')), 'findchamba.sqlite')
await db.backup(dest)
db.close()
const copy = new Database(dest, { readonly: true })
if (copy.pragma('integrity_check', { simple: true }) !== 'ok' ||
    copy.pragma('foreign_key_check').length) throw Error('Backup check failed')
copy.close()
console.log(dest)
JS
```

### Direct write examples

Enable `PRAGMA foreign_keys=ON` before `BEGIN IMMEDIATE`. Inspect `application_state` for the matched job and attempt. Bind the named parameters below using the verified IDs, the expected latest event ID, a stable UUID for each new action and a local calendar date in YYYY-MM-DD format. Run only the requested example inside the transaction. Check affected rows and the resulting state before `COMMIT`. On error or unexpected state, `ROLLBACK`. Recheck after commit. An exact replay is a no-op. Verify an existing action key belongs to the intended attempt before treating a no-op as success.

Start a new attempt only after checking for an existing one. The deferred reference requires both statements to commit together. Bind `status` to Applied.

```sql
INSERT INTO application(job_id,first_key)
VALUES (:job,:key) ON CONFLICT(first_key) DO NOTHING;
INSERT INTO application_event(application_id,action_key,occurred_on,status,origin)
SELECT id,:key,:date,:status,'agent' FROM application
WHERE job_id=:job AND first_key=:key;
```

Append a status event to an existing attempt. For an untracked attempt, bind a null latest event ID.

```sql
INSERT INTO application_event(application_id,action_key,occurred_on,status,origin)
SELECT id,:key,:date,:status,'agent' FROM application_state
WHERE id=:attempt AND job_id=:job AND latest_id IS :latest;
```

Undo the latest active event. Keep the original event and its origin intact.

```sql
UPDATE application_event
SET undone_at=strftime('%Y-%m-%dT%H:%M:%fZ','now'), undone_by='agent'
WHERE id=:latest AND application_id=:attempt AND undone_at IS NULL
AND EXISTS (SELECT 1 FROM application_state
            WHERE id=:attempt AND job_id=:job AND latest_id=:latest);
```

Read `application_state.status` and `applied_on` for the current outcome and submission date. For requested follow-up changes, update only `application.follow_up_on` for that job and attempt. A null follow-up clears it. Attempts from earlier versions may still be Pending. Their next status is Applied.

## Verification

For documentation changes, check relative links and run `git diff --check` for tracked changes or `git diff --cached --check` for staged changes. Review new files as well.

Keep tests few and limited to what FindChamba must get right: provider adapters, search runs (request bounds, caching and failed sources), matching and upgrades of populated databases. Use fixed provider responses and real temporary SQLite databases. Do not add browser tests, or tests for the UI, settings, CV autofill or application tracking, unless the user asks. Update the README when the checks change.
