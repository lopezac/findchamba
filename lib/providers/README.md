# Provider access

Only a manual refresh reads the seven configured snapshots and [direct boards](../../sources/companies.json).

## Stapply snapshots

The [snapshot adapter](stapply.ts) reads the [manifest](https://storage.stapply.ai/jobs/v1/manifest.json) from [Stapply](https://data.stapply.ai/), published by [ats-scrapers](https://github.com/kalil0321/ats-scrapers). It accepts only `https://storage.stapply.ai/jobs/v1/{platform}/jobs.parquet` for Greenhouse, Ashby, Lever, Breezy HR, Recruitee, Teamtailor and Workable. The free daily downloads are separate from the paid API. The [terms](https://www.stapply.ai/terms) reviewed December 17, 2026 allow file downloads and prohibit excessive requests. CC0 covers Stapply’s rights in the dataset. Employers retain rights in their text. None of the seven selected platforms is one of the two sources that require additional attribution.

Each refresh makes at most one manifest request (4 MiB, 20 seconds) and one request per changed platform (512 MiB, 10 minutes, one million rows per file). Requests are sequential and redirects are rejected. A rate limit or Retry-After pauses Stapply across restarts. The server verifies byte length, SHA-256 and row count, streams selected [columns](https://github.com/kalil0321/ats-scrapers/blob/main/docs/JOB_SCHEMA.md) with embedded DuckDB, then deletes the file. Unchanged postings reuse stored classifications. The posting URL identifies the vacancy when specific enough. The original application link takes precedence for Apply. Job details credit Stapply and the platform.

Stale sources are skipped. A stale row preserves any earlier listing without claiming a new observation. Batches are saved as they arrive. Only a complete import retires absences and saves a reusable checksum. A failed or partial file is retried on the next refresh.

## Direct boards

The shipped directory uses HiringRoom. The other direct adapters remain available for individual boards. The [adapters](careers.ts) validate public listings and convert descriptions to bounded plain text. Original links remain unchanged. Details credit each platform. Collection methods and documentation links are also available in [providers.json](../../sources/providers.json).

| Platform | Endpoint | Coverage |
| --- | --- | --- |
| [Greenhouse](https://docs.greenhouse.io/job-board.html) | `boards-api.greenhouse.io/v1/boards/{board}/jobs?content=true` | Published openings in one request. Use first publication when supplied. |
| [Lever](https://github.com/lever/postings-api) | `api.lever.co/v0/postings/{board}?mode=json` | Up to three pages of 100 using skip and limit. Dates use posting creation time. |
| [Ashby](https://developers.ashbyhq.com/docs/public-job-posting-api) | `api.ashbyhq.com/posting-api/job-board/{board}?includeCompensation=true` | Listed jobs only. Dates reflect the last publication. |
| [Workable](https://help.workable.com/hc/en-us/articles/115012771647) | `apply.workable.com/api/v1/widget/accounts/{board}?details=true` | One public JSON response. Remote is explicit when telecommuting is true. |
| [HiringRoom](https://intercom.help/hiringroom/es/articles/5056778-potencia-la-marca-empleadora) | `{board}.hiringroom.com/portal/jobs` | Parse HTML and JSON-LD on up to three pages. A same-board redirect to `/jobs` selects the older portal, limited to one page. |

The [HiringRoom parser](hiringroom.ts) skips application forms and scripts. Legacy listings can lack descriptions and dates. The [terms](https://www.hiringroom.com/terminos_y_condiciones) reviewed on December 16, 2026 do not establish permission for third-party scraping or specify a retention period. Regional Greenhouse and Lever hosts are outside these adapters.

The [runner](../runner.ts) checks direct platforms concurrently with the snapshot import and serializes each platform’s requests. Local limits are one second between requests, two seconds for HiringRoom, a 20-second timeout and 4 MiB per HTML response. HTTP 429 and Retry-After pause the platform across restarts. A new refresh may reuse parsed pages for up to a minute without advancing their verification time. There are no scheduled requests.

Keep the catalog for personal discovery. Do not republish listings or collect applications. The local database keeps scanned postings, original links and classifications without expiry. Only cached responses expire. A full successful board scan retires absent listings. An explicit expiry hides a posting even if it still appears on the board. Errors and incomplete pagination leave prior listings available. Some boards can be stale until checked again.
