# FindChamba

FindChamba is a local job browser for tech roles. Download listings from eight hiring platforms, filter them offline and apply on the employer’s site. No account, API key or CV required.

![FindChamba showing six example jobs filtered by country, role, seniority, skill and posting date, with sources and review status](docs/screenshot.png)

## Run locally

Install Node.js 24 with npm. From the repository root, run

```sh
npm ci
npm run dev
```

Open [127.0.0.1:3000](http://127.0.0.1:3000) and click **Refresh jobs**. The first refresh downloads about **540 MB** and can take several minutes. Keep several GB free for the local catalog. You can browse as jobs arrive. Closing the tab leaves the refresh running while the server is on.

Use Ctrl+C to stop the server and `npm run dev` to restart it. If the port is busy, use `npm run dev -- --port 3001`. For production, run `npm run build` followed by `npm start`. If npm needs to compile `better-sqlite3`, install Python and a C++ build toolchain.

## Find jobs

Choose a country or leave **All countries** selected. On small screens, tap **Filters** for more options. Your browser remembers your filters and you can bookmark the URL.

- Combine roles, seniorities, skills, work modes and posting dates. For example, choosing Backend and Full-stack matches either role. Adding TypeScript requires the same listing to mention that skill. Counts reflect the other filters. Include unknowns to keep listings with missing information.
- The default list shows tech roles. Select **Unclassified** or **Unrelated** under **Role** to review other postings.
- **Newest first** uses the provider’s posting date. **Posted** covers the last 1, 7, 15 or 30 days. If the date is missing, the row shows **Found** with the local discovery time. **Recently found** sorts all matches by discovery time.
- After the first refresh, **new since your last visit** filters for jobs FindChamba discovered since your previous visit, even if the employer posted them earlier. Opening a job clears its **New** badge without changing its discovery date.

**Show more jobs** adds up to 50 matches. Changing filters or sort order returns to the first 50. **Clear all** resets search filters and keeps your sort order, visibility settings and choice to see only new jobs.

## Review a job

Select a job to expand it in the list. **About this job** shows the location, seniority, skills mentioned, discovery date and source links. Select the row again, press **Escape** or use **Collapse** to close it.

<details>
<summary>View an expanded job in dark mode</summary>

![Expanded backend job showing the description, estimated seniority, skills, source timestamp and Apply on company site button](docs/job-details.png)

</details>

**Refreshed** shows when FindChamba finished its local refresh. **Seen on** below the application button shows the observation saved for that listing. An unchanged listing can keep an earlier timestamp, and a vacancy can close between snapshots. Hover over either time or focus it with the keyboard to see the date and time.

FindChamba uses [title, skill and experience rules](lib/match.ts) and [location clues](lib/location.ts). The employer’s level and title take priority over estimates from years of experience. Country matching is approximate. Confirm eligibility and requirements on the original posting.

**Apply on company site** opens the original link in a new tab and immediately marks the job **Applied**. You still need to submit the application on the employer’s site. Use **Undo** right away or **Undo applied** in the job details later.

## Manage visibility

Click **×** to dismiss a job. Use **Undo** right away or **Restore** in the job details later. Open **Visibility** beside the sort order to change which jobs appear. All three settings apply together.

| Setting | Effect |
| --- | --- |
| **Hide applied** | Hides jobs marked **Applied**, which stay visible by default. |
| **Show dismissed** | Brings dismissed jobs back into the list so you can review or restore them. |
| **Show blacklisted** | Shows jobs from hidden companies with a red flag. Hover over **Blacklisted** or expand the job to read your reason. |

New catalogs start with [five companies on the blacklist](migrations/004-blacklist.sql). Use **Blacklist company** in a job’s details or **Add company** on the **Blacklist** page to hide current and future jobs. Names match exactly after ignoring capitalization, spacing and punctuation.

On **Blacklist**, search for a company and click its name or reason to edit it. Press **Enter** or click outside to save, or **Escape** to cancel. Renaming a company changes which jobs are hidden. Use the trash icon or **Remove from blacklist** in a job’s details to remove a company.

## Sources and local data

Only **Refresh jobs** checks for updates. It reads seven daily [Stapply snapshots](https://data.stapply.ai/) from [ats-scrapers](https://github.com/kalil0321/ats-scrapers) covering Greenhouse, Ashby, Lever, Breezy HR, Recruitee, Teamtailor and Workable. It also checks [HiringRoom boards](sources/companies.json) directly.

On **Sources**, search by source, platform or method and filter by status. Click a column heading to cycle through ascending, descending and directory order. Expand a row for publication or check times, errors and links. **Partial** means some openings may be missing. Failed or incomplete checks keep earlier postings available. A successful full check retires absent listings. See the [contribution guide](sources/README.md) and [provider limits](lib/providers/README.md).

### Downloads and storage

FindChamba checks the daily manifest and skips completed snapshots with unchanged SHA-256 checksums. If all seven change, the next refresh downloads about 540 MB again. The server processes one Parquet file at a time with embedded DuckDB, deletes it after import or failure and clears interrupted downloads when reopening the catalog.

The server listens on loopback for one user. It creates `~/.local/share/findchamba/catalog.sqlite` on first use. To change the path, set `FINDCHAMBA_CATALOG_DB` to an absolute path outside the repository. Run one server per catalog.

The catalog stores your blacklist and which jobs you’ve opened, applied to or dismissed. All of this stays local, including the details of closed postings.

### Upgrading

The first complete snapshot for a platform replaces its old direct board listings. When upgrading a catalog from before the blacklist feature, the next manual refresh rechecks all seven snapshots once to pick up previously skipped jobs.

FindChamba leaves the legacy `findchamba.sqlite` database, its credentials and any `FINDCHAMBA_DB` override untouched.

## Verification

The [CI checks](.github/workflows/ci.yml) use synthetic provider responses and temporary SQLite files.

```sh
npm run typecheck
npm run lint
npm test
npm run build
```

Read [AGENTS.md](AGENTS.md) before contributing. The project license is still under consideration.
