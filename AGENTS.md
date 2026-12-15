# Contributing to FindChamba

## Before making changes

- Read the [README](README.md), including the delivery and verification summary. Check the current files and the requested scope before adding dependencies or schema.
- Use the [user stories](docs/user-stories.md) for behavior and [requirements](docs/requirements.md) for cross-cutting rules. Use the [glossary](docs/glossary.md) consistently. Check the [domain](docs/domain-model.md) and [data](docs/er-model.md) models when changing identity, history or persistence.
- Keep [backlog candidates](docs/backlog.md) separate from the product specification. Confirm the license choice before adding a license.

## Working conventions

- Use **FindChamba** in prose and `findchamba` in package and service names. Write repository content, code, comments, tests, workflow names, internal messages and commits in English.
- Describe the complete product in `docs/`. Keep the delivery summary in the README. Retired IDs BR-007, US-011 and US-012 remain reserved.
- Keep IDs stable. Use `US-001`, `NFR-001`, `BR-001` and `BL-001` as the respective formats. Keep acceptance criteria with their story. Link to shared rules instead of copying them.
- Use synthetic fixtures. Keep personal profiles, applications, CVs, databases, backups, tokens and private exports out of Git, logs and workflow definitions.
- Before adding a provider, check its current access terms. Document allowed use, attribution, original links, retention and request limits with the adapter. Keep live provider calls out of routine tests.

## Implementation conventions

- Keep one Next.js application and one npm package. Use typed server-side [adapters](lib/providers/README.md), Zod at input boundaries and Drizzle with versioned SQL migrations. Keep provider access on demand and test without live traffic.
- Keep identity, discovery, viewing and tracking separate. Store original application links unchanged. Reuse cached pages across searches, bound requests and purge expired copies including explanations.
- Keep FindChamba local and usable offline. Do not add a required external service, CLI, agent, automatic applications or scheduling. Review actual usage before prioritizing new providers, statistics, filters or Spanish UI support.
- Earlier research used the separate `job-radar` project. Preserve its MIT notice if reusing substantial code. Do not copy personal data or its Remote Rocketship scraper.

## Working with application records

When working with an existing installation, follow the installed migrations and [logical data model](docs/er-model.md) for the user's local SQLite database. Only make changes the user requested. All supported tracking actions must work in the web app under the same [application rules](docs/domain-model.md#application-lifecycle).

- Verify the database path and schema version before writing. Use a consistent local SQLite backup before bulk changes. Keep backups outside Git.
- Match the job and application attempt using reliable evidence. If several applications fit, leave them unchanged and ask the user to identify the right one. A lack of email is never evidence of rejection.
- Enable foreign keys, use a transaction and recheck the current record before writing. Record the event date, use `agent` as the origin and reuse the action key on retries. Use the documented undo operation for corrections. Preserve unrelated history and personal notes.
- Verify the result after committing and report changed and unresolved records. Access email only through separately authorized tools. Keep mail contents and credentials out of the database and repository.

### Local database and backup

The default database is `~/.local/share/findchamba/findchamba.sqlite`. Check for an absolute `FINDCHAMBA_DB` override in the server environment. Open the existing file without creating a new one. Verify `PRAGMA database_list` and `PRAGMA user_version` before writing. This release uses **version 2** from [discovery](migrations/001-discovery.sql) and [tracking](migrations/002-tracking.sql). Stop if the path or version differs from the intended installation.

For a consistent backup including committed WAL data, run this from the repository root after `npm ci`. It uses the installed SQLite driver and a new private destination under your home directory. Verify the source path first. Keep backups outside Git and remove outdated copies according to the [provider retention rules](lib/providers/README.md).

```sh
node --input-type=module <<'JS'
import Database from 'better-sqlite3'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { mkdtempSync } from 'node:fs'

const path = process.env.FINDCHAMBA_DB || join(homedir(), '.local/share/findchamba/findchamba.sqlite')
const db = new Database(path, { readonly: true, fileMustExist: true })
if (db.pragma('user_version', { simple: true }) !== 2) throw Error('Unexpected schema')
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

Start a new attempt only after checking for an existing one. The deferred reference requires both statements to commit together. Bind `status` to Pending or Applied.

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

Read `application_state.status` and `applied_on` for the current outcome and submission date. For requested note or follow-up changes, update only the relevant `application.notes` or `application.follow_up_on` field for that job and attempt. A null follow-up clears it. Personal job notes live separately in `job.notes`.

## Verification

For documentation changes, check relative links, render changed Mermaid diagrams and run `git diff --check` for tracked changes or `git diff --cached --check` for staged changes. Review new files as well.

Add automated tests with each working path. Use fixed provider responses, real temporary SQLite databases for persistence and browser tests for complete user journeys. Document setup and checks in the README as commands become available.
