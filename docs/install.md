# Install and test Tzu

## Site administrators

This checkout is a development build. There is no production installation link yet. Once available, the administrator opens the Forge distribution link, selects the intended site, reviews the requested permissions, installs on Confluence and connects Jira on that same site. Use an account with access to one published page, the service project and the corresponding JSM requests and comment history.

Launch Tzu from the Atlassian app switcher. A connected Jira site enables **Test service levels**. Pasted wording, file intake, Confluence and payment or delivery schedules work without Jira. There is no separate Tzu password.

## Local development tools

The repository pins Node in `.nvmrc`. To install a separate copy of Node and the Atlassian CLI for this user, run these commands once from the repository root with npm available.

```sh
TZU_TOOLS="$HOME/.local/share/tzu/tools"
npm install --prefix "$TZU_TOOLS/node" --save-exact "node@$(cat .nvmrc)"
PATH="$TZU_TOOLS/node/node_modules/.bin:$PATH" npm install --prefix "$TZU_TOOLS/atlassian" --save-exact @forge/cli@16.1.0
```

In each new terminal, select the installed tools for that session. The explicit CLI path keeps Foundry's `forge` command available.

```sh
TZU_TOOLS="$HOME/.local/share/tzu/tools"
export PATH="$TZU_TOOLS/node/node_modules/.bin:$PATH"
export ATLASSIAN_FORGE="$TZU_TOOLS/atlassian/node_modules/.bin/forge"
node --version
"$ATLASSIAN_FORGE" --version
```

## Deploy the registered app for development

After selecting the tools, run these commands from the repository root.

```sh
npm ci
npm run build
npm run check:manifest
"$ATLASSIAN_FORGE" login
"$ATLASSIAN_FORGE" whoami
```

Sign in directly in the terminal with a developer account that has access to Tzu Contracts in the Tzu developer space. Use the existing app ID in `manifest.yml`. Registering again would create a different app. Keep tokens out of chat, Git and the frontend. If the CLI is already signed in, start with `whoami` and use `login` only when needed.

