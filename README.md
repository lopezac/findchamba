# FindChamba

FindChamba is a self-hosted web app for developers looking for work from Argentina and the rest of Latin America. Set up your profile once and search multiple job boards for opportunities you haven't found before.

## Run locally

Install **Node.js 24** with npm. From the repository root, run

```sh
npm ci
npm run dev
```

Open [http://127.0.0.1:3000](http://127.0.0.1:3000). Keep the terminal open while using FindChamba. Press Ctrl+C to stop it. On later starts, run only `npm run dev`. If port 3000 is busy, run `npm run dev -- --port 3001` and open port 3001 instead.

FindChamba runs on loopback for one user. The first visit creates the SQLite database and applies migrations automatically. No separate database server or account is required. On platforms without a prebuilt `better-sqlite3` binary, npm needs Python and a C++ build toolchain.

The default file is `~/.local/share/findchamba/findchamba.sqlite`. To use another location, set `FINDCHAMBA_DB` to an absolute path outside this checkout before starting the server. Use one server per database. See [local backups and schema checks](AGENTS.md#local-database-and-backup) before upgrading or editing in bulk.

For a production build on the same machine, run `npm run build` followed by `npm start`.

## First search

Open **Settings** and enter your country on the **Profile** tab. Add your skills, languages and years of experience, then click **Save profile**.

In **Discover**, enter up to six comma-separated **Target roles** in the search bar above the results. FindChamba checks returned titles for any of those roles, ignoring case. Enter `Fullstack, Frontend, Backend` once each. FindChamba automatically searches joined, spaced and hyphenated spellings on Himalayas and Get on Board. For example, `Frontend Developer` also searches for `Front end Developer` and `Front-end Developer`. Overlapping terms share queries. Jobicy, Remotive and Remote OK each use one shared feed and the same title matching rules.

Use **Filters** in the sidebar to narrow the search. Select any combination of **Remote**, **Hybrid** and **On-site**, or leave all three unchecked to include every work arrangement. Open **Seniority** to choose titles, or leave them unchecked to accept any level. Set the experience a job may require, words to exclude, the posting age and the sources. **Exclude keywords** hides a job when its title, description, tags or employer mention any of them. All sources start selected, including those added in later versions. Keep at least one checked. On narrower windows, click **Filters** to open the same panel. Target roles stay above it.

**Career pages** starts checked with 67 [suggested boards](lib/companies.ts) across Greenhouse, Lever, Ashby and Workable. The first search can take about 30 seconds and download around 70 MB from these boards. FindChamba reuses the pages for an hour. Uncheck **Career pages** for a faster search without losing your links.

Open **Career page links** to add or remove employers. Paste one board or job link per line, such as `https://jobs.lever.co/example` or `https://boards.greenhouse.io/example`. To remove a board, delete its line or open its platform below the links and select the × next to its name. **Restore suggested companies** appears when a suggested board is missing and adds only the missing links. You can search up to 100 boards. If you clear the list, **Career pages** stays unavailable until you add or restore a link. If a board fails, FindChamba names it and continues with the others.

When upgrading from version 4, FindChamba fills an empty list once. It keeps existing custom lists and source selections. After the upgrade, **Search jobs** saves your edits, including an empty list.

FindChamba never suggests, searches or records employers on the blocked list in [model.ts](lib/model.ts), currently BairesDev and Chelsea Labs. Their job listings are dropped from every source, and their career page links are refused.

Click **Search jobs** to run the search. Filters apply only to new searches, so changing them leaves the current results as they are until you search again. FindChamba remembers the roles and filters of your last search for the next visit and keeps every run in **History**. Saved searches and desired technologies from earlier versions no longer apply. Your most recent exclude keywords stay in the filters.

FindChamba hides jobs that rule out your country. It checks the job's minimum experience against your chosen range, including both endpoints. With a blank maximum, it rounds your experience up to a whole year. For example, 2.17 years allows a three-year requirement. If you leave both your experience and the maximum blank, there is no ceiling. Missing information stays visible as unknown.

## Optional CV autofill

Open **Settings**, expand **Autofill from CV** and select **Continue with ChatGPT**. Sign in to ChatGPT in the browser and allow FindChamba to use your ChatGPT plan. OpenAI then returns you to **Settings**. This needs a paid ChatGPT plan and FindChamba open at `http://127.0.0.1`, not `localhost`, because OpenAI only returns to that address. ChatGPT plan usage in other apps is an OpenAI preview and may change. No API key is needed.

Choose a PDF, DOCX or UTF-8 TXT file up to 5 MB (100,000 characters for text). **Send to ChatGPT** sends the CV to OpenAI. The request counts toward your ChatGPT plan's usage limits, which ChatGPT, Codex and other connected apps share. **Manage usage** opens ChatGPT settings, where you can review usage and set a limit for FindChamba. For DOCX files, FindChamba sends the text without images, headers or footers. Review country, existing skills, years of experience and languages. Edit the suggestions or click **Undo** to restore the previous draft. Click **Save profile** to keep the reviewed profile.

FindChamba keeps no copy of the CV. The server saves the ChatGPT sign-in in an unencrypted file beside the database with the suffix `.chatgpt` and owner-only permissions on Unix. Keep this file private and outside backups. **Sign out** ends the session at OpenAI and deletes its tokens. To disconnect FindChamba completely, open ChatGPT **Settings → Security and login**. Signing in deletes the `.openai-key` and `.anthropic-key` files saved by earlier versions. See [ChatGPT access and retention](lib/providers/README.md#chatgpt-plan-autofill). Manual entry works offline without signing in.

## Daily workflow

1. Open the app in your browser. It loads local data only.
2. Adjust the filters if needed and click **Search jobs**. The line above the results shows the search, its progress and any failed source, with **Cancel** or **Retry failed** when they apply. **History** shows the counts by source.
3. Select a job to review its details alongside the results. Expand the location count in the details panel to see the full list. On narrow screens, use **Close** to return to the list. The initial desktop preview leaves the job unviewed until you select it. When several boards advertise the same verified vacancy, it appears once with its source links.
4. Discover shows new jobs first, followed by known jobs from the same search. Check **New jobs only** above the results to hide known jobs without running another search. This filter resets when you leave Discover or reload the page.
5. **History** keeps earlier runs, including unopened results. Once you set a job aside, **Not interested** above the results lets you review and restore jobs from any search. Select **Back to results** to return to the current search.

A job is **new** the first time it appears in your results. Later searches count it as known even if you never opened it.

Only explicit searches contact job boards. FindChamba uses bounded pages and caches eligible responses for up to one hour. Search coverage depends on each public feed. Only reliable shared vacancy links allow cross-board merging. Similar titles alone stay separate. See [provider access and limits](lib/providers/README.md).

If a source fails, **Retry failed** starts a separate run with the original inputs and failed sources. Wait until any displayed retry time. Cancelling keeps results already committed. Listing content can expire while discovery history and application events remain local.

## Optional application tracking

Open a job's details in **Discover** and select **Applied** once you've submitted an application, or **Not interested** to set it aside. The hidden-eye icon on each result also sets it aside. FindChamba never submits applications for you. In **Applications**, you can set follow-ups and undo the latest status change.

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
