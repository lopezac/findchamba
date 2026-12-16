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

In **Discover**, use **Target roles** and **Technologies** in the search bar above the results. Both are optional. Separate entries with commas.

- **Technologies** finds jobs by stack, up to ten entries, such as `Node.js, TypeScript, AWS, React, Next.js`. Leave it blank to use the skills in your profile. A job matches when its title, description or tags mention at least one of them. Raise **Technologies to match** in the filters to require more. Common spellings count, so `Node.js` also matches `Node` and `NodeJS`, and `Next.js` matches `NextJS`. Technologies that are also everyday words, such as React or Node, count only when capitalized.
- Your stack is your technologies plus your profile skills. A job whose title names only languages or frameworks outside it, such as `Java Developer` or `Full Stack (PHP/Laravel)`, appears under **Technologies** in **Not matched**. A title that also names one of yours, such as `Golang + React`, stays. JavaScript titles count as yours when your stack has Node.js, TypeScript or a JavaScript framework.
- **Target roles** limits titles to up to six roles, ignoring case. Leave it blank to accept any software development title, such as Software Engineer, Desarrollador or Product Engineer. Enter `Fullstack, Frontend, Backend` once each. Get on Board also receives joined, spaced and hyphenated spellings. For example, `Frontend Developer` also searches for `Front end Developer` and `Front-end Developer`.

Himalayas and Get on Board receive one query per role and technology. Himalayas returns only jobs open in your profile country. Overlapping terms share queries. Jobicy, Remotive and Remote OK use shared feeds and career pages list every opening. All sources use the same matching rules.

Use **Filters** in the sidebar to narrow the search. Select any combination of **Remote**, **Hybrid** and **On-site**, or leave all three unchecked to include every work arrangement. Open **Seniority** to choose titles, or leave them unchecked to accept any level. Set the experience a job may require, words to exclude, the posting age and the sources. **Exclude keywords** hides a job when its title, description, tags or employer mention any of them. All sources start selected, including those added in later versions. Keep at least one checked. On narrower windows, click **Filters** to open the same panel. Target roles and technologies stay above it.

**Career pages** starts checked and searches the [employer list](lib/companies.ts) across Greenhouse, Lever, Ashby, Workable and HiringRoom. No links or employer accounts are required. New searches automatically include changes to the list. Earlier runs and retries keep their original boards. If a board fails, FindChamba names it and continues with the others.

The first search can take about 30 seconds. FindChamba reuses pages for up to an hour. Uncheck **Career pages** to skip these employers. HiringRoom searches cover up to three pages on newer portals and the first page on older ones.

FindChamba skips employers on the blocked list in [model.ts](lib/model.ts), currently BairesDev and Chelsea Labs, across all sources.

Click **Search jobs** to run the search. Filters apply only to new searches, so changing them leaves the current results as they are until you search again. FindChamba remembers the roles, technologies and filters of your last search for the next visit and keeps every run in **History**. Saved searches from earlier versions no longer apply. Your most recent exclude keywords stay in the filters.

FindChamba leaves out jobs with any sign that they are closed to your profile country. A location that names only other countries or their states and cities rules a job out, such as `Poland, Warsaw`, `New York, NY`, `British Columbia` or `Colombia based`. So do phrases that require US citizenship, a security clearance, or work authorization or residence in the US, UK, Canada or Europe, unless the location names your country. Hybrid and on-site jobs must be in your country. A job is confirmed when its location names your country, one of its provinces or main cities, a region that includes it such as LATAM, or worldwide. When the location names no place, the title or description can confirm it by naming your country, a multi-word city such as Buenos Aires, or such a region. Remote jobs without any location information stay in the results with the location marked unknown. Jobs ruled out appear in **Not matched** under **Location**. FindChamba checks the job's minimum experience against your chosen range, including both endpoints. With a blank maximum, it rounds your experience up to a whole year. For example, 2.17 years allows a three-year requirement. If you leave both your experience and the maximum blank, there is no ceiling. Other missing information stays visible as unknown.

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
6. **Not matched** above the results lists the postings the search scanned that failed a filter, with the first filter each one failed. It starts with near misses, whose title and technologies matched. Filter by reason, search titles and employers, and open the original posting. If a filter got it wrong and you apply, select **Applied** to add the posting to **Applications**. Searches run before this version have no list.

A job is **new** the first time it appears in your results. Later searches count it as known even if you never opened it.

Only explicit searches contact job boards. FindChamba uses bounded pages and caches eligible responses for up to one hour. Search coverage depends on each public feed. Only reliable shared vacancy links allow cross-board merging. Similar titles alone stay separate. See [provider access and limits](lib/providers/README.md).

If a source fails, **Retry failed** starts a separate run with the original inputs and failed sources. Wait until any displayed retry time. Cancelling keeps results already committed. FindChamba keeps every scanned posting, link, match explanation and application event locally without expiry.

## Optional application tracking

Open a job's details in **Discover** and select **Applied** once you've submitted an application, or **Not interested** to set it aside. The hidden-eye icon on each result also sets it aside. FindChamba never submits applications for you. In **Applications**, you can set follow-ups and undo the latest status change.

You can also authorize an [external agent](AGENTS.md#working-with-application-records) to update the same local records. All tracking features work offline without an agent or email access.

## Implementation and verification

FindChamba uses one Next.js App Router project with React, strict TypeScript, Tailwind CSS and local shadcn/ui components. Zod validates browser and provider inputs. Drizzle and SQLite store local records. The [migrations](migrations/) define durable constraints.

Run the same checks as [CI](.github/workflows/ci.yml) after installing dependencies. The tests cover provider adapters, search runs, matching and database upgrades. They use temporary databases and synthetic provider responses.

```sh
npm run typecheck
npm run lint
npm test
npm run build
```

## Contributing

Read [AGENTS.md](AGENTS.md) for repository conventions. Use synthetic examples and keep profiles, CVs, search exports and credentials out of Git. The project license is still under consideration.
