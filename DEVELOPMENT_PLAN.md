# FindChamba development plan

FindChamba is in the planning stage. The iterations below describe proposed work, and their scope may change as we test the application.

## Getting started

Start with **iteration 0**. Draft the vision, glossary and first user stories before designing the database. Keep the initial scope small enough to test a complete search from profile setup to a second run.

Use **FindChamba** for the product name and `findchamba` for the repository, package and service names. Write repository content and commit messages in English. The initial UI will be in English, with Spanish support under consideration for a later release.

## Product and scope

FindChamba aims to give developers a free, open-source, self-hosted web application to discover jobs across multiple sources, automate recurring searches and track applications. The initial audience is developers looking for work from Argentina and the rest of Latin America.

The first useful outcome is a repeatable daily search. A developer configures a profile, finds relevant jobs, marks an application and returns the next day to see only new opportunities. Earlier results and application history remain accessible.

- One user per local installation. Open the web UI on localhost without a FindChamba account. Keep personal data outside the repository and persist it across restarts and upgrades.
- Each installation queries providers from the user's machine and maintains its own catalog. There is no shared service, central IP, hosted database or mandatory paid subscription.
- Keep the application usable without AI. The user applies on the original provider or employer page and records the outcome in FindChamba. Never send applications automatically.
- Exclude monetization, multi-tenancy, Clerk, Convex, desktop and mobile apps, a public demo and a separate product for nontechnical users.
- Exclude a FindChamba CLI, MCP server, agent skill, external-agent generation workflow, Ollama, pnpm workspaces and a monorepo. Keep `AGENTS.md` for contributors and coding agents.

## Iteration 0 · Requirements engineering

Create the following documents during iteration 0. Keep them concise and use the backlog at the end of this plan as the starting point for `docs/backlog.md`.

| File | Purpose |
| --- | --- |
| `docs/vision.md` | Problem, audience, stakeholders, goals, boundaries and first release scope. |
| `docs/glossary.md` | Shared English vocabulary, especially job, listing, provider, saved search, search run, result, match and application. |
| `docs/user-stories.md` | Functional behavior expressed as prioritized user stories with testable acceptance criteria. Cover success, empty results, failures and relevant exceptions. |
| `docs/requirements.md` | Non-functional requirements, cross-cutting business rules and constraints only. Include privacy, offline access, data durability, provider isolation and rate limits. |
| `docs/domain-model.md` | Business concepts, relationships and lifecycle semantics in Mermaid, independent of storage decisions. |
| `docs/er-model.md` | Logical persistence model in Mermaid, with keys, cardinalities, uniqueness and integrity constraints for the current scope. |
| `docs/backlog.md` | Future candidates from the backlog below. Refine them only when selected for an iteration. |

Use `US-001`, `NFR-001`, `BR-001` and `BL-001` identifiers. User stories and their acceptance criteria are the functional specification. **Omit standalone functional requirements, FR identifiers and use cases.** Avoid duplicating behaviors between documents. Use simple acceptance bullets or Given/When/Then for branching behavior. Reference relevant IDs in tests where helpful.

Keep `README.md` and `AGENTS.md` at the root. Document the actual setup, commands, conventions, privacy expectations and links to the specs as they become available. Skip ADRs, separate UX and testing documents, formal traceability matrices and speculative scaffolding. MIT was proposed for the project's own code. Confirm the license choice before publishing it.

## Iterative delivery

Build one working path at a time, with automated tests in each iteration. Iterations 1 through 4 form the initial product. Iteration 5 is an improvement cycle driven by actual use.

### Iteration 1 · First working search

- Start one Next.js project with npm. Set up strict TypeScript, Tailwind CSS, shadcn/ui, Zod, SQLite migrations, Vitest, Playwright and GitHub Actions.
- Capture a minimal professional profile and search criteria. Separate skills the user has from technologies they want to work with. Include experience, desired roles, seniority, languages, location and remote preferences as needed.
- Integrate Himalayas, normalize results, save them locally and show them in the browser. Keep the first provider simple.
- Run the same search twice against controlled data. The second run reports zero new jobs, preserves the previous results and creates no duplicate job records. Verify persistence after restarting.

### Iteration 2 · Multiple sources and matching

- Extract a common typed provider contract as the second source is added. Add Get on Board and Jobicy, subject to their published conditions. Let users select sources and save independent searches.
- Add filters for location eligibility, work arrangement, seniority, experience, posting age, technologies and exclusions. Explain matches and gaps using deterministic rules. Treat missing data as unknown. Distinguish worldwide, LATAM, country-specific and restricted remote roles.
- Record real progress by source with scanned, matched, already discovered and new counts. Support partial results, cancellation, provider failures and retries. Closing the browser should not discard a run.
- Verify that two sources can refer to one job and that failure of one source leaves the others usable.

### Iteration 3 · Application tracking

- Let users review, save, dismiss and mark jobs as applied. Support manually entered opportunities, personal notes, application dates, status history and follow-up dates.
- Keep discovery, viewing and application events distinct. Listing updates must preserve personal actions. A dismissed job stays dismissed until the user restores it.
- Add profile import/export and a practical backup and restore path. Test a complete search, application, restart and repeat search. Leave CV storage and CV references out of this iteration.

### Iteration 4 · Local automation

