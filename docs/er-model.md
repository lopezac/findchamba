# Logical data model

One local SQLite database holds the profile, searches, job catalog and optional application history. The diagram shows how the records relate. The [domain model](domain-model.md) explains what they mean.

```mermaid
erDiagram
    SAVED_SEARCH ||--|{ SEARCH_SOURCE : selects
    SAVED_SEARCH o|--o{ SEARCH_RUN : starts
    PROFILE ||--o{ SEARCH_RUN : informs
    SEARCH_SOURCE }o--|| PROVIDER : references
    SEARCH_RUN ||--|{ RUN_SOURCE : tracks
    PROVIDER ||--o{ RUN_SOURCE : supplies
    SEARCH_RUN ||--o{ RESULT : contains
    PROVIDER ||--o{ LISTING : publishes
    RESULT ||--|{ RESULT_LISTING : cites
    RESULT_LISTING }o--|| LISTING : references
    RESULT }o--|| JOB : identifies
    LISTING }o--|| JOB : describes
    JOB ||--o{ APPLICATION : receives
    APPLICATION ||--|{ APPLICATION_EVENT : records
```

## Records and keys

Each row describes one table. Parentheses group composite primary keys. All IDs and counts are integers. A question mark marks a nullable field. Store timestamps in UTC and user-entered dates as local calendar dates.

| Table | Primary key | Foreign keys | Other fields |
| --- | --- | --- | --- |
| `PROFILE` | `id` | — | `country`, `background` (JSON), `preferences` (JSON) |
| `PROVIDER` | `id` | — | `code` (unique) |
| `SAVED_SEARCH` | `id` | — | `name`, `criteria` (JSON) |
| `SEARCH_SOURCE` | `(search_id, provider_id)` | `search_id` → SAVED_SEARCH, `provider_id` → PROVIDER | — |
| `SEARCH_RUN` | `id` | `profile_id` → PROFILE, `search_id?` → SAVED_SEARCH | `input_snapshot` (JSON), `started_at`, `finished_at?`, `outcome` |
| `RUN_SOURCE` | `(run_id, provider_id)` | `run_id` → SEARCH_RUN, `provider_id` → PROVIDER | `status`, `scanned`, `error?`, `retry_after?` |
| `JOB` | `id` | — | `vacancy_key?` (unique), `title?`, `employer?`, `manual_url?`, `discovered_at?`, `viewed_at?`, `saved`, `dismissed`, `notes?` |
| `LISTING` | `id` | `provider_id` → PROVIDER, `job_id` → JOB | `source_key`, `original_url?`, `facts?` (JSON), `last_seen_at`, `expires_at?`, `availability` |
| `RESULT` | `(run_id, job_id)` | `run_id` → SEARCH_RUN, `job_id` → JOB | `was_new` (boolean) |
| `RESULT_LISTING` | `(run_id, job_id, listing_id)` | `(run_id, job_id)` → RESULT, `listing_id` → LISTING | `evidence` (JSON) |
| `APPLICATION` | `id` | `job_id` → JOB | `follow_up_on?`, `notes?` |
| `APPLICATION_EVENT` | `id` | `application_id` → APPLICATION | `action_key` (unique), `occurred_on`, `status`, `origin`, `undone_at?`, `undone_by?` |

Enable foreign keys on every connection and restrict deletion of referenced records. The following constraints implement the [business rules](requirements.md#business-rules).

## Profiles and searches

- The profile has ID 1. Its background contains experience, languages and existing skills. Preferences hold editable search defaults.
- Save a named search and its nonempty provider selection together. An ad hoc run has no saved search ID. Each run captures the effective profile, criteria and provider codes so later edits leave its inputs intact.
- Record each selected provider's progress and any error in one run source row. Sum nonnegative scanned counts for the run total. A retry gets its own run ID.
- Follow the [run lifecycle](domain-model.md#search-run-lifecycle). Only running searches accept results. A terminal run requires a finish time at or after its start.

## Job identity and history

- **Identity (BR-001).** Require a unique pair `(provider_id, source_key)`. Use a stable provider ID or normalized listing URL as the source key. A non-null vacancy key identifies one verified vacancy across providers. Preserve the original application link. A conflicting key must never silently reassign a listing.
- **Discovery (BR-002).** Claim an unset discovery time and insert the result in one transaction. Set `was_new` only for the successful claim. A unique index on `job_id` where `was_new` is true prevents two runs from claiming the same discovery. A repeated insert preserves the original flag. Manual entry sets discovery time directly and requires a title and employer.
- **Review.** The first view sets `viewed_at`. The saved and dismissed flags default to false. These fields never change the discovery date.
- **Evidence.** Write each result with the exact listings that supported it. Each listing must describe that job and belong to a provider in that run. On expiry remove restricted content, including copied reasons, while preserving permitted identity references and personal history.
- **Counting (BR-003).** Count distinct jobs per run and per provider. For **Run all searches**, select distinct jobs marked new in any of the selected runs. Include matching listings from all those runs, even when a second run marked the job known.

## Applications

- Link each application attempt to one job across all its listings. Create the application and its first event atomically.
- Enforce the [application lifecycle](domain-model.md#application-lifecycle) with SQLite constraints and triggers for both web and external updates. Record `web` or `agent` as the origin. Reuse the unique action key on retries.
- Reject dates earlier than the latest active event. Use ID to order same-day events. The latest active event determines current status. The active Applied event supplies the submission date. Pending has no submission date.
- Undo only the latest active event. Set both undo fields together and retain its original status, date and origin. Exclude undone events when deriving status. With no active event, the attempt is untracked.
