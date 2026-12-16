# Tzu

[Try the sandbox](https://tzu.web.app/demo.html) · [Set up Tzu](https://tzu.web.app/setup/) · [Privacy](https://tzu.web.app/privacy/)

Tzu lets a team test a proposed contract against past Jira Service Management requests, compare a counteroffer and monitor the terms they put into effect. Teams can also compare recurring lease payments and one-time delivery commitments against a schedule.

Forge hosts the workspace, storage, hourly checks and queues. Install on Confluence and connect Jira on the same site to review Jira Service Management requests. Each installation starts with its own private review history.

In **Test in Jira**, Tzu lists the service projects you can access. For service desk agents, it reads the selected project’s customer organizations and preselects a unique name match from the contract. Check the selection before previewing requests. Choose **Entire project** only when the contract covers everyone in that project. You can also match an existing customer field.

Existing installations need an admin to approve the Forge upgrade for the read-only `read:servicedesk.organization:jira-service-management` permission. Tzu uses it as the signed-in reviewer. Monitoring checks the organization ID on each request without reading the directory.

## How a review works

1. Start a review with pasted wording, local PDF, DOCX or TXT files, or a published Confluence page.
2. Confirm a measurable obligation. For service reviews, choose the Jira project, customer scope and review period. First replies require verified responders. Resolution uses Jira creation and resolution dates. For a schedule, confirm dates, currency and amounts.
3. **Impact** compares coverage, targets and known costs. **Evidence** shows the source or the underlying requests. **Counteroffer** recalculates alternatives and prepares revised wording.
4. **Decision** records a choice. The owner separately confirms when agreed terms take effect. **Report** produces a copy or PDF. Saved service reports belong to a specific run.
5. The dashboard lists reviews owned by the current user. After opt-in, Forge checks active commitments hourly. Notifications go to the owner's Tzu inbox.

Claude Sonnet 5.5 on Forge reads contract wording in context, identifies obligations, quotes the source and suggests matching Jira request types. It also interprets questions about a saved review, explains results, investigates monitoring alerts and drafts audience-specific notes. Tzu checks the quotes and verifies proposed changes against the question and the services in the review. The replay engine calculates the figures from recorded events. Rovo tools can inspect a permitted run, explore alternatives and create a private negotiation report on request. Only the owner can approve or activate terms. Tzu cannot sign or send a contract.

Tzu masks detected personal details before sending text to Forge AI or returning tool results to Rovo and MCP. It uses a bundled English language model and local checks for contact details, addresses and identifiers. Temporary references let Tzu verify quotes against the original source. The source stays available to authorised reviewers. The same checks run on copied wording, reports and PDFs. Automatic detection can miss details or mask ordinary wording, so review exports before sharing.

Use `TZU_AI=marketplace` on the licensed production app, `TZU_AI=production` on the shared judge app and `TZU_AI=development` for development. Redeploy the matching environment. Each paying installation has a USD 2 allowance per UTC calendar month. Trials have USD 0.50 once. The judge and development allowances remain USD 2 and USD 10 respectively for the life of each installation. When AI is unavailable, use **Review other terms** to continue manually.

An active agreement can have several linked obligations. Owners can review an amendment before switching the affected obligation, confirm deliveries and payments with an evidence reference, and reconcile monthly operating costs. Alerts stay in the owner's Tzu inbox.

**Forecasting** uses complete Jira months to estimate next month's request volume, then tests a confirmed roster against the current terms, proposal and counteroffer.

Owners can verify an uncertain first reply from **Evidence** after the deadline using a reference and reason. Each correction creates a new result. Active monitoring reuses a verification for up to seven days while the Jira request is unchanged. Review history includes an owner-only activity log. Reopening a draft as its owner renews its 30-day retention.

A Jira snapshot can be used for edits for seven days from collection. Accepting a proposal or recording a counteroffer retains a copy of that run, including its request keys, event timeline, decision and saved reports, until the date shown on Decision. Activation can extend this through the selected end date. A deferred decision alone does not extend retention. After seven days use **More actions → Refresh results** to make edits. Retained records remain available until their stated expiry with permission checks.

**More actions** includes a review question field for finding tickets, checking scope and trying a deadline. Confirming a proposed deadline updates the counteroffer locally. A separate decision activates agreed terms.

New saved service briefs preserve their wording and figures at the selected revision. Active monitoring reports use the selected month's verified counts and store aggregate revisions separately from the proposal. Tzu verifies current Jira access before showing a saved statement or detailed service alert.

For a new service review, the default period is the last complete month in the selected time zone. The time zone controls monthly boundaries and business hours. A 24/7 deadline counts elapsed minutes. Check **Evidence settings** to change how requests are grouped or record a different assumption. When the wording leaves an exception unclear, confirm the assumption before running.

**Review history → Reuse settings** fetches fresh Jira evidence. Tzu can prefill a confirmed mapping when the same clause still specifies the saved target and deadline, the scope and assumptions match, and both collections have the same verified service IDs and names. Review the proposed terms before running the comparison.

Resolution-only reviews skip comment collection. Switching to a first reply in either half of a comparison requires choosing responders and checking the replies before scoring. Jira collection, permission checks and monitoring follow paginated results. Large snapshots use compressed storage and resumable transfers.

## Payroll and shifts

In **Impact**, Tzu uses saved staffing figures and the shift forecast to price each option it can. **Test staffing** estimates hours when there is enough history. Use **Enter planned hours** for a manual estimate. A dash means the cost is unknown. Monthly payroll is optional and should exclude extra hours. Enter the team’s available extra hours before commitments so Tzu can subtract hours reserved for other contracts once.

An optional company-run command reads payroll and workforce systems directly. Only signed monthly totals go to the chosen Tzu review. Confluence supplies contract wording.

## Local preview

Use Node 24.24.0 as pinned in `.nvmrc`. Run the following commands from the repository root, alongside `package.json` and `manifest.yml`.

```sh
npm ci
npm run dev
```

Open the [empty dashboard](http://localhost:3001/) or the [populated workspace](http://localhost:3001/sample). Both keep local work in browser memory until reload. Real Jira and Confluence calls require the embedded Forge app. Run `npm run dev:site` from the same root for the [public preview](http://localhost:5173/) and [sandbox](http://localhost:5173/demo.html). The feature tour and sandbox run the same workspace as the Forge app, with in-memory data and no Atlassian bridge. Their support renewal uses a separate set of 100 requests, with 76, 87 and 95 replies on time at two, three and four hours respectively.

## Check the fictional sample

| Terms | On time | Outside scope | What changed |
| --- | --- | --- | --- |
| Current, four hours for each service | 95/100 | 0 | Five Integrations replies were late. |
| Proposal, two hours for Core alone | 88/90 | 10 | Both three-hour Core replies now miss. |
| Two hours for Core, four for Integrations | 93/100 | 0 | Seven replies miss. |
| Counteroffer, three hours for Core and four for Integrations | 95/100 | 0 | The rate meets the 95% target exactly. |

Choose **Northwind renewal**. Open **Excluded** and switch the outcome to **Missed**. Then decrease the Core deadline to two hours on **Counteroffer** and watch the rate drop to 93%. Restore it to three hours and save. The example uses fictional staffing figures. In a connected review Tzu checks staffing fields and team commitments before asking for missing figures.

## Verify the build

```sh
npm run lint
npm test
npm run build
npm run check:manifest
npm run test:e2e
```

The [checks workflow](.github/workflows/checks.yml) runs these commands on pull requests and pushes to main with bundled Chromium. Local browser tests use installed Chrome. With Playwright Chromium installed, set `TZU_CHROMIUM=bundled`. The offline manifest check validates resources against a separate temporary manifest and leaves the project identity untouched.

## Implementation map

| Path from the repository root | Responsibility |
| --- | --- |
| `src/app`, `src/web` | Native shell, Confluence action, Forge bridge and Jira setup |
| `src/workspace` | Shared React workspace, intake, dashboard, inbox and review navigation |
| `src/review`, `src/ui` | Shared review tabs, schedule editing, comparisons and reports |
| `src/forecast` | Demand backtests, working shifts, request queues and monthly forecast comparisons |
| `src/monitor` | Activation, payment and delivery confirmations, operating costs, hourly monitoring and private alerts |
| `src/engine`, `src/clauses` | Deterministic calculations and cited passage extraction |
| `src/integrations`, `src/evidence` | Authenticated reads, historical fields, event classification and resumable batches |
| `src/server`, `src/shared` | Server validation, caller access and typed transport |
| `src/storage`, `src/results`, `src/jobs`, `src/privacy` | Scoped records, saved runs, queue handling and lifecycle |
| `src/agent`, `src/reports` | Validated agent tools, decisions, shared report model and reusable views |
| `src/samples`, `site` | Fictional data, separate public page and walkthrough |
| `tests` | Engine, adapter, transport and browser checks |

The backend entry is `src/index.ts`. An esbuild step resolves `@/` imports to the generated `src/bundle.js` used by Forge. Vite builds the embedded app into `static/workspace` and the independent public site into `site/dist`. Generated output stays outside Git.

## Atlassian Rovo MCP

Tzu exposes three read-only tools through [Atlassian's Rovo MCP server](https://developer.atlassian.com/platform/forge/manifest-reference/modules/rovo-mcp/). In Rovo Studio, add the Tzu tools to an agent. Open a saved service result in Tzu and give the agent its link, including the `/runs/` part.

| Tool | What to ask |
| --- | --- |
| `tzu_scope` | Which services, months and targets does this result cover? |
| `tzu_compare` | How many requests would have met a four-hour deadline each month? |
| `tzu_deadlines` | Which of two, four or six hours met the target while keeping existing services covered? |

Use whole minutes for deadlines. A comparison changes one covered service on the same snapshot. An empty recommendation means no tested option confirmed the target. The caller needs access to the review and its evidence. A continuation cursor is valid only for the same caller, action and inputs. Tzu returns counts and service rules. Contract wording, request conversations, staffing costs and write actions stay outside these tools. A site administrator controls access from external MCP clients separately.

## Forge CLI

Use the root manifest for the free shared installation. The Marketplace build has its own registration and server-side licensing checks. Do not submit the shared app ID to Marketplace.

Set `ATLASSIAN_FORGE` to the Atlassian CLI executable to avoid conflicts with Foundry. After building, run `"$ATLASSIAN_FORGE" lint` and `"$ATLASSIAN_FORGE" deploy --environment development` from the repository root.

Keep credentials, customer records and local installation data outside Git.