- Run FindChamba and n8n as separate Docker Compose services on the same machine with persistent storage. Target a single `docker compose up -d` after prerequisites. Keep the default ports local and protect internal HTTP calls.
- Version workflow JSON under `automations/workflows/`. Make initialization repeatable and preserve user changes. Keep credentials out of Git and workflow exports.
- **WF-01** periodically refreshes the local catalog within provider limits. **WF-02** runs saved searches on schedule and summarizes new matches. n8n calls the application's internal HTTP endpoints. Keep business logic in TypeScript and the application database under FindChamba's control.
- Manual search works with n8n stopped. Scheduled runs require the machine and services to be running, even when the browser is closed. Configure the local time zone and catch up once after downtime. Avoid replaying every missed run or duplicating work.

### Iteration 5 · Improvements based on usage

- **WF-03** reminds users about pending applications. **WF-04** reports unhealthy sources. **WF-05** summarizes weekly discoveries, applications and responses. External notifications are opt-in.
- Review real results before adding providers, statistics, new filters or Spanish UI support. Reprioritize the backlog according to observed needs.

## Architecture and data decisions

- Use a single Next.js App Router application, React, strict TypeScript, Tailwind CSS and shadcn/ui components added on demand. Keep one `package.json`. Avoid extra packages until a concrete need arises.
- Use Zod at input boundaries such as forms, imported configuration, provider responses and n8n requests. Infer TypeScript types from schemas when useful.
- Store data in SQLite with Drizzle ORM. Keep n8n's own persistent data separate. Use server-side provider adapters and shared application services for manual and scheduled searches. Start with polling a persisted run ID for progress. Keep longer work independent of the browser request.
- Separate a **job** from its source-specific **listings**. A **saved search** contains reusable criteria. A **search run** records one execution, including ad hoc searches. A **result** links a run to a job. Preserve the user's discovery and tracking state across runs. An **application** has a history of events.
- Prefer stable provider IDs and normalized URLs for deduplication. Company and title alone can hide distinct vacancies. Keep the original application link intact. A job discovered through another search is already known to this installation.
- Cache shared queries across saved searches. Bound pagination and concurrency, respect provider-specific refresh windows and HTTP 429 responses, and avoid synchronized request bursts. Separate expired listing content from personal tracking history.

## Provider research and reference project

An earlier Python project, `job-radar`, informed FindChamba's approach to provider integration, deduplication, filtering and reporting. Keep private profiles, CVs and search exports out of the repository. Preserve the original MIT notice if reusing substantial code from that project.

Himalayas supplied 53 of 93 jobs in the original local sample. Remote Rocketship supplied 28, but its terms prohibit scraping. Avoid inheriting that adapter. Other lessons include keeping unknown locations distinct from worldwide eligibility and avoiding the assumption that the largest year count in a description is required experience.

Recheck each provider's terms before implementation. Document attribution, application links, retention and rate limits close to each adapter. Start with the [Himalayas API](https://himalayas.app/api), [Get on Board API guidelines](https://getonbrd.com/help/how-can-i-use-get-on-board-public-api-to-show-jobs-on-my-site) and [Jobicy API](https://jobicy.com/jobs-rss-feed). Consider employer boards such as Ashby, Greenhouse and Lever later. These require known company identifiers. Prefer permitted APIs and feeds.

## Automated verification

- **Vitest unit tests** cover URL normalization, identity, filtering, unknown fields, geographic restrictions, experience parsing and explainable matching.
- **Vitest integration tests** use fresh real SQLite databases and migrations. Cover repeat runs, multi-source updates, preservation of application state, cancellation and partial failures.
- **Provider tests** use synthetic fixtures for valid, empty, malformed and rate-limited responses. Keep normal CI independent of live portals. Run live checks separately when appropriate.
- **Playwright E2E tests** exercise the browser through profile setup, search, review, application tracking and a repeat search. Add automation smoke tests when n8n arrives.
- Use GitHub Actions for type checks, linting, tests and build as they become available. Gherkin is optional for describing scenarios. Skip Cucumber initially.

## Backlog to transfer to `docs/backlog.md`

These are future candidates. Keep them out of the first release's schema, UI, dependencies and acceptance criteria.

| ID | Candidate |
| --- | --- |
| BL-001 | Upload, store and manage original CVs and supporting documents locally. |
| BL-002 | Optionally record which CV was used for an application, initially through a simple reference. This can be evaluated independently of file uploads. |
| BL-003 | Maintain a long-form record of experience, responsibilities, achievements and projects. |
| BL-004 | Parse an existing CV and propose structured profile data for the user's review. |
| BL-005 | Analyze complex job requirements semantically and distinguish mandatory from preferred qualifications. |
| BL-006 | Generate a tailored CV from the original CV, verified experience and a selected job. Preserve factual accuracy and allow review. |
| BL-007 | Add resume templates, PDF export and version history. |
| BL-008 | Generate personalized cover letters. |
| BL-009 | Prepare role-specific interview questions and practice material. |
| BL-010 | Evaluate AI-assisted recommendations after measuring the rule-based matcher. |

If AI features are selected later, use only a provider API key supplied by the user. Keep secrets server-side and out of exports and logs. Explain what data leaves the machine and obtain consent before sending it. Defer SDKs, provider selection, prompts and credential management until that iteration.