Set `SITE` to a hostname such as `example.atlassian.net` without a protocol or path. The site needs active Confluence for the app and Jira Service Management for live replay. An ordinary Jira project alone cannot supply JSM requests and public comment history. For isolated tests, use an existing [Forge demo site](https://developer.atlassian.com/platform/forge/provision-a-demo-development-site/) or provision one with `"$ATLASSIAN_FORGE" site provision`. Demo sites expire. Keep their data synthetic.

Check the current installation before deploying. For a new site, install Confluence first and then connect Jira on the same host. For the CLI-managed demo site, use `--demo-site` in place of `--site "$SITE"` on both install commands.

```sh
"$ATLASSIAN_FORGE" install list --environment development --json
"$ATLASSIAN_FORGE" lint --non-interactive
"$ATLASSIAN_FORGE" deploy --environment development

# First installation on this site
"$ATLASSIAN_FORGE" install --environment development --product Confluence --site "$SITE"
"$ATLASSIAN_FORGE" install --environment development --product Jira --site "$SITE"
"$ATLASSIAN_FORGE" install list --environment development --json
```

Review the requested permissions. Check for both products in the same installation, then open a review and look for **Test service levels**. Follow the [optional Jira setup guide](https://developer.atlassian.com/platform/forge/add-support-for-jira-as-an-optional-atlassian-app/) if Jira is unavailable. A connected site still requires caller access to the page, project, JSM requests and their comment history.

Always run `npm run build` before a deployment, including after edits to resolvers. The native shell references the Vite build and the functions reference the generated backend entry. Recheck permissions before any installation upgrade.

## Start a review

Choose **New review**. Paste a clause, attach files using **Upload → Upload from computer**, or use **Import from Confluence** to choose a published page by title, URL or page ID. A page can be combined with text and files. Alternatively, open **More actions → Apps → Simulate with Tzu** from a published Confluence page.

The browser extracts text from up to five TXT, DOCX or searchable PDF files, up to 15 MB each. The combined text and attachments can contain up to 120,000 characters, with at most 500 parsed passages including a linked page. PDFs are limited to 180 pages. Image-only pages need readable text from another source. Check extracted passages, especially columns, tables and headers. Confluence macros or embedded files need separate review.

## AI on the development site

Tzu uses [Claude Sonnet 5.5 through Forge](https://developer.atlassian.com/platform/forge/runtime-reference/forge-llms-models/) for owner reviews when `TZU_AI=development` in the Forge development environment. Setting or removing the variable requires a new deployment. Local previews and production have no paid review calls. Forge handles model access. No external API key or outbound domain is required.

[Forge bills token usage to the developer](https://developer.atlassian.com/platform/forge/runtime-reference/forge-llms-api-pricing/). Tzu has a one-time $10 development budget shared by all users of the installation. The app reserves $0.10 before a Sonnet request. It limits each request to 28,000 serialized prompt bytes and 1,600 output tokens. With valid usage data, it replaces the reservation with the model cost at $2 per million input tokens and $10 per million output tokens. Failed calls with missing usage data retain the reservation. Previous Haiku attempts retain the earlier $0.025 reservations because their usage totals were not saved in the budget record.

The budget persists across deployments and does not automatically refill. This is an app-side guard for model calls, separate from the Forge bill. When less than a full reservation remains, new paid requests stop. Identical validated responses are cached per model. Switching models generates a fresh assessment of the saved evidence when a review is reopened. Existing report revisions keep their original text. Manual entry, calculation and reporting still work when AI is unavailable.

The model can receive passages, project names and keys, request type labels, deadlines and aggregated performance. Internal report notes may use supplied cost estimates. A separate negotiation prompt receives only target, clock type, metric and deadlines. The app records model and tool names, usage counts and validation codes in diagnostics. Tzu preselects a Jira project only if its key appears in the contract and matches a single accessible project. Tzu verifies exact quotations and checks numeric terms against the quoted text. Reviewers confirm the meaning of the clause and the mapping before scoring. AI suggestions cannot approve a decision or sign an agreement.

## Test service levels

1. Choose **Test in Jira** beneath a quoted obligation or **Test service levels** for manual setup. Select a suggested first-reply or resolution passage, or choose **Manual scenario**. Confirm the obligation yourself, particularly for exclusions, multiple deadlines and conditional terms.
2. Expand **Check access to a service request**. Enter a project key and choose **Find project requests** or enter a known request key. **Use for single request** fills the project, key and month. This preview is provisional.
3. Use a historical customer field such as `customfield_10001` and its customer identifier. Choose **Entire project** only for a dedicated project. Select verified support staff from **Find recent authors** or enter account IDs. Recent authors come from a sample of visible public replies and may be incomplete. Check the bot roster and the service field in the advanced settings. The engine matches stable identifiers and uses request type names for display where available.
4. Choose the contract's time zone and calendar months. Verify the proposed target and service deadlines, including any exclusions. Add a baseline only when you have current terms. For working hours verify the Monday to Friday shift and holidays. The working-day limit is 60 shifts. A public reply from an identified agent stops the reply clock. Resolution uses the Jira resolution timestamp.
5. For a monthly decision, clear the single request field and use a complete window. **Review again** starts from a prior run. A new customer or period requires fresh evidence. **Refresh against these terms** keeps an activated baseline fixed.
6. Open **Impact** to check coverage and measured rates. Select an exclusion or result for the matching **Evidence** and timeline. Use **Counteroffer** to adjust deadlines, coverage and target. Automatic suggestions restore comparable baseline coverage and test a change to one service against every month. Incomplete evidence blocks an automatic recommendation and approval of the affected terms.

A window covers 1–24 months. Collection follows all Jira search pages and verifies changes in batches. The 100-ID batch size limits each verification query. A review can include more than 100 requests. Incomplete imports can resume within one hour of the last checkpoint. Monitoring continues large checks on the queue and only publishes completed observations. Repeated pages, changed tickets and revoked access interrupt the operation. Jira permissions, API rate limits, Forge runtime and storage quotas still apply. Use a smaller period if the site cannot complete a large job.

### Costs and capacity

On **Impact**, Tzu checks saved estimates, the reviewed documents, and matching Jira requests. The owner sees a monthly estimate for each option with sufficient information. **Complete cost estimate** asks for missing or conflicting figures. Use **Edit figures** or **Edit assumptions** to correct a suggestion. **Apply estimate** uses the figures in this comparison. Save a counteroffer, decision or report to retain the scenarios.

Tzu recognizes the following [Jira custom field names](https://developer.atlassian.com/cloud/jira/platform/rest/v3/api-group-issue-fields/) and the same labels on separate lines in the reviewed text, including attached staffing plans. A text line can read `Cost per extra hour: USD 40`. Each number describes one monthly plan. Repeating a figure on multiple requests counts it once.

| Field | Meaning |
| --- | --- |
| Staffing team | Team name used to match active commitments |
| Staffing currency | Three-letter currency code, also accepted beside an amount |
| Base monthly staffing cost | Monthly cost before extra hours |
| Cost per extra hour | Additional cost for one hour of work |
| Extra hours available per month | Capacity before subtracting other agreements |
| Current extra hours per month | Hours above base staffing under current terms |
| Proposal extra hours per month | Hours above base staffing under the proposal |
| Counteroffer extra hours per month | Hours for an existing counteroffer with unchanged terms |

For a mapped service review, Tzu reads only recognized [fields on the verified requests](https://developer.atlassian.com/cloud/jira/platform/rest/v3/api-group-issue-search/), using the review owner's access. It skips requests with uncertain customer or service matches. If a checked issue changed since collection, Tzu withholds the imported figures for the set. The numeric Jira time-spent total provides historical context when available. A late reply, a billable price or logged work alone cannot establish overtime. Suggestions stay outside the saved replay until applied and saved. Single-request previews require manual figures.

With a matching team name, Tzu can reuse consistent rates and monthly capacity from other active service agreements on the owner's dashboard. The capacity check subtracts confirmed hours for that team across owners on the same installation. Other owners' titles, rates and mapping details stay private. Team names are compared without case or spacing differences. Use a distinct name per team. The capacity comparison can run without prices. Costs use the monthly base plus the extra hours multiplied by the hourly rate. Tzu compares costs in the same currency. Editing a counteroffer's deadline clears its previous hours. Payroll and shift calendars are not imported automatically.

## Forecast demand and staffing

1. Open a mapped service review as its owner. Under **Impact**, use **Set history** if needed. Check the project, customer and time zone before collecting at least six consecutive full months through the last closed month. The original run is unchanged.
2. Check the projected number of requests and **Forecast accuracy**. If the historical tests fail, Tzu explains why it withheld the estimate. The same model runs on the authorized review data and in the Forge worker.
3. Choose **Test staffing**. For each service, Tzu can use a numeric Jira field named **First reply handling minutes** or **Resolution handling minutes**, with an optional Tzu prefix. It requires a positive, consistent value per request for the relevant stage. When any record is missing or ambiguous, supply the active work in minutes for that service. The issue's total time spent stays separate.
4. Enter net regular shifts in the customer time zone. Under handling times, include any opening backlog by service. Leave out work already deducted from regular availability. Use **Test extra coverage** to try one recurring shift with up to ten additional people. Set the share of simulated months that should meet the contract's monthly target. The two percentages answer different questions. A 95% contract target measures requests within a month. A 90% planning goal asks that at least 900 of 1,000 simulated months meet that target.
5. **Run forecast** compares the same arrivals across the available terms. Use **Shift results** to inspect each option. Editing deadlines, coverage or targets automatically updates the staffing forecast. Known hourly rates price the full extra shift. **Cost breakdown** previews the budget and requires a separate action to apply it.
6. A completed staffing forecast is included in saved Executive and Operations reports for matching terms. Negotiation reports omit it. Forecasts are independent of language model calls. The [engineering record](engineering.md) describes thresholds, queue behavior and data limits.

## Review a payment or delivery schedule

Choose **Review payments or delivery**, select the source passage, confirm the currency and enter the amounts and dates. A lease uses a fixed monthly payment plus service charge over a set number of months. Delivery uses a single date with the delivery and other costs. Add specific milestones or notice dates. A counteroffer can change the price or due date. Save it before recording a decision. Schedule reports use the saved terms and can be copied or exported. Reminders track dates. They cannot verify that money moved or a delivery occurred.

## Managing active agreements

- Choose **Add obligation** on active terms to start another review with the same source. Decide and activate it independently. The dashboard counts the agreement once in each applicable filter and lists each obligation so its status and alerts remain accessible.
- **Review amendment** creates a separate review. For pasted or uploaded contracts, enter the complete replacement text. When a published Confluence page changes, **Review updated page** uses the latest version and retains attached text. Related obligations need their own review if affected. Confirming the same type of obligation replaces its predecessor and ends the old alerts and reader access. An earlier record remains subject to source access and its original expiry.
- At activation, applied hours that match a single extra-shift option can be checked against other recorded shifts. Enter the total number of people available at once on that team before commitments. This checks the forecast month only. Without a matching shift and a supplied limit, capacity checks cover monthly hours only. No employee availability is inferred.
- For a payment or delivery, choose **Confirm**. Record the completion date and an evidence reference. Dates outside the active period are excluded. Overdue means confirmation is missing. The owner can correct a record and inspect previous revisions.
- After a full operating month has closed, expand **Operating costs** on a service agreement with a saved staffing estimate. Enter actual extra hours and the total monthly cost, or preview a CSV with the header `month,currency,hours,cost,reference`. Use `YYYY-MM`, the agreement's three-letter currency and unformatted numbers. Quote a reference containing commas. The file can contain up to 36 distinct months and 64 KB. The preview stays local until **Save import**. A rejected row prevents the whole batch from being saved. Matching months create a revision.
- A reference is an owner statement. Keep original evidence in the business system and enter only a short record identifier. Tzu has no direct payroll feed, bank settlement verification or delivery-system connection.

## Decisions, monitoring and sharing

- On **Decision**, choose the proposal, a counteroffer or deferral. Record the decision separately from activation. Only after both parties have agreed and terms are in force should the owner choose **Mark as active** and confirm the end date. A deferred review cannot be activated.
- **Enable alerts when active** opts in. Use **Alerts** on an active record to change event types and advance notice, or switch checks off. Enabled records are queued hourly, and **Check now** requests a fresh check. The owner receives alerts inside **Inbox**. The app has no email, chat or webhook delivery.
- When activating an eligible service review with alerts enabled, the owner can also select **Track forecast accuracy**. It starts off. This authorizes daily demand totals and a full activation-month read for training. After that month closes, Tzu updates demand with each new complete month. Pausing alerts stops these checks. A gap resets the training period.
- Live checks start at activation and carry unresolved requests into later months. Missing access, changed source wording, an incomplete request history or a missing pending request can interrupt checks. The dashboard and inbox surface these problems. Recheck the source and the scope before relying on the result. A contract with no successful check for three hours needs attention.
- Choose **View contract** and open **Access and removal**. Readers always see the entire source, including amounts written into it. Select Jira evidence, saved operating costs and decision notes separately. The latter two require evidence access. Atlassian source and ticket permissions still apply. Saved reports and live staffing inputs stay private. Adding a reader sends no message. Copies made outside Tzu cannot be recalled.
- **Report** supports Executive, Negotiation and Operations audiences. Saved internal service reports pin the decision at the time of saving. Negotiation omits the decision note and staffing assumptions. Review any optional request appendix before sharing outside Tzu.

## Data handling

The manifest requests Confluence page read and title search, Jira work read, JSM request read and Forge storage. Interactive source reads use the caller. The [hourly trigger](https://developer.atlassian.com/platform/forge/manifest-reference/modules/scheduled-trigger/) queues IDs for eligible contracts. The worker uses [offline user permissions](https://developer.atlassian.com/platform/forge/manifest-reference/permissions/) for the owner. Tzu checks source access and the pinned version and rechecks Jira visibility before reopening results. Original uploaded files stay in the browser. Extracted wording, review metadata, mappings and normalized event times use Forge storage. Jira comment bodies stay outside the evidence model.

| Record | Lifetime |
| --- | --- |
| Partial collection | Up to one hour |
| Forecast jobs, handling inputs, rosters and simulation results | Up to the expiry of their review evidence |
| Opted-in daily counts and forecast comparisons | Rolling history of up to 24 months, retained within the confirmed monitoring period |
| Ordinary replay evidence and drafts | Up to seven days from collection |
| Approved or revised decisions, their results and existing reports | Extended to the review expiry. Activation extends these records through the confirmed period. Already expired results require recollection. |
| Completion and cost revisions, alert deduplication keys | Through the active period |
| Shared team capacity index | Opaque review and operation references through the last referenced reservation expiry. Released reservations do not consume capacity. |
| Ordinary review and supplied text | 30 days from creation |
| Activated terms, retained input and monitoring mapping | The confirmed retention window, up to 1,094 days. A shorter monitoring window does not shorten the ordinary review lifetime. |
| Live evidence and inbox events | Up to one day for live evidence and 30 days for events, bounded by the monitoring end date |

Removing a review disables access and queues physical cleanup. The daily privacy job reports retained account IDs and processes erasures. Validate this lifecycle with the site administrator before using customer records.

## Troubleshooting

| Symptom | Action |
| --- | --- |
| Forge says the app details are invalid | Verify contributor access to the registered app, the manifest identity and the path to the Atlassian CLI. |
| Forge says an Atlassian app is not activated | Check the products available on the target site. Use a demo site for testing if the required products are absent. |
| The shell loads without a workspace | Rebuild both bundles. Check Frame and global UI eligibility on this site, history routing and the generated resource paths. |
| A source changed or a request is unavailable | Reopen the current published version and check the caller's page, issue, request and comment permissions. Collect a new snapshot when required. |
| Unknown outcomes | Verify the roster, historical fields, comment visibility and request type. An empty comment response alone cannot establish a miss. |
| A replay is still processing | Reopen the review. Check queue and worker status. Try a narrower period if platform timeouts persist. |
| Rovo is unavailable | The five review tabs, source checks and deterministic calculations work without a model. Rovo needs the correct review and run IDs and the caller's access. |

## Distribution

The public site builds separately. Configure `VITE_TZU_INSTALL_URL` with the verified Atlassian distribution URL only after a production deployment and a second-site test. The default installation action opens the setup section. The isolated walkthrough opens the fictional renewal directly. No production publishing, listing, video upload or competition submission is part of this checkout.
