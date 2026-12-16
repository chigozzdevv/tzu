# Tzu engineering record

Keep this record with changes to the product. Each entry should name the decision it supports, the evidence it uses, how it can fail, and what was verified. Keep customer wording, Jira records and credentials out of this file.

## 16 December 2026 · What can a connected agent read?

The [MCP adapter](../src/agent/mcp.ts) takes a saved result link as a reference. It never visits a user-supplied address. It checks the installation, Forge principal, review membership, evidence grant and live Jira access before returning aggregate results. The only allowed actions inspect scope, compare deadlines and test counteroffers. They use the same engine as the workspace, without a model call. Tests cover revoked permissions, forged inputs, changed installations, bounded candidate lists and continuation across 241 requests.

The offline Forge validator predates the required app-level Rovo metadata. The local check validates those fields separately and checks the MCP allowlist. Forge CLI validates the original manifest in full.

## 16 December 2026 · Can a new site install and run a review?

An existing administrator used the shared installation link on a separate Cloud Developer Bundle site. Production 2.0.0 connected to Confluence and Jira and opened an empty dashboard. The test covered a new installation under the same account. It did not exercise an independent administrator, historical Jira data or production Rovo. The [developer bundle lacks Rovo](https://community.developer.atlassian.com/t/rovo-agents-chat-not-appearing-on-new-cloud-developer-bundle-site-cant-test-forge-rovo-agent-rovo-mcp-app-for-codegeist/104157/2). Use a [Rovo-enabled demo site](https://developer.atlassian.com/platform/forge/provision-a-demo-development-site/) for agent checks.

Forge AI identified the submission deadline and separated two annual rent periods from [a public lease, §1.06](https://www.sec.gov/Archives/edgar/data/1645260/000149315222024814/ex10-1.htm). After entering the first payment dates and the prior rate, the base rent comparison rose from USD 249,256.44 to USD 256,734.12. The saved comparison and report both showed USD 7,477.68 after reopening the selected term. No decision was recorded.

This check exposed a truncated title when a pasted heading contained initials. The [browser regression](../tests/browser/sample.spec.ts) covers initials, section numbers and the first sentence of a clause. The fix applies to new reviews and leaves saved sources intact.

## AI usage controls

Each installation shares its allowance across all users, reviews and model calls, including in-app questions. To turn off paid calls, unset `TZU_AI` in the affected environment and redeploy. Keep the ledger on redeploy. Deleting a review does not restore its spent allowance.

| Registration and environment | `TZU_AI` | Allowance per installation |
| --- | --- | --- |
| Licensed production with an active paid license | `marketplace` | USD 2 each UTC calendar month |
| Licensed production with an active trial or unknown evaluation status | `marketplace` | USD 0.50 once |
| Shared production for judges | `production` | USD 2 once |
| Development | `development` | USD 10 once |

Marketplace mode checks the server license before each call. An inactive or missing license disables calls. A confirmed subscription gets its own monthly ledger. Settlement uses the month of the reservation even when the response arrives after midnight. Monthly records expire after 65 days. Trial and judge balances have no automatic refill.

The [budget check](../src/agent/budget.ts) reserves USD 0.10 before each request and reconciles reported usage at the [Sonnet 5.5 rates](https://developer.atlassian.com/platform/forge/runtime-reference/forge-llms-api-pricing/). Missing usage retains the reservation. The estimate is specific to the configured model and rates. Review the rates before switching models. Forge also applies its own hourly quota across installations. A new installation has separate Forge storage, so this limit does not cap the combined cost of every site.

[Resolver tests](../tests/reviews/replay.test.ts) cover disabled and mismatched environments, trial exhaustion, subscription renewal, judge exhaustion across months, competing reservations and usage reconciliation. Manual review remains available when AI calls stop.

The model reads relevant amendments alongside each section. An incomplete reading cannot supply terms from an earlier section. Tzu checks quotes and time values against their source and withholds withdrawn targets. For in-app questions the model receives the question, service identifiers and labels, metric and clock type. The server checks any proposed changes against that question. The client replays the saved evidence for a preview. A user must explicitly accept a new test.

## 16 December 2026 · Can the owner reconcile a closed month against the estimate?

A [controlled integration test](../tests/reviews/replay.test.ts) runs the Gusto and Deputy adapters with local responses, signs the aggregates and passes them through the ingestion handler for an activated review. Preview leaves the journal empty. After saving, the journal shows USD 10,350 and 45 hours against USD 10,200 and 40 hours planned. The [provider checks](../tests/evidence/operations.test.ts) reject partial payroll and unapproved time. Live provider access remains unverified.

## 16 December 2026 · Can resolution history support a staffing forecast?

Resolution reviews skip comment collection. Requiring a complete comment timeline prevented valid resolution history from reaching the staffing simulator. Collection, simulation and monthly monitoring now accept an explicit open status or a recorded resolution between creation and the observation cutoff. First reply still requires complete comment evidence. Either path withholds the forecast for gaps, uncertain customer scope or missing service types.

The [resolver test](../tests/reviews/replay.test.ts) follows 183 requests through a six-month collection, simulation, approval, activation and the next monthly update without reading comments. [Browser tests](../tests/browser/forecast.spec.ts) exercise both metrics. In a separate replay of 1,324 historical helpdesk cases, the May 2011 median was 127 requests with 134 observed. That comparison checks demand only. The [staffing simulation](../src/forecast/simulate.ts) depends on the supplied shifts and handling times.

## 15 December 2026 · Can a reviewer use all five Rovo actions?

On development 2.27.0 the Tzu Contracts agent read version 1 of a fictional review and inspected two first-reply requests from June 2025. Its service identifiers, period, time zone and 95% target matched the saved run. A 1,234-minute simulation for one service changed two misses into one miss and one unverified reply. The optimizer evaluated 90, 180 and 1,234 minutes. None established compliance. The owner confirmed one private negotiation brief. Following the returned link opened revision 2 for the same run. This check exercised all five actions. Live continuation across a large review still needs verification.

## 15 December 2026 · What does extra coverage cost?

Use verified rates, currency, capacity and scenario hours from the saved terms, the contract, Jira, a matching team or an eligible forecast. Confluence staffing tables can supply explicit amounts and units. A quoted price, response deadline or general work log cannot supply extra labor hours. The owner can inspect the source of each figure, change it or cancel.

The estimate checks for signed monthly totals when opened. A matching Gusto payroll establishes USD. The owner must confirm the scope of payroll and dedicated Deputy shifts before using the amounts. Ordinary shifts do not imply spare capacity. Live provider reads remain unverified.

Extra coverage is the hourly cost multiplied by the extra hours. The monthly total also needs a known staffing base. When that base is missing, comparisons use extra coverage only and omit total cost variance against actual expenses. [Pricing tests](../tests/engine/options.test.ts), [source tests](../tests/reviews/estimates.test.ts) and [browser flows](../tests/browser/staffing.spec.ts) cover these distinctions.

Forge development 2.28.0 includes `42179e4`. The isolated build passed 139 automated tests and 23 browser checks. On the fictional review the dialog asked for currency, hourly cost and extra hours. Two hours at GBP 25 showed GBP 50 per month. Cancelling and reopening the dialog cleared the preview and left the review unchanged.

## 15 December 2026 · What does the development installation verify?

Forge development 2.27.0 ran the app from `34df639`. The installation listed Jira and Confluence as up to date. Verification used fictional reviews. The checks left the existing decisions and alert settings in place.

| Question | Evidence | Remaining limit |
| --- | --- | --- |
| Can Rovo read a protected review? | The Tzu Contracts agent received a review ID and returned version 1 and the matching first passage. The [adapter](../src/agent/rovo-adapter.ts) uses the Forge principal. | The CLI returned no separate trace for this initial read. The subsequent five-action check is recorded above. |
| Does a review lead to its evidence? | In Chrome the saved review showed two misses. View evidence opened the two filtered requests and their event timeline. Counteroffer presented each deadline. Report exposed separate copy, PDF and save actions. | [Browser tests](../tests/browser/sample.spec.ts) exercised changes and PDF generation locally. No live report or decision was saved during this check. |
| What happens if a comment disappears? | [Browser tests](../tests/browser/review.spec.ts) ran the real workspace bridge against simulated Forge responses. The owner could open a fresh check. A reader saw neither the old result nor the recovery action. [Resolver tests](../tests/reviews/replay.test.ts) verified the permission checks. | Recollection requires a current source, a retained run and renewed Jira access. |
| Can the importer preserve the meaning of a clause? | [Source tests](../tests/evidence/source.test.ts) covered layouts, named entities, annotated exclusions, withdrawn text and merged headings. The live page picker opened and accepted a search. | The fictional titles had no published match. The original 394-page comparison has not been repeated. |
| Has the app detected a live missed deadline? | The active fictional agreement showed the last check and no matching requests. Its alert settings opened in place. | A live breach and the resulting notification remain unverified. |

The isolated build passed 135 tests, 19 Chrome scenarios, lint, type checking, both web builds and the offline manifest check. Forge lint passed during deployment. The [forecast evaluation](#forecast-evaluation) records when staffing estimates were withheld.

## 14 December 2026 · What can an owner rely on before and after activation?

| Failure to prevent | Implemented safeguard | Verification |
| --- | --- | --- |
| A favourable month hides missing or failing results | Monthly decisions exclude genuine closed months without requests. Open, unresolved and fully excluded evidence still need review. A passing month cannot override a failed month in Impact. | [Engine tests](../tests/engine/replay.test.ts) |
| A changed ticket or scope invalidates approval | Recheck the pinned source, accessible events and Jira versions. Compare every issue ID and update stamp across the original search window, including candidates filtered out after reading their history. Older custom-field snapshots without a verifiable population require recollection. | [Resolver tests](../tests/reviews/replay.test.ts) |
| Reader access exposes private records | Separate source, evidence, finance and decision access. Reauthorize continued transfers. Keep reports with their author. Retain confirmed results through the agreed window. | [Stored results](../src/results/runs.ts) |
| A long deadline disappears or an interruption looks healthy | Keep the earliest unresolved month and hashes of pending IDs. A missing ID prompts an access check. Retry incidents are deduplicated even after a 30-day inbox entry expires. An investigation failure does not block the underlying alert. | A 45-day request and duplicate checks across three months in the resolver suite |
| Two owners commit the same hours | A conditional write reserves a version of the shared team list before activation. A short hold covers the interval before tracking exists. An interrupted hold expires after five minutes. Confirmed extra shifts use absolute times, including zone transitions and closures. | Two owners requesting 70 of 60 hours, overlapping shifts within budget and adjacent shifts in [allocation](../src/forecast/allocation.ts) |
| A partial replacement leaves both versions active | Serialize changes per review with a conditional lock. Write the decision, tracking state, active index and predecessor marker in a [Forge transaction](https://developer.atlassian.com/platform/forge/storage-reference/kvs-transactions/). Validate the type and prior watch. A new obligation uses a separate review and grants. | Concurrent amendments, transaction failure and retry, updated Confluence version with attached terms |
| An extracted number belongs to a different clause | Verify quoted text and bind targets, clocks and deadlines to the relevant measure. Ask for confirmation on ambiguity. Joint counteroffers search across services and are replayed against all measured months. The bounded search can miss an optimum. | [Clause validation](../src/clauses/bind.ts) and [negotiation](../src/engine/negotiate.ts) |
| Dates or projected expenses get treated as actuals | Store owner-confirmed evidence references and revision history. Compare only full closed months in the approved currency. An overdue alert indicates missing confirmation. | [Browser flows](../tests/browser/monitor.spec.ts) and [import tests](../tests/engine/expenses.test.ts) |

On 14 December 2026 at 23:54:41 WAT, the development site running 2.25.0 recorded an hourly check for both delivery and first reply under one fictional agreement. Two earlier manual delivery checks produced one private inbox reminder. No Jira requests matched after activation, so this run verified the empty result and left live breach detection untested. The original two reviews stayed in review. The site needs sufficient representative request history to measure forecast accuracy. Payroll and roster reads require separate provider credentials on a company-controlled machine.

## 14 December 2026 · Can the team deliver the proposed terms?

A historical replay answers what would have happened under the measured workload. A forecast estimates next month's demand and tests staffing under that workload. The two use the same contract clocks but have different evidence. A forecast cannot change a past verdict, approve terms, turn on alerts or commit a recurring budget.

| Change | Business consequence | Evidence |
| --- | --- | --- |
| Preserved bursts and quiet days in the demand model | Several busy days can consume capacity together. Each contract option faces exactly the same arrivals. | `2514e9f`, `41ba2bd`, [demand](../src/forecast/demand.ts) |
| Verified handling times and queued the simulation on Forge | Reviewers can use recorded effort. A changed Jira issue invalidates imported figures for the set and a reader cannot access private staffing inputs. | `077dc8d`, [job](../src/jobs/forecast.ts) |
| Connected Impact, Counteroffer and the cost breakdown | Reviewers see the extra shifts, spend and shortfall from a change in terms. The forecast fills missing hours only. Applying the estimate is an explicit budget choice. | `9cd9e68`, [review](../src/review/forecast.tsx) |
| Pinned the forecast before observing the outcome | An owner can compare actual demand against the earlier projection and update the next one from newly closed months. | `b57f431`, [monitoring](../src/forecast/tracking.ts) |
| Bound internal report revisions to verified inputs | A saved forecast follows its evidence and deadlines. A negotiation export omits it. | `41ba2bd`, [report](../src/reports/model.ts) |

### Evidence and model

1. The owner's verified Jira scope defines the population. Training ends at the last completed local calendar month. The partial current month stays out. The target is the next calendar month. Once a review expires, collect new evidence.
2. The model compares a recent three-month window against up to twelve months. It tests three to six earlier target months with the same lead time. For each historical test, window selection sees only earlier tests. The first uses the longer available history. This follows the principle of [rolling forecast evaluation](https://otexts.com/fpp2/accuracy.html).
3. The simulation samples contiguous blocks of up to seven days aligned to local weekdays. Each block carries actual service mix, arrival times and periods without demand. A deterministic seed per target month keeps comparisons reproducible. [Block resampling](https://otexts.com/fpp3/bootstrap.html) informs the approach. The selected windows and thresholds are Tzu engineering choices.
4. The forecast starts with the median and 10th and 90th percentiles of 1,000 simulated months. The demand planning range expands on each side by at least the absolute forecast miss at rank `min(n, ceil(0.8 × (n + 1)))` over the previous tests, sorted smallest first. This empirical adjustment changes the displayed range only. The staffing simulation still runs the original sampled workloads. These are conditional scenarios. They do not cover unknown changes such as a new customer rollout, strikes or a change in staffing efficiency. With at least 18 closed months, the same month a year earlier is an additional candidate. The model requires at least three prior evaluation months before choosing it. This comparison cannot establish a long-term seasonal trend.
5. The queue assigns arrivals in order to the earliest available worker who can finish, with the earlier finish breaking a tie. A worker resumes unfinished work on their next shift. Regular shifts continue across the month boundary. Extra coverage ends with the month. The time zone sets shift boundaries and actual paid duration across daylight saving changes. Deadline calculations reuse the working calendar, holidays and inclusive boundary from replay.
6. Contract exclusions change the score denominator. The excluded requests still use staff. A month meets its target when on-time requests multiplied by 10,000 reach the covered count multiplied by the target in basis points. Any trial without covered requests blocks the staffing recommendation.
7. The staffing goal is the owner's required share of simulated months meeting that target. Tzu tests the regular roster and each whole additional person up to the entered maximum for one extra shift pattern. It returns the smallest tested schedule that reaches the goal. An unmet goal has no recommended hours. The result is conditional on that roster and the handling times. It is not a global staffing optimum or a guarantee.
8. Pay for the full extra shifts at the known extra-hour rate. Report total monthly cost only with a base and currency. Compare like currencies. Deduct confirmed hours for the same normalized team across the installation. Where the owner explicitly confirms a matching extra shift and simultaneous team limit, also check overlaps against recorded shifts for that month. Other obligations only contribute monthly hours. The simulation queues reported opening work ahead of new arrivals. Count backlog once.

After the existing error checks, workload-4 compares the difference in absolute errors on matching months. If simulation errors are nonzero, Tzu requires six prior tests and an average gain larger than one standard error of the paired differences. For nonseasonal estimates the projected change from the last closed month must also fit within the median absolute miss. Otherwise Tzu can show a last-month volume reference with its own range and backtest, provided that also passes the reliability checks. This reference never sets shift hours, cost or capacity. These thresholds are conservative engineering choices.

### When Tzu withholds a result

| Check | Response |
| --- | --- |
| Gaps, unresolved scope, missing comment history, duplicate requests or stale dates | Refresh the mapping or collect a complete period. Single requests cannot train a forecast. |
| Fewer than six closed months, fewer than 60 requests or fewer than 30 active days in the last six months | Show what history is missing. |
| Sum of absolute errors divided by total actual requests exceeds 30%, latest error exceeds 50%, latest volume is zero or the lower demand bound is zero | Withhold a projection. |
| Forecast error exceeds the error from repeating the last closed month over identical historical tests | Withhold demand and staffing recommendations. |
| A service lacks three active months in the recent part of the selected window, an obligation mixes reply and resolution, or a covered type has no observations | Keep eligible volume separate and withhold the staffing result. |
| Recent arrival hours or service mix diverge from the previous three months, or recorded median effort changes materially | Pause staffing and savings estimates. The [stability checks](../src/forecast/stability.ts) compare local three-hour bands and service shares using total variation. The guard is the larger of 0.35 and a count-dependent threshold. Per-service median effort changes by a factor of 1.5 in either direction trigger review with at least 20 prior and 10 recent readings. |
| No verified stage-specific handling minutes | Ask for hands-on time for that type. Response delay, contract deadlines, issue-wide time spent and support account counts cannot determine effort or headcount. |
| Missing pay rate or team capacity | Keep supported hours visible and leave unsupported spend or headroom blank. |
| Work exceeds 120 million estimated request and worker comparisons, or reaches the worker time guard | Stop without partial scores. This limit applies to a staffing experiment. The historical replay continues to page the whole window. |

The sample-size and error thresholds are explicit safeguards. They have not been calibrated on a representative customer population. Change them with an accompanying comparison against new holdouts and a model version change.

### Access and operations

The review owner submits a schedule and optional edited offer. Forge reads the authoritative evidence and proposal, checks access and validates any changed service limits, coverage and target. The [queue](https://developer.atlassian.com/platform/forge/runtime-reference/async-events-api/) carries identifiers. Scoped tasks expire with the evidence. Repeated submissions share a job. Final reads revalidate the owner, source, request access, timestamps, model version and effort. The calculation makes no model API calls.

An owner who opts in at activation retains aggregate daily demand for monthly updates. When that first month closes, Tzu can read the full activation month for training. Actual compliance counts only requests created from activation onward. A missed collection month breaks the series. Repeating a completed check preserves the prior forecast. Tzu compares the first forecast month with measured performance. It shows a staffing scenario if exactly one option matches the approved hours. Otherwise the regular-shift projection is a reference. A deviation from the recorded range can generate a forecast alert. Demand refreshes after complete months. A new staffing forecast needs a confirmed schedule. There is no inferred ongoing roster.

### Local verification

- [Engine](../tests/engine/forecast.test.ts) covers omitted current months, forward-only tests, weekday alignment, bursts, missing services, calendar boundaries, suspended work, disclosure of uncertainty, interrupted monitoring and 10,980 synthetic requests.
- [Forge integration](../tests/reviews/replay.test.ts) uses simulated storage, queues, identity and Jira. It covers 183 requests through collection, scheduling, duplicate delivery, access loss, changed tickets, report isolation, activation, three month boundaries and queued cleanup.
- [Browser](../tests/browser/forecast.spec.ts) uses an isolated Jira bridge and the actual forecasting engine. One scenario requires 31 extra hours with only 20 available. A two-hour counteroffer frees those 31 hours at the given rate. Tests verify the displayed difference, the 11-hour shortfall, narrow screens and recalculation after editing.
- Run `npm run forecast:check -- daily.csv --detail` locally with columns `date,count`, one ISO date per row and at least eight complete months including zero days. The comparison uses the last closed month, skipping the open month.

### Forecast evaluation

The local command also accepts these unmodified public files. It recognizes each by SHA-256 and counts the first event per case. The first and last months of the two support logs are excluded because their boundaries are incomplete. Missing interior days count as zero recorded events. The application log covers all of 2016. None of these exports establishes staffing cost or time spent on a reply.

| Public input | Months scored | Withheld | Tzu error | Repeat last closed month | Inside planning range |
| --- | ---: | ---: | ---: | ---: | ---: |
| [Italian help desk](https://data.4tu.nl/file/94ee26c8-78f6-4387-b32b-f028f2103a2c/697ff9af-fca0-4363-bd84-e81735d27e9f) | 6 | 32 | 6.10% | 6.99% | 6 of 6 |
| [Volvo IT incidents](https://data.4tu.nl/file/0fc5c579-e544-4fab-9143-fab1f5192432/aa51ffbb-25fd-4b5a-b0b8-9aba659b7e8c) | 0 | 18 | — | — | — |
| [Dutch online applications](https://data.4tu.nl/file/34c3f44b-3101-4ea9-8281-e38905c68b8d/f3aec4f7-d52c-4217-82f4-57d719a8298c) | 2 | 3 | 1.37% | 1.37% | 2 of 2 |

Each comparison uses the same months and lead time for both methods. Error is total absolute misses divided by total observed cases. Of 61 possible months, 53 were withheld. Five help desk months and both application months used the last closed month as a reference. Only one help desk month used simulated demand. These data informed development. They cannot establish performance on a new customer or validate staffing.

The previous model scored seven help desk months at 17.59% error against 8.49% for repetition and two application months at 19.03% against 1.37%. The set of months changed. The [help desk log](https://doi.org/10.4121/uuid:0c60edf1-6f83-4e75-9367-4c63b3e9d5bb) contributed 4,502 cases. The [incident log](https://ais.win.tue.nl/bpi/2013/challenge.html) concentrated 5,201 of its 7,554 starts in the final partial month. The [application log](https://research.tue.nl/p/en/datasets/bpi-challenge-2017) has 31,509 cases. Check local daily counts and actual staffed shifts before making a hiring decision.

## Payroll and shifts

Development checks used fictional aggregates. The installed receiver rejected altered messages and a disconnected key. Sending the same signed receipt twice produced one preview. Provider reads were tested against API response fixtures. A live provider account is still required to verify provider-side permissions, payroll scope and shift data.

Tzu accepts monthly totals through a [static Forge web trigger](https://developer.atlassian.com/platform/forge/manifest-reference/modules/web-trigger/). The company runs the provider calls on its own machine or scheduled runner. Keep provider access tokens in that runner’s secret manager. The app never needs provider passwords, employee IDs, bank details or pay slips.

1. Use Node 24 and run `npm ci`. Set `TZU_SIGNING_KEY` to a private, persistent file path outside the checkout. Run `npm run operations -- keygen` once per connection. The command creates an Ed25519 private key with mode 600 and prints only the public key.
2. In **Impact**, open the cost estimate or **Edit assumptions**, then expand **Payroll and capacity** and **Payroll and shifts**. An active agreement with staffing also offers this panel. Enter the team and public key, connect, then store the displayed pairing code as `TZU_PAIRING` on the runner. Use one key per review. Confirm that the provider scope belongs to this team.
3. Set only the provider variables you need. Run a single source and month without `--send` for a local preview. The preview prints aggregates, so keep logs private. The sending command prints a status only. The runner must supply a current access token for each run.
4. Add `--send` to deliver a signed summary. Choose **Refresh totals** and verify the period and scope. Applying an estimate or saving a confirmation remains a separate owner action. A later sync replaces the preview for that source. Refresh operating results before changing the month on a recurring runner.

| Command | Runner configuration | What the owner verifies |
| --- | --- | --- |
| `npm run operations -- gusto 2026-11 --send` | `GUSTO_COMPANY` UUID and `GUSTO_TOKEN` with payroll read access | [Gusto regular processed payrolls](https://docs.gusto.com/embedded-payroll/reference/get-v1-companies-company_id-payrolls) by check date. Gross pay plus employer payroll taxes in USD. Off-cycle payrolls, benefits and other overhead are outside this measure. Use only when the company total represents the assigned team and the period matches. For baseline estimates, exclude costs already charged to extra hours. |
| `npm run operations -- roster 2027-01 --send` | `DEPUTY_HOST` such as `office.au.deputy.com`, `DEPUTY_TOKEN` and `DEPUTY_UNIT` | [Deputy assigned, published shifts](https://developer.deputy.com/docs/getting-shifts) by shift date. Only a work area dedicated to extra coverage can represent the total pool before commitments. Ordinary scheduled work does not establish spare capacity. |
| `npm run operations -- timesheet 2026-11 --send` | Same Deputy variables, with a dedicated work area for the agreement's extra hours | [Deputy timesheets](https://developer.deputy.com/docs/timesheet) approved for both time and pay. The runner excludes leave and discarded rows. Open or unapproved working time blocks sync. |

Estimates use last month’s payroll and next month’s shift pool in the review time zone. Supply a rate only if the evidence does not establish it. Actuals use closed months wholly after activation. Payroll check dates can diverge from days worked. Reconcile any difference before saving. Tzu keeps missing cost or hours blank and never treats a scheduled hour as worked.

The owner can disconnect to clear previews and revoke the connection. Confirmed records remain in history. The endpoint checks the review, connection, owner, signature, expiry and a five-minute timestamp tolerance. Retries with the same content and timestamp are idempotent. Newer receipts supersede older ones. Previews disappear after 30 days. Stored connection data expires with the review or is cleared on disconnect. A failed sync leaves the last accepted totals available with their original timestamp. Review the scope again if the team changes.

## Earlier capabilities retained

| Decision | Implementation |
| --- | --- |
| What does this obligation say? | Cited obligation extraction, constrained tools and reviewed request-type mapping in `6a7f78d`. Sonnet 5.5 and the finite development allowance in `63e43fc`. Measured obligation checks in `c2c3994`. |
| What did the team actually deliver? | Pagination and resumable checks in `6de8204`. Working hours and resolution in `1379ec8`. Verified late replies distinguished from missing replies in `ef84da5`. |
| Which commitments share resources? | Active capacity and protected baselines in `e76849c`. Owner-only Jira staffing fields in `44d0cf4`. Field-by-field reuse of consistent rates in `6517689`. |
| How does a reviewer verify the source? | Saved review history and visible disclosures in `54282b2`. Direct Confluence links in `bf73c2a`. |

## Monitoring and retention

- **Request continuity.** Each completed check records hashed request IDs by contract month, including excluded requests. Later checks can add requests and drop months outside their observation window. A missing ID in an overlapping month interrupts monitoring, hides the live result and stops new performance alerts and forecast updates. Restoring access and rerunning the check can clear the interruption. Use an amendment for a change to the active agreement. The first check after an upgrade uses the last complete live result if available and keeps any older pending-request checks. Previously expired membership cannot be reconstructed.
- **Statements and alerts.** A saved monthly statement keeps the selected month's aggregate and a private list of Jira issue IDs, hashed request keys and hashed comment visibility checks. Alert checks expire with the inbox item, at most 30 days. The dashboard returns a generic service update. The inbox verifies the affected review before displaying figures. An empty result requires project access. Earlier statements without supporting references stay locked. Older service alerts remain generic.
- **Retention.** The replay deadline is seven days after the original cutoff, including corrected copies. Recording acceptance or a counteroffer retains the verified run and its decision and report history through the review deadline recorded on the run. Activating can extend that period. After the edit deadline the owner can activate an already recorded choice subject to fresh Jira checks, view authorized history, export reports or collect new evidence. New saved service briefs keep their rendered content with the revision. Legacy briefs without a stored model still use their original run and settings.
- **Account closure.** The current owner controls the review lifecycle. Closing the owner account schedules deletion of its reviews. Closing a reader account removes that reader and its grants. Closing a roster account removes its mapping from saved and active scopes. Historical verdicts keep their recorded roles. If there are no remaining support authors, first-reply checks stop producing results until the mapping is replaced. Resolution checks use Jira dates and continue without a roster.
- **Schedules.** The agreed delivery must be in the monitoring period. A lease needs at least one payment in the period. The confirmation form summarizes partial coverage in the agreement's time zone. Extra dates cannot substitute for the main obligation.

The [resolver tests](../tests/reviews/replay.test.ts) simulate Jira, Confluence, Forge storage, queues and account closure. The [browser scenarios](../tests/browser) cover date correction, refresh, inbox restrictions, and saved report viewing, copying and PDF export. Live provider and deployment checks remain separate.
