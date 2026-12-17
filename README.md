# Tzu

[Try the sandbox](https://tzu.web.app/demo.html) · [Set up Tzu](https://tzu.web.app/setup/) · [Privacy](https://tzu.web.app/privacy/)

Tzu checks proposed contracts against a team’s delivery history, service records and costs. Compare a different deadline or price, see the evidence behind the result and monitor agreed delivery targets, service levels and payments.

Forge hosts the workspace, storage, hourly checks and queues. Install on Confluence and connect Jira on the same site to check project work and service requests. Each installation starts with its own private review history.

For service deadlines, Tzu looks for an exact customer match in the service projects you can access. A clear resolution target can go straight to a preview. Use **Review evidence** to check the selection. If there are several commitments, select one in **Impact** and choose **Test in Jira**. Choose **Entire project** only when the contract covers everyone in that project. You can also match an existing customer field.

Existing installations need an admin to approve the Forge upgrade for the read-only `read:servicedesk.organization:jira-service-management` permission. Tzu uses it as the signed-in reviewer. Monitoring checks the organization ID on each request without reading the directory.

## How a review works

1. Start a review with pasted wording, local PDF, DOCX or TXT files, or a published Confluence page.
2. Tzu identifies the commitments and checks the evidence it can find. Resolve any missing terms or ambiguous sources. First replies require verified responders. Resolution uses Jira creation and resolution dates. For a schedule, confirm dates, currency and amounts.
3. **Impact** shows what Tzu can verify as evidence arrives. It keeps the contract terms visible when a source is missing and leaves unverified performance and costs out of the comparison. **Evidence** shows the source, underlying tickets and exclusions. **Counteroffer** recalculates alternatives and prepares revised wording.
4. **Decision** records a choice. The owner separately confirms when agreed terms take effect. **Report** produces a copy or PDF. Saved service reports belong to a specific run.
5. The dashboard lists reviews owned by the current user. After opt-in, Forge checks active commitments hourly. Notifications go to the owner's Tzu inbox.

Claude Sonnet 5.5 on Forge reads contract wording in context, identifies obligations, quotes the source and suggests matching Jira request types. It also interprets questions about a saved review, explains results, investigates monitoring alerts and drafts audience-specific notes. Tzu checks the quotes and verifies proposed changes against the question and the services in the review. The replay engine calculates the figures from recorded events. Rovo tools can inspect a permitted run, explore alternatives and create a private negotiation report on request. Only the owner can approve or activate terms. Tzu cannot sign or send a contract.

Tzu masks detected personal details before sending text to Forge AI or returning tool results to Rovo and MCP. It uses a bundled English language model and local checks for contact details, addresses and identifiers. Temporary references let Tzu verify quotes against the original source. The source stays available to authorised reviewers. The same checks run on copied wording, reports and PDFs. Automatic detection can miss details or mask ordinary wording, so review exports before sharing.

When AI is unavailable, use **Review other terms** to enter the details manually.

An active agreement can have several linked obligations. Owners can review an amendment before switching the affected obligation, confirm deliveries and payments with an evidence reference, and reconcile monthly operating costs. Alerts stay in the owner's Tzu inbox.

**Forecasting** uses complete Jira months to estimate next month's request volume, then tests a confirmed roster against the current terms, proposal and counteroffer.

Owners can verify an uncertain first reply from **Evidence** after the deadline using a reference and reason. Each correction creates a new result. Active monitoring reuses a verification for up to seven days while the Jira request is unchanged. Review history includes an owner-only activity log. Reopening a draft as its owner renews its 30-day retention.

A Jira snapshot can be used for edits for seven days from collection. Accepting a proposal or recording a counteroffer retains a copy of that run, including its request keys, event timeline, decision and saved reports, until the date shown on Decision. Activation can extend this through the selected end date. A deferred decision alone does not extend retention. After seven days use **More actions → Refresh results** to make edits. Retained records remain available until their stated expiry with permission checks.

**More actions** includes a review question field for finding tickets, checking scope and trying a deadline. Confirming a proposed deadline updates the counteroffer locally. A separate decision activates agreed terms.

New saved service briefs preserve their wording and figures at the selected revision. Active monitoring reports use the selected month's verified counts and store aggregate revisions separately from the proposal. Tzu verifies current Jira access before showing a saved statement or detailed service alert.

For a new service review, the default period is the last complete month in the selected time zone. The time zone controls monthly boundaries and business hours. A 24/7 deadline counts elapsed minutes. Check **Evidence settings** to change how requests are grouped or record a different assumption. When the wording leaves an exception unclear, confirm the assumption before running.

**Review history → Reuse settings** fetches fresh Jira evidence. Tzu can prefill a confirmed mapping when the same clause still specifies the saved target and deadline, the scope and assumptions match, and both collections have the same verified service IDs and names. Review the proposed terms before running the comparison.

Resolution-only reviews skip comment collection. Switching to a first reply in either half of a comparison requires choosing responders and checking the replies before scoring. Jira collection, permission checks and monitoring follow paginated results. Large snapshots use compressed storage and resumable transfers.

## Project delivery

When a clause calls for 15 features in six weeks, Tzu looks for the project and work type in Jira. If the clause names a Confluence plan, a unique, accessible page with that title can supply a reference such as `Jira project APP`. The owner can inspect the matching tickets in **Evidence** and change the comparison. **Counteroffer** tests a different quantity or deadline on the same history. Saving a decision pins the terms and evidence. Tzu checks access again when you reopen the decision or export its report.

Tzu compares up to 12 complete periods of equal length in the last 182 UTC days. It needs at least three periods, recorded completions and usable dates to assess the deadline. Work of the same type already in progress or due within the window counts once toward demand. Other work appears separately. Estimates, completion times, sprint points and linked pull requests appear when available. A merge counts as delivery only for a commitment to merge pull requests. The comparison assumes similar work and staffing. The model can select a bar chart, a trend, a cumulative comparison or a table. Tzu calculates the values and uses the same colours in the workspace and PDF.

Once the parties agree, record the choice in **Decision** and confirm the terms separately. Choose which Jira tickets count. The default counts new tickets of the agreed type created after activation. You can also narrow the work to a parent, label or specific tickets, or include matching completions across the project. Only completions within the agreed window count. With alerts enabled, Tzu checks hourly for blocked or overdue work, changes in scope, progress against the target and the deadline. A missing source or lost access triggers a verification problem. Merge targets use signed daily totals starting on the next full UTC day.

### Direct Bitbucket evidence

Tzu can check linked development activity in Jira without a separate connection. For repository totals, use a company runner with read access to Bitbucket Cloud.

1. Run `npm run operations -- keygen` on the runner. Keep the private key there. In **Connect evidence sources**, enter the public key and team. Store the pairing code on the runner as `TZU_PAIRING`.
2. Set `BITBUCKET_REPOSITORY` to `workspace/repository`. For private repositories set `BITBUCKET_TOKEN` to a read-only bearer token with pull request access.
3. Preview with `npm run operations -- bitbucket APP`, replacing `APP` with the project key. Add `--send` to sign and send the daily merge counts and open total to the paired review. Schedule this daily after midnight UTC. Tzu uses only snapshots covering the last complete UTC day. Repository names, authors and code stay off the review.

## Payroll and shifts

In **Impact**, Tzu uses saved staffing figures and the shift forecast to price each option it can. **Test staffing** estimates hours when there is enough history. Use **Enter planned hours** for a manual estimate. A dash means the cost is unknown. Monthly payroll is optional and should exclude extra hours. Enter the team’s available extra hours before commitments so Tzu can subtract hours reserved for other contracts once.

Delivery comparisons can use signed Gusto payroll and Deputy hours for the same month to estimate labour costs when Jira estimates are complete. An optional company-run command reads payroll and workforce systems directly. Only signed monthly totals go to the chosen Tzu review. Confluence supplies contract wording.

## Local preview

Use Node 24.24.0 as pinned in `.nvmrc`. Run the following commands from the repository root, alongside `package.json` and `manifest.yml`.

```sh
npm ci
npm run dev
```

Open the [empty dashboard](http://localhost:3001/) or the [populated workspace](http://localhost:3001/sample). Both keep local work in browser memory until reload. Real Jira and Confluence calls require the embedded Forge app. Run `npm run dev:site` from the same root for the [public preview](http://localhost:5173/) and [sandbox](http://localhost:5173/demo.html). The feature tour and sandbox run the same workspace as the Forge app, with in-memory data and no Atlassian bridge. The [sandbox sources](https://tzu.web.app/setup/#sources) cover public Jira Data Center bugs, priority 2 incidents from the [UCI event log](https://doi.org/10.24432/C57S4H) by Amaral, Fantinato and Peres ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), reduced to identifiers and opening and resolution times), and the final two years of the Cleburne lease. Proposals, counteroffers and Rovo replies are illustrative. Monitoring replays use separate local reviews.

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
| `src/investigation` | Source-bound delivery plans, evidence selection, owner choices and access checks |
| `src/integrations`, `src/evidence` | Authenticated reads, historical fields, event classification and resumable batches |
| `src/server`, `src/shared` | Server validation, caller access and typed transport |
| `src/storage`, `src/results`, `src/jobs`, `src/privacy` | Scoped records, saved runs, queue handling and lifecycle |
| `src/agent`, `src/reports` | Validated agent tools, decisions, shared report model and reusable views |
| `src/samples`, `site` | Fictional data, separate public page and walkthrough |
| `tests` | Engine, adapter, transport and browser checks |

The backend entry is `src/index.ts`. An esbuild step resolves `@/` imports to the generated `src/bundle.js` used by Forge. Vite builds the embedded app into `static/workspace` and the independent public site into `site/dist`. Generated output stays outside Git.

## Try Tzu in Rovo and Atlassian MCP

Open [Tzu in Atlassian](https://tzu.web.app/install) as a site admin and select **Get app**. Install Tzu in Confluence and connect Jira on the same site for delivery and service evidence. The [first review walkthrough](https://tzu.web.app/setup/#walkthrough) uses a public lease and works without Jira. Each installation has separate reviews. The public sandbox has no access to them.

**Rovo Chat.** Use a site with Rovo Chat, such as a [Forge demo site](https://developer.atlassian.com/platform/forge/provision-a-demo-development-site/). The Cloud Developer Bundle excludes Rovo Chat. Open **Ask Rovo → Browse agents → Tzu**. Paste the contract text, a published Confluence link or an existing Tzu review link. Ask “What changes over 12 months if monthly rent is $21,000?” For a delivery review, try “What if we delivered 10 items in 56 days instead?” To build your own agent, add the same tools in Rovo Studio.

**External MCP clients.** A site admin opens **Atlassian Administration → Apps → Sites → your site → Connected apps → Tzu → Enable tools**. For the shared installation, use `https://mcp.atlassian.com/forge/c9a9806c-01dd-4f04-826e-0e56fbf10015`. The Marketplace registration has a different URL. Sign in, select your site, check the permissions and refresh the tool list. External access is optional and controlled separately on each installation. See [Atlassian’s MCP guide](https://developer.atlassian.com/platform/forge/manifest-reference/modules/rovo-mcp/).

| Shared action | What it does |
| --- | --- |
| `tzu_read` | Previews new text or a published Confluence page, saves a private review after confirmation, or reads a saved source in batches of five masked passages. |
| `tzu_context` | Checks service scope, dates and gaps, delivery history and commitments, or the saved financial schedule. |
| `tzu_simulate` | Compares saved scenarios and permitted costs. Try service `minutes`, delivery `quantity` and `days`, or a different rent or delivery `amount`. |
| `tzu_optimize` | Tests service deadlines with existing coverage, checks delivery alternatives, or compares saved prices. A missing recommendation does not establish feasibility. |
| `tzu_report` | Asks for confirmation before saving a private service or delivery report or generating a financial summary. Export a PDF from **Report** in Tzu. |

Start a review with `tzu_read` and one source. Pass exact wording in `contract_text` (up to 120,000 characters), including `file_name` for a complete text extraction, or use `confluence_url` for a published page on the connected site. Clients that cannot extract the full document can use **New review** in Tzu. The client sees any text or files shared with it before Tzu masks detected personal details.

Show the masked preview and ask before saving. After the user agrees, repeat the same input with `confirmed=true` and the returned `operation_id` within ten minutes. The confirmation applies only to that source and caller. Pass the returned `url` to `tzu_context` as `result_url`. Tzu can check a single clear delivery commitment, estimate a price or preview an explicit project-wide resolution target against the previous full UTC month. If a comparison needs a choice, open the returned review to confirm it. To delete a review you own, use **⋯ → Delete review** on the dashboard.

To continue a saved comparison, use the review or result address as `result_url`. Keep `/schedule` for a financial comparison and `/runs/…` to select a service result. If a review has several kinds of evidence, choose `mode` only when needed. Use a listed service when several are covered. To restrict a service search, pass `times` as up to 20 comma-separated deadlines in whole minutes. Follow `next_offset` for more passages. When a check returns `continue`, repeat the same action and inputs with its `cursor` when provided.

Only the owner can request reports, delivery assessments or financial schedules. Shared service results respect evidence and finance permissions. A report request requires a specific service result or one unambiguous assessment. First omit `confirmed` and `operation_id`. Show the owner the proposed action and the selected result. After explicit approval, repeat with `confirmed=true` and the returned `operation_id` within ten minutes. Reuse that reference for retries. These tools cannot approve terms, activate monitoring or send a report.

## Forge CLI

The root manifest is for the shared installation. The Marketplace build uses a separate app ID and checks licences on the server.

Set `TZU_AI` for the target Forge environment and redeploy. Tzu tracks AI usage separately for each installation.

| Installation | `TZU_AI` | AI allowance |
| --- | --- | --- |
| Development | `development` | USD 10 for the life of the installation |
| Shared production | `production` | USD 2 for the life of the installation |
| Marketplace trial | `marketplace` | USD 0.50 once |
| Paid Marketplace | `marketplace` | USD 2 per calendar month in UTC |

Set `ATLASSIAN_FORGE` to the Atlassian CLI executable to avoid conflicts with Foundry. After building, run `"$ATLASSIAN_FORGE" lint` and `"$ATLASSIAN_FORGE" deploy --environment development` from the repository root.

Keep credentials, customer records and local installation data outside Git.
