# Tzu

Tzu lets a team test a proposed contract against past Jira Service Management requests, compare a counteroffer and monitor the terms they put into effect. Teams can also compare recurring lease payments and one-time delivery commitments against a schedule.

**Development installation** — Forge hosts the workspace, storage, scheduled checks and queues on a temporary Atlassian development site with Confluence and Jira. [Installation and scope](tzu/docs/install.md) explains what the owner must verify. The [workspace verification record](tzu/tests/live/workspace.md) separates installed checks from local tests.

## How a review works

1. Start a review with pasted wording, local PDF, DOCX or TXT files, or a published Confluence page.
2. Confirm a measurable obligation. For service reviews, map the customer, time zone, project, roster and request types. For a schedule, confirm dates, currency and amounts.
3. **Impact** compares coverage, targets and known costs. **Evidence** shows the source or the underlying requests. **Counteroffer** recalculates alternatives and prepares revised wording.
4. **Decision** records a choice. The owner separately confirms when agreed terms take effect. **Report** produces a copy or PDF. Saved service reports belong to a specific run.
5. The dashboard lists reviews owned by the current user. After opt-in, Forge checks active commitments hourly. Notifications go to the owner's Tzu inbox.

When enabled, Claude Sonnet 5.5 on Forge identifies obligations and quotes the relevant wording. It suggests matches for real request types, explains results, investigates monitoring alerts and drafts audience-specific notes. Tzu verifies the quotes, checks proposed deadlines against Jira history and requires confirmation of the scope, clock and target. The replay engine calculates the figures. Rovo tools can inspect a permitted run, explore deadlines and create a private negotiation report on request. Only the owner can approve or activate terms. Tzu cannot sign or send a contract.

**Forecasting** uses complete Jira months to estimate next month's request volume, then tests a confirmed roster against the current terms, proposal and counteroffer. The [engineering record](tzu/docs/engineering.md) explains the evidence thresholds, monthly accuracy checks, limitations and verification history.

Jira collection, permission checks and monitoring follow paginated results. Large snapshots use compressed storage and resumable transfers. The [installation guide](tzu/docs/install.md) describes platform constraints and the development budget.

## Local preview

Use Node 24.24.0 as pinned in `.nvmrc`. If your default Node version differs, follow the [local tool setup](tzu/docs/install.md#local-development-tools). From the repository root run

```sh
cd tzu
npm ci
npm run dev
```

Open the [empty dashboard](http://localhost:3001/) or the [populated workspace](http://localhost:3001/sample). Both keep local work in browser memory until reload. Real Jira and Confluence calls require the embedded Forge app. Run `npm run dev:site` inside `tzu/` for the [public preview](http://localhost:5173/) and [isolated renewal walkthrough](http://localhost:5173/demo.html).

## Check the fictional sample

| Terms | On time | Outside scope | What changed |
| --- | --- | --- | --- |
| Current, four hours for each service | 95/100 | 0 | Five Integrations replies were late. |
| Proposal, two hours for Core alone | 88/90 | 10 | Both three-hour Core replies now miss. |
| Two hours for Core, four for Integrations | 93/100 | 0 | Seven replies miss. |
| Counteroffer, three hours for Core and four for Integrations | 95/100 | 0 | The rate meets the 95% target exactly. |

Choose **Northwind renewal**. Open **Excluded** and switch the outcome to **Late**. Then decrease the Core deadline to two hours on **Counteroffer** and watch the rate drop to 93%. Restore it to three hours and save. The example uses fictional staffing figures. In a connected review Tzu checks [staffing fields and team commitments](tzu/docs/install.md#costs-and-capacity) before asking for missing figures.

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
| `src/review`, `src/ui` | Shared review tabs, schedule editing, comparisons and reports |
| `src/forecast` | Demand backtests, working shifts, request queues and monthly forecast comparisons |
| `src/monitor` | Activation, hourly monitoring, live results and private alerts |
| `src/engine`, `src/clauses` | Deterministic calculations and cited passage extraction |
| `src/integrations`, `src/evidence` | Authenticated reads, historical fields, event classification and resumable batches |
| `src/server`, `src/shared` | Server validation, caller access and typed transport |
| `src/storage`, `src/results`, `src/jobs`, `src/privacy` | Scoped records, saved runs, queue handling and lifecycle |
| `src/agent`, `src/reports` | Validated agent tools, decisions, shared report model and reusable views |
| `src/samples`, `site` | Fictional data, separate public page and walkthrough |
| `tests` | Engine, adapter, transport and browser checks |

The backend entry is `src/index.ts`. An esbuild step resolves `@/` imports to the generated `src/bundle.js` used by Forge. Vite builds the embedded app into `static/workspace` and the independent public site into `site/dist`. Generated output stays outside Git.

## Guides

- [Engineering record and verification](tzu/docs/engineering.md)
- [Installation and configuration](tzu/docs/install.md)
- [Workspace verification](tzu/tests/live/workspace.md)
- [Earlier replay checks](tzu/tests/live/roundtrip.md)
- [Public page review](tzu/docs/design.md)
- [Product and simulation rules](tzu.md)
- [Original layout proposal](STRUCTURE.md)
- [Printable folder map](output/pdf/tzu-project-structure.pdf)

## Forge CLI

The [local tool setup](tzu/docs/install.md#local-development-tools) keeps Node and the Atlassian CLI in `~/.local/share/tzu/tools`. Use `"$ATLASSIAN_FORGE"` for deployments so Foundry can keep the `forge` command.

Keep credentials, customer records and local installation data outside Git.
