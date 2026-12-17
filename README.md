# FindChamba

FindChamba is a local job browser for people looking for tech work. Download job snapshots, check HiringRoom boards, filter the results offline and apply on the employer’s site. No account, API key or CV required.

![FindChamba with example jobs and filters](docs/screenshot.png)

## Run locally

Install Node.js 24 with npm. From the repository root, run

```sh
npm ci
npm run dev
```

Open [127.0.0.1:3000](http://127.0.0.1:3000). Keep the terminal open. Use Ctrl+C to stop the server and `npm run dev` to restart it. If the port is busy, use `npm run dev -- --port 3001`. A production build runs with `npm run build` followed by `npm start`. If npm needs to compile `better-sqlite3`, install Python and a C++ build toolchain.

## Find jobs

1. Click **Refresh jobs** to check seven free [Stapply snapshots](https://data.stapply.ai/) and the [HiringRoom boards](sources/companies.json). The first refresh downloads about 540 MB and can take several minutes. You can browse while it runs. Results and filter counts update every few seconds as jobs arrive. Closing the tab leaves the local server working. Only this button starts a refresh.
2. Pick a country or leave **All countries** selected. Combine roles, seniorities, skills, work modes and posting dates. Selections within one filter are alternatives. Each selected filter must match the same listing. Your browser remembers the filters and you can bookmark the URL.
3. Select a job to expand its details in the list. Select it again, press **Escape** or use **Collapse** at the bottom to close it. Opening another job closes the previous one.
4. **Apply on company site** opens the posting in a new tab and marks the job as **Applied** immediately. Finish the application on the employer’s site. Use **Undo** right away or **Undo applied** in the job details later.
5. Click **×** to dismiss a job. Use **Undo** right away or **Restore** in the job details later.

Click **Show more jobs** at the bottom of the list to see up to 50 more matches without losing your place. Changing filters or sort order resets the list to the first 50 matches.

Applied and dismissed jobs are hidden by default. **Show applied** and **Show dismissed** include each group in your filtered results. Click **Hide applied** or **Hide dismissed** to hide that group again. A job in both groups appears when either group is shown.

The default list shows technology roles. Check **Unclassified** or **Unrelated** in **Role** to review other postings. A selected filter excludes missing data unless you include unknowns. Counts reflect all the other filters. A job can belong to several roles.

Classification uses [title, skill and experience rules](lib/match.ts) and [location clues](lib/location.ts). The employer’s level and title take priority over estimates from years of experience. Country matching is approximate. Confirm eligibility and requirements on the original posting.

The first refresh establishes a baseline. Click **new since your last visit** to see jobs first discovered since your previous visit, even if the employer posted them earlier. **Posted** uses provider dates. **Since yesterday** starts at midnight yesterday on your computer. A missing date is labeled **Found** and uses local discovery time.

## Sources and local data

**Sources** lists snapshots for Greenhouse, Ashby, Lever, Breezy HR, Recruitee, Teamtailor and Workable from [ats-scrapers](https://github.com/kalil0321/ats-scrapers), plus individual HiringRoom boards checked directly. Search by source, platform or method and filter by status. Click a column heading to cycle through ascending, descending and directory order. Expand a row for snapshot or board details.

Each refresh checks the latest daily manifest. FindChamba skips snapshots already imported with the same SHA-256 checksum. If all seven change, the next refresh downloads another roughly 540 MB. No subscription, API key, Python installation or separate DuckDB service is needed.

The server processes one Parquet file at a time beside the catalog (`catalog.sqlite.stapply.parquet.part` by default). It removes the file after import or failure and clears an interrupted download when reopening the catalog. Completed imports survive a restart. Keep several GB free for the persistent SQLite catalog, which retains closed jobs. Its size depends on the postings and their descriptions.

**Partial** means some openings may be missing. Failed or incomplete checks keep earlier postings available. A successful full check retires absent listings. The first complete snapshot for a platform supersedes its old direct board listings. See the [contribution guide](sources/README.md) and [provider limits](lib/providers/README.md).

The server listens on loopback for one user. It creates `~/.local/share/findchamba/catalog.sqlite` on first use. To change the path, set `FINDCHAMBA_CATALOG_DB` to an absolute path outside the repository. Run one server per catalog. Job details and opened, applied and dismissed flags stay local. Stored postings remain in the database after they close.

This version starts fresh. It leaves the previous `findchamba.sqlite`, its credentials and any `FINDCHAMBA_DB` override alone.

## Verification

The [CI checks](.github/workflows/ci.yml) use synthetic provider responses and temporary SQLite files.

```sh
npm run typecheck
npm run lint
npm test
npm run build
```

Read [AGENTS.md](AGENTS.md) before contributing. The project license is still under consideration.
