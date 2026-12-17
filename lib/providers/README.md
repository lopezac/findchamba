# Provider access

FindChamba reads only the [configured employer boards](../../sources/companies.json) on manual refresh. The [adapters](careers.ts) validate public listings and convert descriptions to bounded plain text. Original links remain unchanged. Details credit each platform. Collection methods and documentation links are also available in [providers.json](../../sources/providers.json).

| Platform | Endpoint | Coverage |
| --- | --- | --- |
| [Greenhouse](https://docs.greenhouse.io/job-board.html) | `boards-api.greenhouse.io/v1/boards/{board}/jobs?content=true` | Published openings in one request. Use first publication when supplied. |
| [Lever](https://github.com/lever/postings-api) | `api.lever.co/v0/postings/{board}?mode=json` | Up to three pages of 100 using skip and limit. Dates use posting creation time. |
| [Ashby](https://developers.ashbyhq.com/docs/public-job-posting-api) | `api.ashbyhq.com/posting-api/job-board/{board}?includeCompensation=true` | Listed jobs only. Dates reflect the last publication. |
| [Workable](https://help.workable.com/hc/en-us/articles/115012771647) | `apply.workable.com/api/v1/widget/accounts/{board}?details=true` | One public JSON response. Remote is explicit when telecommuting is true. |
| [HiringRoom](https://intercom.help/hiringroom/es/articles/5056778-potencia-la-marca-empleadora) | `{board}.hiringroom.com/portal/jobs` | Parse HTML and JSON-LD on up to three pages. A same-board redirect to `/jobs` selects the older portal, limited to one page. |

The [HiringRoom parser](hiringroom.ts) skips application forms and scripts. Legacy listings can lack descriptions and dates. The [terms](https://www.hiringroom.com/terminos_y_condiciones) reviewed on December 16, 2026 do not establish permission for third-party scraping or specify a retention period. Regional Greenhouse and Lever hosts are outside these adapters.

The [runner](../runner.ts) checks platforms concurrently and serializes each platform’s requests. Local limits are one second between requests, two seconds for HiringRoom, a 20-second timeout and 4 MiB per HTML response. HTTP 429 and Retry-After pause the platform across restarts. A new refresh may reuse parsed pages for up to a minute without advancing their verification time. There are no scheduled requests.

Keep the catalog for personal discovery. Do not republish listings or collect applications. The local database keeps scanned postings, original links and classifications without expiry. Only cached responses expire. A full successful board scan retires absent listings. An explicit expiry hides a posting even if it still appears on the board. Errors and incomplete pagination leave prior listings available. Some boards can be stale until checked again.
