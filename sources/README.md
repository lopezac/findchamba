# Contributing sources

The read-only Sources page and refresh process share the [snapshot list](../lib/model.ts) and [direct board directory](companies.json). Stapply provides Greenhouse, Ashby, Lever, Breezy HR, Recruitee, Teamtailor and Workable through [ats-scrapers](https://github.com/kalil0321/ats-scrapers). Contribute missing employers to its [company lists](https://github.com/kalil0321/ats-scrapers/tree/main/ats-companies). FindChamba maintains HiringRoom boards locally. Review [access and retention](../lib/providers/README.md) before changing coverage.

## Add a direct board

1. Follow the employer’s official careers link to its public board. Find its platform in [providers.json](providers.json). The part represented by `{board}` is the board identifier. Preserve its case.
2. Check the [adapter endpoint](../lib/providers/README.md) manually. Verify that it belongs to the employer and the adapter reads it. An empty board is fine.
3. Add one entry in alphabetical order to [companies.json](companies.json). For example, a fictional board at `https://jobs.lever.co/example` would use

   ```json
   { "name": "Example", "provider": "lever", "board": "example" }
   ```

4. Run `npm test` and include the public careers link in your pull request. No code change is needed for an existing platform. The directory rejects duplicate platform and board pairs, unsafe identifiers and blocked employers.

Restart the dev server or rebuild production to load a changed directory. Open Sources to inspect the entry. Click Refresh jobs to fetch listings.

## Add a direct platform

Check the provider’s access terms first. Add its name, collection method, public URL template and documentation link to [providers.json](providers.json). Implement its typed adapter in [careers.ts](../lib/providers/careers.ts), with a fixed host, bounded requests and Zod validation. Document attribution, retention, limits and incomplete coverage in the [provider guide](../lib/providers/README.md). Add a synthetic response to the [provider tests](../tests/providers.test.ts) and follow the [verification steps](../README.md#verification).

Never commit private exports, credentials or live job data.
