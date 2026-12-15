# Quality requirements and business rules

The [user stories](user-stories.md) define functional behavior. These constraints cover discovery, local data and optional application tracking.

## Non-functional requirements

| ID | Constraint | How to verify |
| --- | --- | --- |
| NFR-001 | **Local privacy.** Bind the web app to loopback. Keep the profile, search history, notes, backups and credentials outside Git. Send providers only the query data they need. | Inspect the listening address and captured requests with a synthetic profile. Check tracked files and logs for private fields and secrets. |
| NFR-002 | **Credential protection.** Keep any provider credentials on the server. | Check browser assets and responses for a synthetic provider secret. None may contain it. |
| NFR-003 | **Offline access.** With the local app running, earlier results remain readable and personal notes remain editable without internet access, subject to content retention limits. | Disconnect the network, reopen a prior run, edit a note and restart. The note persists and any stale data is identified. All manual tracking actions work offline. |
| NFR-004 | **Durability.** Store committed data in persistent local storage. Apply related changes atomically across restarts and migrations. | Restart after a write and upgrade a populated test database. Interrupt a write and verify that no partial record or broken reference survives. |
| NFR-005 | **Failure isolation.** Bound each provider's request time, page count, retries and concurrency independently. One source cannot block others indefinitely. | Simulate a timeout, malformed response and endless pagination alongside a healthy source. Check the configured bounds and the healthy source's results. |
| NFR-006 | **Provider limits.** Enforce each source's access, refresh, attribution and retention rules. Reuse eligible cached queries across searches. Honor HTTP 429 and Retry-After, with bounded backoff and jitter when needed. | Use a controlled clock and recorded request counts. Identical eligible queries share a fetch across saved searches. No retry occurs before the allowed time. Expired content is removed within the provider's retention limit. |
| NFR-007 | **Repeatability.** Identical inputs, listing data, evaluation time and prior discovery state yield identical results and explanations. | Replay synthetic fixtures in different provider response orders and compare the distinct jobs, classifications and reasons. |
| NFR-008 | **Local operation.** After setup, `npm run dev` starts the app with its local database. The web app needs no agent, mail connection, model credentials or additional local service. | Start only the app, run a search from the browser and restart the app. Verify previous results and manage an application entirely in the browser. |

## Business rules

- **BR-001 · Identity.** A provider's stable ID identifies its listing. Without one, use a stable listing URL scoped to that provider. Across providers, merge only on reliable vacancy evidence such as a shared canonical employer vacancy URL. Preserve meaningful URL parameters. Employer and title alone are insufficient.
- **BR-002 · Discovery.** Discovery belongs to the entire installation. The first committed result or manual entry claims it once, even during concurrent runs. Fetching a listing alone does not claim discovery. Viewing, changing criteria and updating a listing never reset it.
- **BR-003 · Counting.** Count distinct jobs per run and per contributing provider. Each matched job is either new or known in that run. Scanned counts refer to listings examined. Provider totals can overlap. Dismissal and view filters do not alter these counts.
- **BR-004 · Evidence.** Evaluate criteria against each listing independently. An explicit conflict with a required filter or an explicit exclusion rules that listing out. Missing evidence stays unknown and cannot establish a restriction or qualification. A job qualifies if any listing passes.
- **BR-005 · Personal history.** Keep discovery, viewing, bookmarks, dismissal and application events independent of provider content. When retention expires, remove restricted content from stored copies, including historical explanations. Keep only permitted identifiers and personal records.
- **BR-006 · Application ownership.** The developer controls tracking. Every supported change an authorized external agent can make to an application must also be available manually in the web app. Both paths use the same records, [status transitions](domain-model.md#application-lifecycle), date checks and correction rules. Neither path submits applications.
- **BR-008 · Application history.** A status event belongs to one application on a job, regardless of which listing led to it. Record its date and origin. Count a submission only when a valid Applied event exists. Record a rejection only when the developer or an authorized agent reports one. Silence, listing expiry and dismissal never change the status.
