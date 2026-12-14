# Tzu Contracts

Test a proposed first-response commitment against the same past requests before agreeing to it. The first release connects a published Confluence page with one Jira Service Management project on the same site.

**Forge development build.** Tzu Contracts is registered and installed on a temporary Atlassian development site with Confluence and Jira Service Management. The [live verification record](tzu/tests/live/roundtrip.md) covers the checks against seeded data, the manual assumptions and the remaining production checks.

## Local preview

Use Node 24.24.0 as pinned in `.nvmrc`. From the repository root run

```sh
cd tzu
npm ci
npm run dev
```

Open [the workspace](http://localhost:3001/) for the fictional Northwind renewal. When loaded directly it uses memory only. An Atlassian Frame connects the interface to the Forge backend. Run `npm run dev:site` inside `tzu/` in a second terminal for the [public preview](http://localhost:5173/) and [guided demo](http://localhost:5173/demo.html).

## Check the fictional sample

| Terms | On time | Outside scope | What changed |
| --- | --- | --- | --- |
| Current, four hours for each service | 95/100 | 0 | Five Integrations replies were late. |
| Draft, two hours for Core alone | 88/90 | 10 | Both three-hour Core replies now miss. |
| Two hours for Core, four for Integrations | 93/100 | 0 | Seven replies miss. |
| Counteroffer, three hours for Core and four for Integrations | 95/100 | 0 | The rate meets the 95% target exactly. |

Open the ten exclusions and two new misses. Inspect the event times. Re-enable Integrations and run the comparison, then choose **Find a counteroffer**. Generate a report from the saved run. Reloading clears sample work.

## Verify the build

```sh
npm run lint
npm test
npm run build
npm run check:manifest
npm run test:e2e
```

Browser tests use locally installed Chrome. With Playwright Chromium installed, set `TZU_CHROMIUM=bundled`. The offline manifest check validates resources against a separate temporary manifest and leaves the project identity untouched.

## Implementation map

| Path inside `tzu/` | Responsibility |
| --- | --- |
| `src/app`, `src/web` | Native shell, Confluence action, authenticated React screens and navigation |
| `src/engine`, `src/clauses` | Deterministic calculations and cited passage extraction |
| `src/integrations`, `src/evidence` | Authenticated reads, historical fields, event classification and resumable batches |
| `src/server`, `src/shared` | Server validation, caller access and typed transport |
| `src/storage`, `src/results`, `src/jobs`, `src/privacy` | Scoped records, saved runs, queue handling and lifecycle |
| `src/agent`, `src/reports`, `src/ui` | Validated agent tools, decisions, shared report model and reusable views |
| `src/samples`, `site` | Fictional data, separate public page and walkthrough |
| `tests` | Engine, adapter, transport and browser checks |

The backend entry is `src/index.ts`. An esbuild step resolves `@/` imports to the generated `src/bundle.js` used by Forge. Vite builds the embedded app into `static/workspace` and the independent public site into `site/dist`. Generated output stays outside Git.

## Guides

- [Installation and configuration](tzu/docs/install.md)
- [Live verification record](tzu/tests/live/roundtrip.md)
- [Public page review](tzu/docs/design.md)
- [Product and simulation rules](tzu.md)
- [Original layout proposal](STRUCTURE.md)
- [Printable folder map](output/pdf/tzu-project-structure.pdf)

## Forge CLI

From the repository root, install the Atlassian CLI separately to avoid a name collision with Foundry.

```sh
npm install --prefix .tools/atlassian --save-exact @forge/cli@16.1.0
export ATLASSIAN_FORGE="$PWD/.tools/atlassian/node_modules/.bin/forge"
```

Keep credentials, customer records and local installation data outside Git.
