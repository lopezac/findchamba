# FindChamba

FindChamba is a self-hosted web app for developers looking for work from Argentina and the rest of Latin America. Set up your profile once and search multiple job boards for opportunities you haven't seen in earlier results.

## Run locally

Install **Node.js 24** with npm. From the repository root, run

```sh
npm ci
npm run dev
```

Open [http://127.0.0.1:3000](http://127.0.0.1:3000). Keep the terminal open while using FindChamba. Press Ctrl+C to stop it. On later starts, run only `npm run dev`. If port 3000 is busy, run `npm run dev -- --port 3001` and open port 3001 instead.

FindChamba runs on loopback for one user. The first visit creates the SQLite database and applies migrations automatically. No separate database server, account or API key is required. On platforms without a prebuilt `better-sqlite3` binary, npm needs Python and a C++ build toolchain.

The default file is `~/.local/share/findchamba/findchamba.sqlite`. To use another location, set `FINDCHAMBA_DB` to an absolute path outside this checkout before starting the server. Use one server per database. See [local backups and schema checks](AGENTS.md#local-database-and-backup) before upgrading or editing in bulk.

For a production build on the same machine, run `npm run build` followed by `npm start`.

## First search

Enter your country and up to five comma-separated target roles under **Discover**. A title must contain one of the roles, ignoring case. Try `Backend, Back-end` to include both spellings. Open **My profile** for skills you have and **More filters** for technologies you want. For example, you can list Python as an existing skill while searching for Go. Choose at least one source.

Click **Search jobs** for a one-off run. To reuse the criteria, click **Save search**, enter a name and save. Use the play button beside a saved search to run it on its own.

## Daily workflow

1. Open the app in your browser. It loads local data only.
2. Choose a saved search or click **Run all searches**. Follow progress by source.
3. Review new jobs and open the original listings. When several boards advertise the same verified vacancy, it appears once with its source links.
4. Use **All results** to include known jobs from the selected run. **History** keeps earlier runs, including unopened results. **Dismissed** lets you restore hidden jobs.

Only explicit searches contact providers. FindChamba uses bounded pages and caches eligible responses for up to one hour. Search coverage depends on each public feed. Only reliable shared vacancy links allow cross-board merging. Similar titles alone stay separate. See [provider access and limits](lib/providers/README.md).

If a source fails, **Retry failed** starts a separate run with the original inputs and failed sources. Wait until any displayed retry time. Cancelling keeps results already committed. Listing content can expire while discovery history, bookmarks, notes and application events remain local.

## Optional application tracking

Use the web app to record a planned application, mark it as submitted and update its outcome. You can manage dates, notes, follow-ups and corrections in the browser. The entire search workflow works without tracking applications.

If you already use an external agent such as Codex CLI, you can also authorize it to update the same local SQLite records. Every supported change is available in the web app. FindChamba needs no email account, model API key, agent, MCP server or extra CLI. See the [application lifecycle](docs/domain-model.md#application-lifecycle) and [agent instructions](AGENTS.md#working-with-application-records).

For example, an agent with separate email access can match a rejection to an application. You can review or correct the update in the browser. When analyzing outcomes, keep unanswered applications separate and distinguish employer feedback from inferred patterns.

## Product specification

| Document | What it answers |
| --- | --- |
| [Vision](docs/vision.md) | Who is FindChamba for, and what should it accomplish? |
| [Glossary](docs/glossary.md) | How do a job, listing, match and result differ? |
| [User stories](docs/user-stories.md) | What should a developer be able to do, and how will we verify it? |
| [Requirements](docs/requirements.md) | Which quality constraints and business rules apply across stories? |
| [Domain model](docs/domain-model.md) | How do discovery, review and applications relate? |
| [Logical data model](docs/er-model.md) | How do local records, keys and constraints fit together? |

The [backlog](docs/backlog.md) lists ideas outside the specification. The project license is still under consideration.

## Implementation and verification

FindChamba uses one Next.js App Router project with React, strict TypeScript, Tailwind CSS and local shadcn/ui components. Zod validates browser and provider inputs. Drizzle and SQLite store local records. The [migrations](migrations/) define durable constraints.

| Iteration | Delivered workflow | Stories |
| --- | --- | --- |
| 1 | Profile, first Himalayas search and repeat discovery | US-001, US-002, US-003 |
| 2 | Saved searches, three boards, deduplication, progress and recovery | US-004, US-006, US-007 |
| 3 | Matching explanations, filters, bookmarks and review history | US-005, US-008 |
| 4 | Manual opportunities, application attempts and corrections | US-009, US-010 |

Run the same checks as [CI](.github/workflows/ci.yml) after installing dependencies. The browser suite starts and restarts the built app on port 3278. Both test suites use temporary databases and synthetic provider responses.

```sh
npm run typecheck
npm run lint
npm test
npm run build
npx playwright install chromium
npm run test:e2e
```

## Contributing

Read [AGENTS.md](AGENTS.md) for repository conventions. Use synthetic examples and keep profiles, CVs, search exports and credentials out of Git. To review documentation locally, open the Markdown files in a Mermaid-capable viewer and run `git diff --check` on tracked changes.
