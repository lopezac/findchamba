# User stories

These stories describe what a developer can do in FindChamba. The [glossary](glossary.md) defines the terms and the [requirements](requirements.md) specify shared rules.

## US-001 · Set up my profile and search

I want to describe my background separately from what I want to do next so I can search for a role that stretches my skills.

- I can save my country and enter at least one target role for a search. I can add existing skills, experience, languages, desired technologies, seniority and work arrangement.
- If I know Python and want to work with Go, saving and reopening the form keeps Go out of my existing skills.
- A missing country, a blank role or negative years of experience identifies the invalid field. I can correct it without losing other inputs or overwriting valid data.

## US-002 · Find opportunities on job boards

I want to run a search and open the original listing so I can assess an opportunity myself.

- Starting the app, opening the page or reloading it leaves the search history unchanged and makes no requests to job boards. I start a search explicitly.
- A title must contain at least one target role, ignoring case. Searching for “backend” returns “Backend Engineer” and skips “Product Designer”. The form shows which profile preferences are active filters for this search.
- Each result shows the title, employer, provider, available location information and original application link. Missing location information appears as unknown.
- A successful response with no matches produces a completed run with zero results. When the only selected provider is unreachable or its response is unusable, I see a failed run with a reason and a retry option. Earlier runs remain accessible.

## US-003 · See what changed

I want to repeat a search after a restart so I can focus on new opportunities without losing yesterday's results.

- Given two distinct matching jobs A and B on a fresh installation, the first run shows two new jobs. A duplicate listing for A contributes no extra result.
- After a restart I can reopen the run and repeat its criteria. With unchanged input the second run opens on an empty new-only view and reports two known jobs and zero new jobs, even if I never opened A or B. I can switch to all results.
- When C joins A and B, only C appears in the third run's new-only view. The first run still identifies A and B as new.

## US-004 · Save searches and run them individually or together

I want to check several roles with one click while keeping each search's filters and sources.

- I can name, save, edit and run two searches with different criteria and provider selections. The target sources are Himalayas, Get on Board and Jobicy, subject to permitted access. Running one queries only its selected sources or their eligible cached data.
- Saving with no source selected explains what to fix. Editing a search leaves the other search and earlier runs' inputs unchanged.
- I can still run an ad hoc search without saving it. A job already found by a different search appears as known.
- **Run all searches** starts one run per saved search using its current criteria and sources. It skips ad hoc searches. With no saved searches, the button is disabled and the page explains how to save one.
- If both saved searches find the same previously unseen job, the default view shows it once with links to both runs and all matching source listings. Repeating both searches with unchanged data shows zero new jobs.
- I can see progress and the outcome for each search. If one fails, the others can finish and I can review their results.

## US-005 · Understand why a job matches

I want to distinguish actual restrictions from missing information so I can decide which openings are worth investigating.

- I can filter by location eligibility, work arrangement, seniority, experience, posting age, technologies and exclusions. A matching exclusion removes a listing even when it meets my positive criteria.
- With a seven-day age limit and a remote-only filter, a remote vacancy posted six days ago passes. An eight-day-old vacancy or an on-site job fails. A known seniority outside my selection also fails.
- For a profile in Argentina, worldwide, Latin America and Argentina each qualify. A US-only remote listing fails the location filter. An unspecified location stays visible with an unknown eligibility warning.
- Match details show the applicable evidence, missing skills and unknown fields. A desired technology can match my search while still appearing as a skill gap.
- With two years of experience I pass a two-year minimum and fail a three-year minimum, even if the company description also mentions ten years in business. If no requirement is identifiable, experience stays unknown.

## US-006 · Review a vacancy once across sources

I want one result per vacancy so I can compare sources without reviewing the same job twice.

- Two selected providers linking to the same verified vacancy produce one result with both sources and their original links. Each source reports its own contribution.
- Two distinct vacancy IDs with the same company and title and no shared vacancy link produce separate jobs.
- If one listing expires, another active listing remains usable. When all expire, the historical result remains accessible and indicates that the opportunity is unavailable.

## US-007 · Monitor and recover a search

I want to know which sources were searched so I can use partial results and retry failures.

- While a run is active I can see each provider's status and counts for scanned listings, matched jobs, known jobs and new jobs. If closing the tab interrupts the run, previously committed results remain available when I return.
- If one source succeeds and another fails, I see a partial run, usable results and the failed source's reason. If all fail, the run is failed. A successful empty source counts as a success.
- Retry starts a separate run for the failed sources with the same criteria and respects any waiting period. The original run keeps its outcome.
- Cancelling stops further requests and preserves committed results in a cancelled run. Cancelling an already finished run leaves it unchanged.

## US-008 · Organize my review list

I want to bookmark, dismiss and revisit jobs so I can decide where to apply.

- I can revisit previous results, including unopened jobs, without changing what counts as new. I can complete a daily search without updating any job or application status.
- Opening details marks the job viewed. I can save or unsave it and edit personal notes without recording an application.
- A dismissed job stays out of the default list across searches, listing updates and restarts. I can find it in the dismissed view and restore it with its notes and bookmark intact.

## US-009 · Manage an application from the web app

I want to manage every application myself and optionally delegate updates without losing control of my records.

- Opening a listing or saving a job leaves my application history unchanged. From the job details I can choose **Pending** or record **Applied** directly with the actual submission date. No board or drag-and-drop step is required.
- I can move **Pending → Applied**, **Applied → Interview** or **Applied → Rejected** manually. I can record every other transition in the [application lifecycle](domain-model.md#application-lifecycle), including an offer or withdrawal, without an agent.
- I can edit notes, set or clear a follow-up date and see the current status and dated history from the job. Each status change identifies its origin. Expired listings retain my history.
- If an authorized agent records a rejection in SQLite, refreshing the page shows it on the same application. I can undo it in the browser, restore the previous status and record an interview instead. The original entry remains visible as corrected.
- Starting from the same data, a web update and an equivalent direct database update produce the same status and dates. Both reject invalid transitions and out-of-order dates without partial changes. Replaying the same action creates no duplicate.
- If I record an incorrect date, I can undo the latest change and re-enter it with the correct date. Undoing the only entry returns the job to untracked.
- A rejection requires an explicit update. A week without a response leaves an Applied record unchanged.

## US-010 · Track an opportunity found elsewhere

I want to add a referral directly so I can follow it alongside jobs from the search results.

- In the web app I can create a job with no provider using just a title and employer. I can add a link, notes and application history. A blank title or employer prevents the save.
- If the link identifies an existing vacancy, I can open that job without creating a second record. A later provider match for the same vacancy preserves my notes and counts as known.
