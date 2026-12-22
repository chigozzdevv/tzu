# Tzu

Tzu compares contract terms with evidence from Jira and Confluence. A user can
test a counteroffer, record a decision and activate monitoring for agreed terms.

## Where to work

- Start with `src/web/` for the Forge workspace entry point, `src/workspace/` for
  intake and navigation, and `src/review/` for the review tabs.
- Follow `src/index.ts` into `src/server/` for resolvers, `src/storage/` for saved
  reviews and `src/monitor/` for checks on active commitments.
- `site/` contains the public website and sandbox. Keep sample data out of live
  reviews. Local workspace edits disappear on reload.
- Use `@/` imports for internal modules. Use lowercase kebab-case with at most
  two hyphens per name in the paths checked by `scripts/check-paths.mjs`.

## Review rules

- Keep `src/engine/` pure. `src/forecast/` can depend on the engine. Keep Forge,
  network calls and Node APIs outside both. AI extracts terms and citations.
  The calculation code determines the results.
- Compare alternatives against the same evidence and clock. Preserve missing
  data and provisional periods. Show estimates as estimates.
- Keep reviews private by default. Check source permissions on the server and
  preserve masking in previews, reports and tool responses.
- Keep Rovo and MCP behaviour aligned with `resources/rovo/prompt.txt`. Saving a
  new review or generating a report requires a preview and explicit confirmation.
  Trying a counteroffer must leave active monitoring unchanged.

## Verification

Use the Node version in `.nvmrc` and run `npm ci` from the root on a fresh checkout.

- Start the workspace with `npm run dev` or the website with `npm run dev:site`.
- For code changes, run `npm run lint`, `npm test`, `npm run build` and then
  `npm run check:manifest`. For UI changes, run `npm run test:e2e` with Chrome
  or set `TZU_CHROMIUM=bundled` for installed Playwright Chromium.
- After building, run `node scripts/build-forge.mjs --marketplace --check` to
  verify licensed packaging offline. See `.github/workflows/checks.yml` for CI.

## Forge and Git

- The tracked `manifest.yml` belongs to the shared app. Preserve its ID and
  keep licensing out of it. For a licensed release, set `TZU_MARKETPLACE_ID`
  to the separate UUID, run `npm run build:marketplace` and deploy only from
  the printed release directory. Preserve privacy cleanup after expiry.
- Keep `.tzu/`, contract files, provider credentials, private keys and pairing
  codes out of Git. Connector previews run locally. Adding `--send` transmits
  signed totals to the paired review.
