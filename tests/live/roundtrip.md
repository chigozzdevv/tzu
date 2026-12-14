# Live verification record

**Development checks on 14 December 2026.** A site administrator and review owner tested a temporary Atlassian demo site with Confluence and Jira Service Management. The original Jira site lacked Confluence and JSM. Forge refused the Confluence installation there. No new product trial was started.

The examples below use seeded records. The chosen published page had no supported SLA candidate, so the reviewer supplied manual 24/7 terms and a fictional customer and support roster. The test excluded an identified automation account. The figures describe this test setup only.

- Version 2.2.0 (`1bd821e`) returned four page search results. The selected published version contained 17 passages, seven needing clarification and ten unsupported. One request matched a single-key preview. The internal note and public automation comment matched Jira and neither stopped the clock. The 240-minute and 120-minute scenarios both measured 0/1 on time. The preview remained provisional.
- Version 2.3.0 (`a1449e9`) found six permitted JSM requests by project when personal history was empty. Reusing the mapping for a full month matched two requests. The second had no visible comments. Under the proposal, one request missed and the other stayed unknown. The measured result was 0/1 on time with two covered and a possible range of 0% to 50%. Approval was disabled.
- The wider window also revealed a service absent from the single-ticket baseline. The original run retained an unknown-scope row. Subsequent saves require the reviewer to specify a deadline or exclusion for every known service. Effective terms stay fixed.
- Version 2.4.0 (`27e0ac2`) matched 11 requests across nine service types from May 2025 through March 2026 in Africa/Lagos. Collection paused at 10 of 11 and resumed to completion. The earlier deadline was preserved. Eight new services needed explicit rules before comparison. The test used 240 minutes versus 120 minutes at a 95% target.
- The queued result appeared about 12 seconds after submission in Chrome. Both scenarios had eight misses, three unknown replies and no exclusions. One month was below target. Of the ten unresolved months, seven had no coverage and three lacked complete evidence. No tested counteroffer qualified. Opening the private link loaded the same report revision and totals.

## Live data checks

The following fields passed the app's runtime parsers during the live run. These are abbreviated shapes, with values omitted.

| Read | Fields checked |
| --- | --- |
| Confluence search and published page | `results[].id`, `version.number`, `status`, `body.storage.value` |
| Jira project search and verification | `issues[].id`, `key`, `fields.project.key`, `fields.created`, `fields.updated` |
| Jira changelog | `startAt`, `isLast`, `values[]` |
| JSM request | `issueId`, `issueKey`, `serviceDeskId`, `requestTypeId`, `createdDate.epochMillis` |
| JSM comment page | `start`, `isLastPage`, `values[].id`, `public`, `author.accountId` when visible, `created.epochMillis` |

The app and CLI exposed success and denial states, without per-request HTTP status codes or server latency. Save only redacted observations here. Keep real request keys, page titles, IDs, account details and private exports out of Git.

## Verification matrix

| Check | Expected observation | Live result |
| --- | --- | --- |
| Register, lint and deploy | Valid app identity, reviewed scopes and no skipped checks | Passed in development. Forge listed Confluence and Jira on one up-to-date installation. |
| Navigation | App switcher, For you, sidebar, content action and deep links all open in the right installation | Global shell, For you, sidebar and direct review, run and report links verified. The Confluence action showed the published version and opened a new private review on the same installation. |
| Confluence only | Published version and cited paragraphs load. The example runs and real replay is disabled | Pending |
| Connect Jira | Settings reflects the installation context. A permitted JSM request opens | Settings confirmed Jira. Project lookup, request access, public and internal event counts, historical collection and Jira cross-check passed. |
| Single request | Public support reply stops the clock. Internal, bot and customer events are ignored. Inspect both deadlines on the same timeline | Internal note and public bot excluded. Verified human and customer replies covered by fixtures only. |
| Historical mapping | Change an option, project or service after creation. Restore the original ID or withhold the outcome | Pending |
| Multi-batch replay | Pause, resume, inspect queue completion, retry and reconcile exact counts | Pause, resume, queued completion and totals passed with 11 requests. Duplicate queue delivery tested with fixtures. |
| Race | Update a request during collection, then publish a page revision. Stale results stay locked | Pending |
| Access | Invite a reader. Withdraw comment, issue and page visibility separately. Reopen, export and invoke tools without leaking the previous result | An unavailable request returned no evidence. Second-user revocation still pending. |
| Decisions | Confirm a proposal, then explicitly activate it. Refresh a different month. Verify access, version and unchanged baseline | Approval disabled on the provisional proposal. Activation and refresh tested with fixtures. |
| Report | Reopen a protected brief, match the saved web results to the PDF and inspect the optional appendix | Verified three private PDF exports against the saved runs. Checked the operations appendix and reopened the 11-request negotiation report using its owner-only link. |
| Rovo | Exercise all five actions from the native agent. Verify caller identity, selected run, deep link and confirmation for a single report | Pending |
| Privacy | Remove a review, verify immediate denial, scheduled cleanup and account reporting with synthetic subjects | Removed an empty test review. Its direct link denied access immediately and the original review remained available. Scheduled erasure and account reporting still pending. |
| Distribution | Install on an unrelated site as a fresh administrator. Repeat the sample and live checks from the installation guide | Pending |

## Local regression checks

All 45 automated checks and five Chrome browser tests passed on the version 2.4.0 source. The build, type check, lint, offline resource validation and Forge deployment checks passed. The fictional renewal returns 95/100, 88/90, 93/100 and 95/100. Those counts are independent of the live development tests.
