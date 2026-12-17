# Contributing sources

The read-only Sources page and the refresh process use the same [company directory](companies.json) and [platform list](providers.json). A company can have boards on several platforms. The original directory drew on job-radar, Remote Rocketship and remoteintech/remote-jobs.

## Add a company

1. Follow the employer’s official careers link to its public board. Find its platform in [providers.json](providers.json). The part represented by `{board}` is the board identifier. Preserve its case.
2. Check the [adapter endpoint](../lib/providers/README.md) manually. Verify that it belongs to the employer and the adapter reads it. An empty board is fine.
3. Add one entry in alphabetical order to [companies.json](companies.json). For example, a fictional board at `https://jobs.lever.co/example` would use

   ```json
   { "name": "Example", "provider": "lever", "board": "example" }
   ```

4. Run `npm test` and include the public careers link in your pull request. No code change is needed for an existing platform. The directory rejects duplicate platform and board pairs, unsafe identifiers and blocked employers.

Restart the dev server or rebuild production to load a changed directory. Open Sources to inspect the entry. Click Refresh jobs to fetch listings.

## Add a platform

Check the provider’s access terms first. Add its name, collection method, public URL template and documentation link to [providers.json](providers.json). Implement its typed adapter in [careers.ts](../lib/providers/careers.ts), with a fixed host, bounded requests and Zod validation. Document attribution, retention, limits and incomplete coverage in the [provider guide](../lib/providers/README.md). Add a synthetic response to the [provider tests](../tests/providers.test.ts) and follow the [verification steps](../README.md#verification).

Never commit private exports, credentials or live job data.
