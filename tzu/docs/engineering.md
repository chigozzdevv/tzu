# Tzu engineering record

Keep this record with changes to the product. Each entry should name the decision it supports, the evidence it uses, how it can fail, and what was verified. Keep customer wording, Jira records and credentials out of this file.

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
4. The forecast shows the median and the 10th and 90th percentiles of 1,000 simulated months. These are conditional scenarios. They do not cover unknown changes such as a new customer rollout, strikes or a change in staffing efficiency. Annual seasonality is not separately fitted.
5. The queue assigns arrivals in order to the earliest available worker who can finish, with the earlier finish breaking a tie. A worker resumes unfinished work on their next shift. Regular shifts continue across the month boundary. Extra coverage ends with the month. The time zone sets shift boundaries and actual paid duration across daylight saving changes. Deadline calculations reuse the working calendar, holidays and inclusive boundary from replay.
6. Contract exclusions change the score denominator. The excluded requests still use staff. A month meets its target when on-time requests multiplied by 10,000 reach the covered count multiplied by the target in basis points. Any trial without covered requests blocks the staffing recommendation.
7. The staffing goal is the owner's required share of simulated months meeting that target. Tzu tests the regular roster and each whole additional person up to the entered maximum for one extra shift pattern. It returns the smallest tested schedule that reaches the goal. An unmet goal has no recommended hours. The result is conditional on that roster and the handling times. It is not a global staffing optimum or a guarantee.
8. Pay for the full extra shifts at the known extra-hour rate. Report total monthly cost only with a base and currency. Compare like currencies. Deduct confirmed hours on other active agreements for the matching team on the owner's dashboard. This checks an aggregate monthly ceiling. The owner supplies regular coverage net of backlog and other work. Tzu cannot infer exact collision times across contracts from monthly totals.

### When Tzu withholds a result

| Check | Response |
| --- | --- |
| Gaps, unresolved scope, missing comment history, duplicate requests or stale dates | Refresh the mapping or collect a complete period. Single requests cannot train a forecast. |
| Fewer than six closed months, fewer than 60 requests or fewer than 30 active days in the last six months | Show what history is missing. |
| Sum of absolute errors divided by total actual requests exceeds 30%, latest error exceeds 50%, latest volume is zero or the lower demand bound is zero | Withhold a projection. |
| A service lacks three active months in the recent part of the selected window, an obligation mixes reply and resolution, or a covered type has no observations | Keep eligible volume separate and withhold the staffing result. |
| No verified stage-specific handling minutes | Ask for hands-on time for that type. Response delay, contract deadlines, issue-wide time spent and support account counts cannot determine effort or headcount. |
| Missing pay rate or team capacity | Keep supported hours visible and leave unsupported spend or headroom blank. |
| Work exceeds 120 million estimated request and worker comparisons, or reaches the worker time guard | Stop without partial scores. This limit applies to a staffing experiment. The historical replay continues to page the whole window. |

The sample-size and error thresholds are explicit safeguards. They have not been calibrated on a representative customer population. Change them with an accompanying comparison against new holdouts and a model version change.

### Access and operations

The review owner submits a schedule and optional edited offer. Forge reads the authoritative evidence and proposal, checks access and validates any changed service limits, coverage and target. The [queue](https://developer.atlassian.com/platform/forge/runtime-reference/async-events-api/) carries identifiers. Scoped tasks expire with the evidence. Repeated submissions share a job. Final reads revalidate the owner, source, request access, timestamps, model version and effort. The calculation makes no model API calls.

An owner who opts in at activation retains aggregate daily demand for monthly updates. When that first month closes, Tzu can read the full activation month for training. Actual compliance counts only requests created from activation onward. A missed collection month breaks the series. Repeating a completed check preserves the prior forecast. Tzu compares the first month's recorded regular-shift scenario with measured performance when both exist. Demand refreshes after complete months. A new staffing forecast needs a confirmed schedule. There is no inferred ongoing roster.

### Local verification

- [Engine](../tests/engine/forecast.test.ts) covers omitted current months, forward-only tests, weekday alignment, bursts, missing services, calendar boundaries, suspended work, disclosure of uncertainty, interrupted monitoring and 10,980 synthetic requests.
- [Forge integration](../tests/reviews/replay.test.ts) uses simulated storage, queues, identity and Jira. It covers 183 requests through collection, scheduling, duplicate delivery, access loss, changed tickets, report isolation, activation, three month boundaries and queued cleanup.
- [Browser](../tests/browser/forecast.spec.ts) uses an isolated Jira bridge and the actual forecasting engine. One scenario requires 31 extra hours with only 20 available. A two-hour counteroffer frees those 31 hours at the given rate. Tests verify the displayed difference, the 11-hour shortfall, narrow screens and recalculation after editing.
- Installed checks are recorded [separately](../tests/live/workspace.md). Production-scale latency, real roster assumptions and out-of-sample accuracy on customer operations remain unverified.

## Earlier capabilities retained

| Decision | Implementation |
| --- | --- |
| What does this obligation say? | Cited obligation extraction, constrained tools and reviewed request-type mapping in `6a7f78d`. Sonnet 5.5 and the finite development allowance in `63e43fc`. Measured obligation checks in `c2c3994`. |
| What did the team actually deliver? | Pagination and resumable checks in `6de8204`. Working hours and resolution in `1379ec8`. Verified late replies distinguished from missing replies in `ef84da5`. |
| Which commitments share resources? | Active capacity and protected baselines in `e76849c`. Owner-only Jira staffing fields in `44d0cf4`. Field-by-field reuse of consistent rates in `6517689`. |
| How does a reviewer verify the source? | Saved review history and visible disclosures in `54282b2`. Direct Confluence links in `bf73c2a`. |
