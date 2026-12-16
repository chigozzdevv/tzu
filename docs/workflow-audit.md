# What Tzu can fill in

Tzu calculates a result when the inputs are available. It can suggest a value from the same review or a verified, linked agreement. It leaves a choice to the reviewer when the evidence is missing or contradictory, when more than one choice fits, or when the action grants access or changes a commitment.

| Workflow | What Tzu can use | What still needs a person |
| --- | --- | --- |
| Start a review | Confluence page and version, file text or pasted wording, source title and passage references | Pick the source and supply any missing wording. A document can contain several obligations. |
| Read the terms | Grounded contract reading, supported deadlines, targets and payment details | Resolve a conflict, an exclusion, a missing calendar or unclear terms. Withdrawn wording cannot supply a confirmed deadline. |
| Select Jira requests | Accessible service projects even without AI, a single project key, known customer filters, review period and time zone. A checked request supplies its project and month. | Choose between projects or confirm the customer boundary. A single project can serve many customers. |
| Identify replies | Known responders and suggestions from Jira public replies | Confirm who represents support. A resolution-only comparison needs no responder list. Adding a first-reply baseline requires checking the comments. |
| Preview and refresh | Import progress and a matching mapping. Compare the source, assumptions, project, customer, grouping, time zone, service IDs and names before reusing a confirmed proposal. | Verify mappings, including renamed or uncertain services. A fresh collection uses fresh evidence. A single request cannot stand in for a month. |
| Investigate a request | Jira key, visible events and timestamps | Identify the verified reply or confirm none was found, and give the reason. Corrections produce a separate result. |
| Compare terms | Current terms, proposed changes, recorded outcomes and calculated alternatives | Decide which terms to offer. A contractual deadline alone cannot establish how many hours a person worked. |
| Forecast staffing | Eligible request history, recorded hands-on time where available, saved shifts for a compatible forecast and the tested schedule for each option | Supply missing handling times, working patterns, known backlog and the desired chance of meeting the target. |
| Price options | Saved rates and team figures, matching capacity and commitments, confirmed payroll inputs and hours from each forecast | Resolve conflicting figures or supply missing amounts for the option being priced. Team totals need allocation to a contract. An unknown cost stays unknown. |
| Payments and delivery | Matching source figures and the selected active price as the current comparison on a compatible amendment | Confirm new amounts, dates and currency. Changing currency cannot convert an old price. |
| Decide and activate | Selected terms, their time zone and upcoming due dates within the supported activation window | Approve, revise or defer. Activation, replacement and notification choices stay explicit. |
| Monitor and reconcile | Active terms, policy, request checks, due dates, recorded expenses by month and matching signed team totals | Confirm completion, references and the portion of team totals that belongs to this agreement. Changing months clears unrelated values. |
| Amend or add an obligation | The owner's active parent agreement, if it still matches the amendment link | Supply changed wording and confirm replacement. A separate obligation cannot inherit another obligation's current price or scope. |
| Reports and PDF | Selected result or month and the draft audience while navigating the review | Choose the audience and whether to include evidence. Saving a report or exporting it remains deliberate. |
| Share or remove | Existing reader IDs and grants, loaded only for the owner | Choose the recipient and approve permission changes. Deletion requires confirmation. |
| In-app questions, Rovo and MCP | Current result in the workspace. Read-only actions can resolve one unexpired result from a review link and one applicable service. | Select between results or services, supply a proposed change, or explicitly request a private report. Access is rechecked. |

## Regression checks

Run `npm test` for the calculation, permission, storage, monitoring, integration and agent checks. Run `npm run test:e2e` for the embedded workspace, public setup and sandbox flows. The browser tests use a local workspace and controlled Forge responses. The payroll tests use controlled receipts and provider responses. These checks do not establish that a particular customer has connected Jira, Rovo, Gusto or Deputy.
