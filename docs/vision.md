# Product vision

A developer in Argentina checks several job boards every morning. The same employer posts a vacancy on two boards. Yesterday's results keep resurfacing, and some remote roles require living in another country. **Which jobs are new to me and worth opening today?**

FindChamba lets developers set up a profile once, run searches across job boards on demand and see each new opportunity once. A developer can use that daily flow indefinitely without recording a single application.

## People and responsibilities

- **Developers looking for work** in Argentina and the rest of Latin America are the initial audience. They choose sources, decide where to apply and control their own records.
- **Job boards and employers** publish openings and set conditions for access. Developers apply on the original sites.
- **Maintainers and contributors** keep integrations within provider limits and protect local history as the software evolves.

## What success looks like

On day one, two searches find the same vacancy on different boards. The developer sees one new job with both links. On day two, the developer restarts the app and clicks **Run all searches**. Only genuinely new opportunities appear by default. Yesterday's results are still available, including jobs the developer never opened.

Tracking is optional. A developer who chooses to track applications can manage every record in the browser, including records updated by an external agent. Status changes never determine whether a job is new.

Developers can check why a job matched, which location restrictions apply and where the listing lacks information. See the [user stories](user-stories.md) for acceptance criteria and [requirements](requirements.md) for shared rules.

## Boundaries

FindChamba is designed as a free, open-source, self-hosted web app with an English interface. One person uses it on localhost without a FindChamba account, paid subscription or central service. Searches start only at the developer's request.

The web app works independently of any agent. An external tool such as Codex CLI can work directly with the user's local data when authorized. Any email access or model use belongs to that tool. FindChamba has no built-in Gmail connection, AI provider, MCP server or custom CLI.

The product scope excludes shared accounts, hosted deployments, native apps, automatic applications, external notifications and CV storage or references. See the [backlog](backlog.md) for ideas outside this scope.
