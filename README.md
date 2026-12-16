# FindChamba

FindChamba is a self-hosted web app for developers looking for work from Argentina and the rest of Latin America. Set up your profile once and search multiple job boards for opportunities you haven't found before.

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

Open **Preferences** and enter your country and up to five comma-separated target roles. Titles must contain one of the roles, ignoring case. Try `Backend, Back-end` to include both spellings. Add your skills, languages and experience, then select any combination of **Remote**, **Hybrid** and **On-site**. Leave all three unchecked to include every work arrangement. Choose any seniority titles you want. Click **Save preferences**.

FindChamba hides jobs that rule out your country. It checks the job's minimum experience against your chosen range, including both endpoints. With a blank maximum, it rounds your experience up to a whole year. For example, 2.17 years allows a three-year requirement. If you leave both your experience and the maximum blank, there is no ceiling. Leave all titles unchecked to accept any seniority. Missing information stays visible as unknown.

In **Discover**, use the **Filters** sidebar on the left to choose sources, posting age, desired technologies and excluded keywords. On narrower windows, click **Filters** to open the same panel. All three sources start selected. Keep at least one checked. Click **Search jobs** for a one-off run or **Save search** to name and reuse these filters and sources. All saved searches use your current preferences, including searches created before this change. **Repeat** in **History** uses the original inputs.

## Optional CV autofill

Open **Preferences → Autofill from CV**. If you haven't saved an API key, enter an [OpenAI API key](https://platform.openai.com/api-keys) or a [Claude API key](https://platform.claude.com/keys/api-keys) there. FindChamba uses the provider that matches the key. Claude keys start with `sk-ant-`. Use a Claude key scoped to one workspace. Only one key is active. Saving a key for the other provider replaces it. Use the key icon beside **Autofill from CV** to add, replace or remove the key. Saving a key checks its format locally. The provider checks access on the first import.

Choose a PDF, DOCX or UTF-8 TXT file up to 5 MB (100,000 characters for text). **Send to OpenAI** or **Send to Claude** sends the CV to that provider using your API account and may incur charges. For Claude, FindChamba sends the text of a DOCX file without images, headers or footers. Review country, existing skills, years of experience and languages. Edit the suggestions or click **Undo** to restore the previous draft. Click **Save preferences** to keep the reviewed profile.

FindChamba keeps no copy of the CV. The server saves the key in an unencrypted file beside the database with the suffix `.openai-key` or `.anthropic-key` and owner-only permissions on Unix. Keep this file private and outside backups. Removing it from Preferences leaves the key active at the provider. See [OpenAI access and retention](lib/providers/README.md#openai-cv-autofill) and [Claude access and retention](lib/providers/README.md#claude-cv-autofill). Manual entry works offline without a key.

## Daily workflow

1. Open the app in your browser. It loads local data only.
2. Expand **Saved searches** to run or edit one search, or click **Run all searches**. Both options appear after you save your first search. Follow progress by source. Expand the summary of a completed search to check the counts by source.
3. Select a job to review its details alongside the results. On narrow screens, use **Close** to return to the list. The initial desktop preview leaves the job unviewed until you select it. When several boards advertise the same verified vacancy, it appears once with its source links.
4. Use **All results** to include known jobs from the selected run. **History** keeps earlier runs, including unopened results. **Dismissed** lets you restore hidden jobs.

A job is **new** the first time it appears in your results. Later searches count it as known even if you never opened it.

Only explicit searches contact job boards. FindChamba uses bounded pages and caches eligible responses for up to one hour. Search coverage depends on each public feed. Only reliable shared vacancy links allow cross-board merging. Similar titles alone stay separate. See [provider access and limits](lib/providers/README.md).

If a source fails, **Retry failed** starts a separate run with the original inputs and failed sources. Wait until any displayed retry time. Cancelling keeps results already committed. Listing content can expire while discovery history, notes and application events remain local.

## Optional application tracking

Open a job's details in **Discover** and select **Pending** if you plan to apply or **Applied** once you've submitted an application. FindChamba never submits applications for you. In **Applications**, you can edit notes, set follow-ups and undo the latest status change.

You can also authorize an [external agent](AGENTS.md#working-with-application-records) to update the same local records. All tracking features work offline without an agent or email access.

## Implementation and verification

FindChamba uses one Next.js App Router project with React, strict TypeScript, Tailwind CSS and local shadcn/ui components. Zod validates browser and provider inputs. Drizzle and SQLite store local records. The [migrations](migrations/) define durable constraints.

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

Read [AGENTS.md](AGENTS.md) for repository conventions. Use synthetic examples and keep profiles, CVs, search exports and credentials out of Git. The project license is still under consideration.
