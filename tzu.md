# Tzu Contracts

**An agentic contract sandbox for enterprise teams.**

Understand the operational impact of every contract before you sign.

Product and engineering decisions · 13 December 2026 · Confluence Cloud, Jira Service Management and Atlassian Forge  
**Status** — Proposed architecture for the first release. The API references were checked against the public documentation. No Forge deployment, installation or customer data test has been performed. The examples use synthetic data. Section 8 defines the five agent tools, result formats and report workflow.

[Product](#1-product) · [Confluence](#2-how-confluence-works) · [Screens](#3-screens) · [Flows](#4-user-flows) · [Architecture](#5-architecture) · [APIs](#6-reading-the-evidence) · [Simulation](#7-simulation-rules) · [Agent](#8-tzu-the-agent) · [Tool schemas](#inputs-and-outputs) · [Charts](#charts-and-response-blocks) · [Reports](#reports-in-the-first-release) · [Storage](#9-storage-and-access) · [Monitoring](#10-monitoring) · [Build](#11-build-and-release) · [Tests](#12-acceptance-tests) · [Sources](#13-documentation)

## 1. Product

A customer asks for a two-hour first response at renewal. The account manager has the draft in Confluence. Support has a year of tickets in Jira Service Management (JSM). Before anyone agrees, the service delivery manager needs to know which requests that wording covers, how often the team would have met it, and what they could reasonably offer instead.

Tzu runs alternative terms against the **same set of past requests**. The user can change a clause, see exactly which outcomes changed, inspect the original evidence, save a counteroffer and prepare a report for the negotiation. The team’s Jira workflows, live service-level agreement (SLA) timers and Confluence text stay untouched.

**The decision the product must make easier** — Should we accept this draft, propose different terms or ask for more evidence?

**Build first.** Open a real Confluence page, select one JSM request, show the verified first reply, then change a deadline and replay it. See [the first milestone](#first-engineering-milestone). The [renewal example](#the-renewal-example-to-build-first) defines the result the finished workflow should produce.

| Person | Job in Tzu | What they leave with |
| --- | --- | --- |
| Service delivery manager | Confirms the service scope, response rules and evidence. Runs the comparison. | A defensible recommendation and its exceptions |
| Account manager | Tests a customer request and compares wording with the current agreement. | A proposed clause to discuss with the customer |
| Support lead | Reviews disputed tickets, staffing coverage and recurring misses. | Links to concrete examples and a monitoring rule |
| Contract reviewer | Checks clause wording, exclusions and assumptions. | A versioned decision to accept, revise or defer internally |
| Site administrator | Installs the app and connects the approved products. | Connection and permission checks, with a way to revoke access |

### First release

| Ship for Codegeist | Next, after evidence checks pass | Outside the first release |
| --- | --- | --- |
| One published page version per scenario, one customer and one service project. Test first human replies on a 24/7 clock against a monthly goal. Compare coverage, inspect evidence, optimize the offer, save the decision and generate a private report with charts and PDF export. | Repeated incident updates, resolution targets, business calendars, automatic refresh and reports across multiple reviews | General legal interpretation, signing, billing, automatic credits, financial modelling, arbitrary PDF imports, autonomous edits or customer messages |

An agreement can contain clauses Tzu cannot evaluate. Always show **tested, needs clarification and unsupported** separately. Never give an entire contract a green check because one measurable obligation passed. A replay describes the recorded history. It cannot establish future capacity, staffing changes or a legal breach.

**Brand and distribution.** Keep the headline and subtitle above. The public site uses **Install Tzu Contracts** and **Watch demo**. A visitor who cannot install gets the admin instructions. The public demo uses a labelled fictional account. The working product lives on Forge. No separate Tzu login or second customer database for this release.

## 2. How Confluence works

Confluence is where a team writes, discusses and maintains an agreement. Jira records the work. Tzu connects a specific version of that agreement to a reproducible interpretation of the work.

| Confluence concept | What the user sees | Decision for Tzu |
| --- | --- | --- |
| Site and space | A company site contains spaces for teams or projects. A space holds a tree of content. | Work on one site per installation. Let users pick a page they can view. Never assume all pages in a space are contracts. |
| Page | A document with a stable ID, editable title, parent, body and version history. | Identify the source by site, page ID and version. Preserve space ID for context. Renaming, moving and copying are different events. |
| Draft and published version | A writer can edit a page before publishing changes. A published page can itself contain a draft agreement. | Read the current **published page**. Label it “Confluence version 12”. If the user needs pending edits, ask them to publish to the appropriate restricted space first. Never auto-publish. |
| Live doc | Edits appear immediately. The Page API also represents live docs, with subtype `live`. | Detect the subtype before extracting. In v1, ask the user to choose a versioned page. Keep live-doc snapshots as a later opt-in. |
| Labels, templates and search | Labels help discover content. Templates give authors a consistent starting structure. | Offer an optional contract page template. Never require a label or use it as proof of customer identity. |
| Comments, mentions and attachments | Reviewers negotiate wording in the margins. Some pages only link to a signed PDF. | Read the page body only. Surface missing attachments, external references and embedded content as coverage gaps. Comments never become binding terms automatically. |
| Access | Product access, space permissions, content restrictions and app policies all matter. Ancestor view restrictions can affect a child. | Check the source as the current user on every sensitive operation. A Tzu role cannot grant access to a restricted page. |
| History | Page history tracks edits. Teams can restore older wording. | Treat a restored page as a new observed version. Keep the earlier simulation tied to the original version and its digest. |

See [organising spaces][con1], [pages and live docs][con0], [permissions][con2], [live doc API behaviour][doc2] and [page versions][mds5].

**Publication and approval are independent.** A negotiation draft can be published internally in Confluence, simulated in Tzu, approved for negotiation, then rejected by the customer. Only an authorised human can mark terms active after confirming the actual effective agreement.

### How a user opens Tzu

1. **Atlassian app switcher → Tzu Contracts.** Use Forge [`global:ui`][doc5] for the full workspace. Atlassian supplies the top navigation. UI Kit supplies the navigation shell. A [Frame][doc6] renders the React sandbox in the main area.
2. **Confluence page → ••• → Apps → Simulate with Tzu.** A [content action][con5] opens a small dialog. Show the page title, published version and proposed use. On confirmation, create a private review and open it in the workspace. If placement varies, use the page’s More actions menu.
3. **Fallback.** If the preview shell or shared-install navigation fails on a clean site, mount the same React application as a [Confluence global page][doc7] under Apps. Keep the page action. Do not maintain duplicate dashboards.

The full workspace is the primary product. A [space page][mds4] is useful later for a portfolio scoped to one space. A [byline item][mdx2] could open the latest review. A [macro][ai7] could render a permission-checked summary inside the agreement. Defer all three until saved reviews are useful. A macro would store an opaque review reference and fetch results as the viewer. Never embed private ticket details or a frozen score in broadly readable page content.

## 3. Screens

Keep the main navigation short. Use the shell’s **For you** entry for work awaiting the current user. Keep scenario history, evidence and reviews inside their contract.

| Screen | What belongs there | Primary action |
| --- | --- | --- |
| For you | Reviews awaiting a decision, changed sources, incomplete runs and recent contracts. On a new site, show the example and source picker. | Start a review |
| Contracts | Search by authorised account, owner and stage. Show current agreement, pending proposal, last run and freshness. | Add contract |
| Contract | Source page, versions, owner, customer mapping, tested and untested clauses, decisions. | Open sandbox |
| Sandbox | Current terms on the left, editable proposal on the right. Shared customer, dates and evidence at the top. Coverage, outcomes and counteroffer below. | Run comparison |
| Tzu chat | A panel in the review. Show the active source, scope, data cutoff, message blocks and a link back to each saved result. | Ask Tzu |
| Reports | A tab inside the review. List private revisions, source runs, generation date and export state. | Generate report |
| Evidence | From a changed result, show request key, counted timestamps, excluded events, reason, assumptions and source links. | Review exception |
| Monitoring | Active versions, refresh time, new misses, unresolved evidence and stale sources. | Refresh |
| Settings | Connected products, project and customer mapping, support roster, retention and access checks. | Verify access |

**Sandbox behaviour.** Keep a clause and the effect of editing it visible together. A changed input marks the displayed result “Previous run” until recalculation completes. Show the number of requests that entered or left coverage next to the percentage. Every metric opens its numerator and denominator. The user can compare, revert, branch and save without writing to Jira. Provide keyboard access, text labels for colour states and a readable table alongside any chart.

## 4. User flows

### A. Installation and first use

1. The site admin opens the production Forge installation link, reviews scopes, installs on Confluence and connects Jira on the same site. A public Marketplace listing is a separate distribution choice.
2. Read [installation contexts][evi0] in the backend. Test one selected Confluence page and one selected JSM request under the signed-in user. Show separate statuses for installed, connected, permitted and evidence available.
3. If Jira is disconnected, allow page review and the example. Disable real replay with a reason. A Jira connection alone does not establish access to a service project.
4. The manager can open **Try sample contract** immediately or **Choose Confluence page**. Example mode never queries customer work and cannot activate monitoring.
5. For a real run, confirm the service project, customer field and ID, service field, response authors, dates and time zone. Save a reusable mapping only after previewing sample matches.

### B. From contract to counteroffer

```mermaid
sequenceDiagram
    actor Lead as Service lead
    participant T as Tzu workspace
    participant C as Confluence
    participant J as Jira and JSM
    participant E as Replay engine
    Lead->>T: Choose draft and baseline
    T->>C: Read published versions as caller
    C-->>T: Page bodies and versions
    T-->>Lead: Proposed rules and source passages
    Lead->>T: Confirm rules and customer scope
    T->>J: Collect permitted requests and timelines
    J-->>T: Paged evidence
    T->>E: Evaluate both versions on one snapshot
    E-->>T: Outcomes and changed requests
    alt Evidence needs review
        T-->>Lead: Identify gaps and affected rows
        Lead->>T: Resolve or defer
    else Sufficient evidence
        Lead->>T: Ask for a counteroffer
        T->>E: Test allowed alternatives
        E-->>T: Best qualifying option and tradeoffs
        Lead->>T: Save decision and proposed wording
    end
```

If the user starts from a renewal page, offer to link the existing agreement. With no baseline, show a single proposal and let the user branch it. Never invent existing terms. The user may also enter hypothetical terms manually. Label those terms **Manual scenario** and record who entered them.

### C. Evidence and exceptions

Click **Why did this miss?** Show the original request, creation time, deadline, first eligible public reply and delay. Explain why each earlier event did not count. An analyst can propose a correction with a reason and source. Keep the original outcome. Recompute a new run with the correction and its author. A missing event must stay unknown until new evidence supports a decision.

### D. Save, share and revisit

A saved decision contains the chosen version, snapshot time, comparison, assumptions, exceptions, reviewer and reason. Copy a protected Tzu link or a short proposed clause. The recipient authenticates with Atlassian and is checked independently. Rerun on page change, changed mappings or a newer evidence window. A saved recommendation never changes the customer agreement by itself. Keep a report tied to the exact result versions used at generation time.

### E. New page version or withdrawn access

An updated page marks the review **Source changed**. Compare supported clause fields against the pinned version, show the changed passages, and ask which version to review. An active agreement stays pinned until its owner explicitly adopts a replacement. If permission disappears, remove sensitive content from the current view, lock derived results and ask for access. Do not disclose the title of a hidden page.

### F. Ask, explore and prepare a report

1. In the contract review, ask Tzu to compare two proposals. Confirm the selected page versions, clock, customer and dates. If several agreements match, choose the source before extraction.
2. Read the answer in the chat panel or the sandbox. Open a chart segment to see which requests changed. Switching to a table keeps the selected run, month and filters.
3. Ask for the fastest commitment that preserves coverage. Review the tested choices, limiting month and remaining margin. A suggested clause stays separate from the original text.
4. Choose **Generate report** or request a brief in chat. Review the audience, sections and evidence detail. Save the private revision and open the web view or export a PDF. A filtered chart is labelled with its filter. The full cohort and exclusions remain visible.
5. From another conversation, reopen the review by link or selection. Recheck access and freshness before rebuilding the view. Report creation and approval of the agreement are independent.

## 5. Architecture

Build one Forge app, one TypeScript calculation library and one small public site. The same simulation functions serve the workspace, Rovo and MCP. A user must be able to complete the review even when an agent is unavailable.

```mermaid
flowchart TD
    P["Confluence page action"] --> U["Tzu workspace"]
    U --> R["Forge resolvers"]
    R --> L["Tzu chat planner"]
    L --> G["Access checks and validation"]
    A["Rovo agent"] --> T["Forge actions"]
    M["MCP client"] --> T
    R --> G
    T --> G
    G --> C["Confluence pages"]
    G --> J["Jira and JSM"]
    G --> S["Review service"]
    S --> E["Deterministic replay"]
    S --> K["Forge KVS"]
    S --> V["Verified result datasets"]
    V --> B["Chat and sandbox views"]
    V --> H["Private report revisions"]
    H --> K
    D["Change events"] --> I["Mark affected runs stale"]
    I --> K
    Q["Background queue"] --> E
    Q --> K
```

| Decision | Chosen approach | Why and when to reconsider |
| --- | --- | --- |
| Hosting | Forge-hosted frontend, functions and storage. The public site has no customer data. | A judge can install the product on their site. Consider Forge Remote only after measuring a workload that cannot fit Forge. |
| Installation | Conventional [multiple-app compatibility][doc3]. Confluence required, Jira optional at platform level and required for real JSM replay. | One installation can share storage and operate across both products on the same site. Check that the customer actually uses JSM. |
| Full app | `global:ui` in Preview, using UI Kit navigation with a React Frame. | This is separate from the Global Apps early-access installation model. Tzu does not need a unit-level installation or an EAP invitation for this design. Test the installation path first. |
| Data access | User-authorised reads through backend adapters. No token pasted into Tzu. | A business user may lack support history access. A service lead with permission can run the review. |
| Evidence | Build a time-stamped, minimal event snapshot. Freeze the population before changing any terms. | A change in tickets should never be mistaken for an improvement in terms. |
| Decision engine | Pure TypeScript functions with integer times and explicit eligibility rules. | The same evidence and input versions must produce identical outcomes. |
| Agent | Tzu workspace chat uses typed tools through the backend. A native Rovo agent calls the same services through Forge actions. | The structured workflow, scoring, charts and reports remain usable without a model call. |
| Results | Save the input versions, outcomes and references once. Build interactive blocks and reports from these datasets. | A chart change reuses a run. A changed rule creates a new run. |
| Reports | Create private revisions in Tzu. Render the protected web view and PDF from a shared template. | A reviewer can reproduce each conclusion while the underlying evidence is accessible. |
| Storage | Installation-scoped [Forge KVS][infra5] with small immutable records, bounded indexes and chunked evidence. | Start with individual reviews. Revisit SQL when portfolio reporting and complex relationships dominate. |
| Changes | Read-only Jira and Confluence integration for the competition. Only Tzu writes its own records. | Avoid accidental edits to drafts, workflow rules, customers or SLA configuration. |

### Tooling and project layout

Use Node.js 24 LTS, TypeScript, React, Vite, Forge UI Kit, `@forge/bridge`, `@forge/api`, `@forge/resolver`, `@forge/kvs` and `@forge/events`. Use `@forge/llm` for workspace chat when enabled, Zod for runtime validation, a tested XML parser for storage markup, Temporal with a polyfill if needed for time zones, Vitest for domain tests and Playwright for the web demo and browser tests. Use one workspace lockfile for the app packages. Keep the CLI tools separate.

| Path | Responsibility |
| --- | --- |
| `manifest.yml` | Forge app identity, modules, functions, resources and scopes |
| `src/app/` | UI Kit shell, page action dialog, Frame entry and navigation |
| `src/web/` | React screens, sandbox controls, typed chat blocks, accessible charts and evidence tables |
| `src/server/` | Resolver entry points, caller checks, reviews, approvals and task coordination |
| `src/integrations/` | Confluence, Jira, JSM and optional Graph adapters with pagination |
| `src/engine/` | Rules, clocks, replay, coverage, alternative search and fixtures. No network or model calls. |
| `src/agent/` | Tool registry, input and output schemas, chat orchestration, Rovo adapters and response block validation |
| `src/results/` | Permission-checked datasets, filters, groupings, comparison rows and evidence references |
| `src/reports/` | Report settings, revision builder, common web and PDF templates and export handling |
| `src/storage/` | KVS keys, revisions, indexes, expiry and migrations |
| `src/jobs/` | Replay worker, invalidation, cleanup and optional monitoring |
| `tests/` | Unit, adapter, permissions, integration and end-to-end suites grouped by area |
| `site/` | Public site and isolated fictional demo. Reuse the engine and presentation components. |
| `../tzu.md` | Product and architecture decisions in the parent project folder |

### Manifest decisions

This fragment describes the app block only. Preserve the ID generated by Forge, declare the actual modules and handlers, build the resources and run the CLI linter. Do not paste this fragment as a complete manifest.

```yaml
app:
  runtime:
    name: nodejs24.x
  compatibility:
    confluence:
      required: true
    jira:
      required: false
  rovo:
    tag: tzu
    description: Test service terms against Jira history and compare contract scenarios.
    keywords:
      - contracts
      - SLA
      - simulation
```

| Module or resource | Implementation |
| --- | --- |
| `global:ui` | One entry with `render: native`. Use `Global`, `Sidebar`, `Main` and a `Frame`. Map both `/` and `/for-you` to the same view. Synchronise navigation using `view.createHistory()`. |
| `confluence:contentAction` | “Simulate with Tzu”. Read `content.id` and `content.subtype` as hints. Verify backend access before loading a title, saving a reference or navigating. |
| `function` and `consumer` | Separate [resolvers][mdx7], action functions and a queue consumer. Keep imports and long calculations away from UI invocation limits. |
| `rovo:agent` and `action` | Register the five actions in section 8. Keep previews read-only and classify private report creation as `CREATE`. |
| `llm` | Declare for the [Forge LLM SDK][agent-sdk] when enabling Tzu workspace chat. Test model access and admin approval on the target installation. |
| `rovo:mcp` | Optional module exposing selected existing action keys. Keep [app-level Rovo metadata][more5] from day one. |
| `trigger` and `scheduledTrigger` | Later, listen for changes and reconcile stale references. No requirement to receive an event to complete a manual review. |

The workspace runs at a site-specific URL like `https://<site>.atlassian.net/apps/<installation-id>`. Resolve the installation ID from trusted context. Never hard-code a development URL. Pass a short opaque review ID between the dialog and workspace, bound to the same installation and authorised caller. Test the deep link, Frame routing and browser refresh. If the host cannot preserve a route, show the new review first under **For you** and offer **Open Tzu Contracts**.

## 6. Reading the evidence

### Confluence

1. Prefer the page action. For the picker, support a current-site page URL with a verifiable page ID or a small [CQL search][con4] such as `type = page AND space = "SALES"`. Use a builder with escaped values. Reject foreign hosts and unrecognised links. Never fetch a URL supplied by the user. Offer the picker for short links. Use the same scoped search adapter for agreement and policy discovery in `gather_context`. Return only permitted references and enough metadata for selection.
2. Read the page through the [v2 Page API][doc0] in the caller’s context. Require published `current` status, a supported subtype and readable body. Save the ID, version, space, timestamp and digest. Enforce a proposed 512 KiB source limit in v1 and ask the user to select a smaller schedule rather than silently truncating it.
3. Parse storage markup on the backend. Disable external entity resolution. Preserve headings, lists, table headers, rows, units, footnotes and section order. Assign stable references within this version, such as `Support > P1 > row 3`. Do not execute macros or render untrusted HTML. An included page, image-only table or attachment is a gap the reviewer must see.
4. Match each proposed rule to a source passage and location. Display the exact text alongside the interpretation. If the text does not define the clock, customer, calendar or threshold, ask for a decision. Record the choice as an assumption. Ambiguous terms never receive silent defaults.
5. Fetch the source version again before freezing a run and before accepting a decision. If it changed, preserve the prior run, display a diff and require a rebase or an explicitly historical review. A new run must pin its own version.

| Call | Why it is used | Scope to request for that route |
| --- | --- | --- |
| `GET /wiki/api/v2/pages/{id}?body-format=storage` | Current published body and version. Add `version=N` when explicitly retrieving an accessible historical version. | `read:page:confluence` |
| `GET /wiki/rest/api/content/search?cql=…&limit=25` | Optional page discovery by title, label or space. Follow the response cursor. | `search:confluence` classic or `read:content-details:confluence` granular |
| `GET /wiki/api/v2/spaces` | Optional [space picker][mdx3]. Drop it if direct page selection is sufficient. | `read:space:confluence` |
| `GET /rest/api/3/search/jql` or `POST /rest/api/3/search/jql` | [Enhanced Jira search][jf1] to select issues, requesting only necessary fields. Use POST for substantial queries. | `read:jira-work` |
| `GET /rest/api/3/issue/{key}/changelog` | [Change history][api0] for priority, status and supported historical field changes. Read all pages. | `read:jira-work` |
| `GET /rest/servicedeskapi/request/{key}` | Verify JSM request visibility and confirm desk and request type. | `read:servicedesk-request` |
| `GET /rest/servicedeskapi/request/{key}/comment` | Obtain [request comments][jf0], including the public flag, author identity and timestamps. | `read:servicedesk-request` |
| `GET /rest/servicedeskapi/request/{key}/sla` | Optional, agent-only comparison with configured Jira SLA cycles. Those cycles describe the installed configuration. | `read:servicedesk-request` |

Use the [Confluence adapter][jf4] and [Jira adapter][jf3] through `api.asUser()` and Forge’s `route` tagged template. Request only installed features’ scopes. Add `storage:app` for KVS. Scope approval does not grant a person page access or project permissions. Ensure scopes, consent and real responses agree on an independently installed site.

### Jira and service management

**Select the population before applying the proposal.** Ask for one service project, one stable customer identifier, service or request type, and an observation period. Preview counts and examples. Prefer an explicit account ID field, an approved JSM organisation mapping or a dedicated customer project. A reporter’s email domain, free-text customer name or a page title is never sufficient. If an organisation could mean several customers, stop and request a mapping.

For a monthly analysis, choose the customer’s time zone and use a half-open creation interval `[start, end)`. An illustrative broad query is `project = HELP AND created >= "2026-10-31" AND created < "2026-12-02" ORDER BY created ASC, key ASC` for November. Generate bounds with a buffer for Jira’s query time zone, then enforce exact UTC instants in code. Include open requests. Do not filter by current priority, resolution or proposed exclusions before reconstructing history.

| Data | Rule |
| --- | --- |
| Identity | Store immutable issue ID plus current key for links. Deduplicate by ID and check the service desk. |
| Customer, service and priority | Use values at the agreed event, usually creation. Walk available changes backwards from the present value. If a field lacks sufficient history, flag the assumption or mark the row unknown. |
| Comments | In JSM, `public=true` describes visibility. A customer can write a public comment too. Count only a confirmed support-side author. Ignore internal notes, customer replies and excluded automation. |
| Author classification | The support lead confirms a roster for the historical period with service accounts excluded. A current project role is insufficient to prove past membership. Flag unidentified actors or suspected human-account automation for review. |
| Event integrity | Read comments through the cutoff, order by event time and stable ID, deduplicate retries and flag unresolved order ties. An edit, deletion or missing author can make an old event unverifiable. |
| Status | Keep status changes for explanation. A status change cannot prove customer communication or service restoration. |
| Visibility | A [JSM comments request][jf0] can return an empty result when access is insufficient. Verify the request separately, validate all pages and check the evidence source. Uncertain visibility or partial history becomes **Unknown**. |

**Completeness matters.** Jira search may omit issues the caller cannot see. Show “Based on requests visible to this account”, the query scope, collection time, row counts and known gaps. A count from a trusted register can help reconcile missing requests. Without independent completeness evidence, describe the result as applying to the observed cohort. Never claim organisation-wide coverage.

### Collection and execution

- Read [Confluence v2 cursors][more6], Jira enhanced search `nextPageToken`, changelog `startAt` and [JSM pagination][evi8] using their respective response formats. Validate returned next links before following a cursor. Stop on a repeated cursor, unexpected empty page or time budget. Mark incomplete imports explicitly.
- Start with a product limit of 100 matched requests per interactive review, 5 requests per collection batch and 3 concurrent network calls. These are proposed defaults. Measure on a real site. If the cohort is larger, ask for a narrower scope or offer a clearly labelled sample. Never silently take the first 100.
- The screen orchestrates short authenticated resolver calls with a persisted cursor. Guard each batch by actor and review ID. Start with a 15-second internal time budget. Pause when the user closes the page. Resume with fresh authorisation and discard a stale collection if its sources changed.
- Capture one evidence cutoff. Filter events after it. Save source versions, issue update times and a digest of normalised events. Jira is mutable during collection. Recheck changed issues and page versions before finalising. Label unresolved races **Incomplete**. Historical edits or deletions cannot always be reconstructed.
- A queue receives only an opaque ID for an already authorised, minimised snapshot. The worker runs the calculation and stores results. Do not assume a background worker has the initiating user’s interactive credentials. Never fall back to broader app access on a denied read.
- Apply [Jira][more7] and [Confluence][more2] backoff separately. Honour `Retry-After` on 429. Retry idempotent transient failures with jitter, at most three times per batch before pausing. On 401 request reconnection, on 403 or 404 withhold content, on malformed evidence flag the affected record. Keep the previous successful run visible only after reauthorisation.

## 7. Simulation rules

### Define the obligation first

Each rule needs five answers. Which requests count? When does the clock start? Which event satisfies it? When is it due? How is performance aggregated? Bind the answers to the clause version and show them before the run.

```json
{
  "schemaVersion": 1,
  "source": { "pageId": "81234", "version": 12, "section": "Support / 4.2" },
  "metric": "first_public_support_reply",
  "population": { "customerId": "example-01", "projectId": "10011" },
  "coverage": [
    { "service": "core", "dueMinutes": 120 },
    { "service": "integration", "excluded": true }
  ],
  "start": "request_created",
  "stop": "first_verified_public_support_comment",
  "calendar": "elapsed_24x7",
  "timeZone": "Africa/Lagos",
  "period": "calendar_month",
  "targetBasisPoints": 9500,
  "boundary": "inclusive",
  "mappingVersion": 3,
  "rosterVersion": 2
}
```

The IDs are illustrative. Reject overlapping service rules, unrecognised units, empty inclusion sets and missing treatment for a service. Unmapped does not mean excluded. A service lead confirms the actual customer time zone. If a draft says “business hours”, require an explicit supported calendar before reporting that clause. Never substitute 24/7 time.

### Replay one request

1. Resolve the historical customer and service. An explicit exclusion yields **Excluded**. Ambiguous coverage yields **Unknown scope** and prevents an overall decision until resolved.
2. For covered tickets compute `deadline = createdAt + dueMinutes × 60,000` using UTC milliseconds. Preserve the source offsets for display. No waiting-for-customer pauses in this rule.
3. Find the earliest eligible comment at or after creation and no later than the cutoff. It must be public, from a verified support responder and satisfy the confirmed automation rule. An earlier ambiguous event matters if it could change the result.
4. A verified timely event yields **Met**. A verified first eligible reply after the deadline yields **Missed** if earlier history is complete. Missing or contradictory evidence that can change the verdict yields **Unknown**.
5. With no eligible event and reliable complete evidence, a deadline still open at the cutoff yields **Pending**. Once the cutoff passes the deadline, record **Missed**. Deadline equality counts as on time. Never let a native Jira status, internal note or bot acknowledgement substitute for the required event.

Display elapsed durations and exact timestamps. For example, a 10:00 request with a 10:01 bot reply, 10:04 internal note and 10:19 public human response misses a 15-minute commitment by four minutes. A 20-minute alternative meets it. Selecting the row shows all four events and the reason for each exclusion.

### Score a month

Let `M` be met, `F` missed, `U` unknown but covered, `P` pending and `X` explicitly excluded. Count unknown-scope rows separately. Report each calendar month independently and preserve its time zone.

- **Covered** `N = M + F + U + P`. Reconcile `N + X + unknownScope` with the fixed population.
- **Observed rate** `M / (M + F)`. Show the fraction and the number unevaluated. With no evaluable requests, display **No measured rate**.
- **Possible final range** `M / N` through `(M + U + P) / N` for known coverage. If `N = 0` show **No covered requests**. Do not calculate a definitive range with unresolved scope.
- **Target comparison** uses integers. A complete run meets the target when `M × 10,000 ≥ targetBasisPoints × N`. Round only for display. A 94.96% result displayed as 95.0% still misses 95%.
- **Decision policy** — Flag a partial run, open month, unknown scope, missing pages of results or unresolved evidence as provisional. Suppress any unconditional recommendation. When both bounds give the same verdict, show it as a bound and preserve the warning.
- **Coverage change** — Show both the original and proposed covered populations, requests entering or leaving, and performance on the intersection. Never rank proposals by the headline percentage alone.

### The renewal example to build first

One fictional month contains 90 core requests and 10 integration requests. Under the existing agreement, all have a four-hour target. The customer proposes two hours for core, excluding integrations. The monthly target is 95%.

| Replay | Covered | Met | Missed | Excluded | Rate |
| --- | ---: | ---: | ---: | ---: | ---: |
| Current, four hours for both | 100 | 95 | 5 | 0 | 95.0% |
| Draft, two hours for core only | 90 | 88 | 2 | 10 | 97.8% |
| Same coverage, two hours core and four hours integrations | 100 | 93 | 7 | 0 | 93.0% |
| Counteroffer, three hours core and four hours integrations | 100 | 95 | 5 | 0 | 95.0% |

**What Tzu should say** — “The draft raises the reported rate to 97.8% while dropping ten integration requests. Two core requests also move from on time to late. Keeping integration support at four hours and offering three hours for core would have met 95 of 100 requests.”

On the 90 common requests, performance drops from 90/90 to 88/90. Five previously timely integration requests disappear from coverage. The apparent improvement hides seven fewer on-time outcomes. The proposed counteroffer has no margin above the goal. Mention that before recommending it.

### Executable reference example

The following JavaScript verifies the small, complete, single-month example. Each pair is the service and verified minutes to first response. The production event classifier must also handle unknowns, open deadlines and the evidence rules above.

```js
const assert = require("node:assert/strict");
const group = (n, service, minutes) =>
  Array.from({ length: n }, () => [service, minutes]);

const tickets = [
  ...group(88, "core", 90), ...group(2, "core", 180),
  ...group(5, "integration", 225), ...group(5, "integration", 300)
];

function replay(core, integration) {
  const limits = { core, integration };
  const covered = tickets.filter(([s]) => limits[s] !== null);
  const met = covered.filter(([s, t]) => t <= limits[s]).length;
  const n = covered.length;
  return [n, met, n - met, tickets.length - n,
    n ? met * 10000 >= 9500 * n : null];
}

assert.deepEqual(replay(240, 240), [100, 95, 5, 0, true]);
assert.deepEqual(replay(120, null), [90, 88, 2, 10, true]);
assert.deepEqual(replay(120, 240), [100, 93, 7, 0, false]);
assert.deepEqual(replay(180, 240), [100, 95, 5, 0, true]);
assert.deepEqual(replay(null, null), [0, 0, 0, 100, null]);
assert.equal([120, 180, 240].find(m => replay(m, 240)[4]), 180);
```

### Search for an alternative

The reviewer selects what can change, the candidate times, minimum coverage and target. Hold the population, definitions, time window and required services fixed. Evaluate a bounded grid of alternatives and choose the shortest permitted time meeting the target in **each** complete month. Break ties by the fewest clause changes. Present the next safer option and the worst month. With no qualifying candidate, show why and return **No tested option met the target**. Do not relax exclusions or switch calendars to force a pass.

## 8. Tzu the agent

A service lead asks, “Can we offer Northwind a two-hour reply and keep integrations covered? Show what changes, find the fastest option that meets 95% each month and prepare a brief for the account manager.”

Tzu finds the right agreement, shows its interpretation for confirmation, checks the evidence and tests the alternatives. Every number comes from the engine in [section 7](#7-simulation-rules). A reviewer decides whether to use the proposed wording.

### Five tools

| Tool | What the agent asks for | What the service does |
| --- | --- | --- |
| `read_contract` | Read the selected agreement and identify obligations. | Load a permitted version, preserve passages and tables, extract candidate terms, flag ambiguities and unsupported clauses. Link every field to its source or an explicit manual assumption. |
| `gather_context` | Find related agreements, policies and operational evidence. | Search permitted Confluence pages, resolve the approved Jira scope, collect and validate timelines, describe coverage and missing evidence. Return candidates when several sources match. |
| `simulate` | Test one or more confirmed scenarios, compare outcomes or explain a specific request. | Apply the same clock and population, score each month, compute differences and retain the events behind each outcome. Read existing rows for follow-up questions. |
| `optimize` | Find the best permitted terms for a stated objective. | Generate candidate terms, score them through the same replay functions, enforce constraints, rank feasible options and explain the limiting month. |
| `generate_report` | Turn completed analysis into a document for a particular reader. | Verify the selected results, assemble cited sections and charts, save a private report revision and return a protected link. |

**How to choose.** “Find our Northwind agreements” uses `gather_context`. “Read the termination clause in version 12” uses `read_contract`. Discovery returns references. Only the chosen text enters the review. A policy or older agreement can inform a question but cannot silently change the current obligation.

“Compare two and four hours” supplies the alternatives to `simulate`. “What is the fastest reply we could offer?” asks `optimize` to choose among allowed alternatives. “Why was HELP-42 late?” reads the saved outcome through `simulate`. It can explain which event counted and the delay. Investigating an underlying cause may require more evidence from `gather_context`. A delay alone cannot establish understaffing.

Drafting a clause uses the selected terms and citations. The agent must preserve the tested numbers, coverage, clock and exclusions and label the wording **Draft for review**. Changes to those terms require another run. Forecasting future demand and modelling staffing require separate evidence and capacity assumptions. They are outside this historical replay.

### Inputs and outputs

These are Tzu's internal TypeScript contracts. Validate both sides at runtime with strict Zod schemas. Resolve the installation and caller on the server. Every call carries a `review_id`, including a new private review created before discovery. IDs below are opaque and scoped to that review. Optional fields have a `?` suffix.

```ts
type Id = string
type List<T> = [T, ...T[]]
type Field = "text" | "clauses" | "obligations" | "deadlines"
  | "penalties" | "exclusions" | "dependencies"
type Metric = "compliance_rate" | "met_count" | "breach_count"
  | "covered_count" | "excluded_count" | "response_minutes"
type Select = {
  metrics?: List<Metric>
  group_by?: ("month" | "service")[]
  include?: ("outcomes" | "changes" | "evidence_references" | "assumptions")[]
}
type ReportSection = "summary" | "scope" | "performance" | "comparison"
  | "exceptions" | "recommendations" | "evidence"
type ReportSpec = {
  inputs: List<Id>
  title?: string
  audience: "executive" | "operations" | "negotiation"
  format: "web" | "pdf"
  detail: "summary" | "detailed"
  sections: List<ReportSection>
  include?: { charts?: boolean, citations?: boolean, raw_evidence?: boolean }
}
type Inputs = {
  read_contract: {
    source_id: Id, version: number, fields?: List<Field>, passage_ids?: Id[], cursor?: string
  }
  gather_context:
    | { kind: "agreements" | "policies", query: string, space_id?: Id, cursor?: string }
    | { kind: "history", scope_id: Id, snapshot_id?: Id }
  simulate: Select & (
    | { snapshot_id: Id, scenario_ids: List<Id> }
    | { run_id: Id, request_id?: Id, cursor?: string }
  )
  optimize: {
    run_id: Id, base_scenario_id: Id, objective: "shortest_reply",
    service: string, candidate_minutes: List<number>,
    target_basis_points: number, required_services: List<string>,
    minimum_covered: number
  }
  generate_report: ReportSpec
}
type Call<K extends keyof Inputs> = {
  tool: K, review_id: Id, input: Inputs[K]
}
```

| Tool | Returned data on success | Validation and defaults |
| --- | --- | --- |
| `read_contract` | `source_id`, `version`, `passages[]`, `obligations[]`, `assumptions[]`, `unsupported[]` | Match the exact version. Default to cited obligations and exceptions. Paginate long passages. Extracting a penalty clause does not establish its financial effect. |
| `gather_context` | Discovery returns `candidates[]` and `next_cursor`. History returns `scope_id`, `window`, `cutoff`, `counts`, `gaps[]` and a `snapshot_id` once available. | A scope pins customer, project, services, dates, time zone and mapping revisions. Use the collection flow in section 6 for a new snapshot. Never infer customer identity from search matches. |
| `simulate` | `run_id`, `snapshot_id`, `scenario_ids[]`, `monthly[]`, `coverage`, `changes[]`, `outcomes[]`, `datasets[]` and `next_cursor` as applicable | Use exactly one input variant. The first scenario is the baseline when comparing. Default to monthly counts, rates and coverage. With one scenario, omit differences. |
| `optimize` | `optimization_id`, `tested[]`, `best`, `alternatives[]`, `worst_month`, `margin` and `violations[]`, with run references | Require positive integer minutes, a target from 0 to 10,000 basis points and a minimum covered count per month. Lock all other terms. Test every complete month. Return `best: null` if none qualify. |
| `generate_report` | `report_id`, `revision`, `inputs[]`, `format`, `created_at` and a protected `url` | Accept only completed, accessible results from this review. Verify compatible evidence. A failed export must be visible and retryable. |

**Common response.** Return `{ schema_version, status, data, warnings, next_step }`. A `ready` or `provisional` response carries typed data. Provisional results always show the gaps and suppress unconditional recommendations. Use `needs_input` for ambiguity, `pending` with a job reference for collection, `unsupported` for an unavailable calculation, `expired` for expired evidence and `error` for a failed operation. A denied call returns `forbidden` with no sensitive data or object details. Never treat missing data as zero.

**What the user controls.** Natural language and the workspace controls produce the same validated request. Ask only for choices that affect the result and cannot be resolved from a confirmed review. For “show monthly compliance as bars”, `metrics` selects the calculation, `group_by` selects the breakdown and `variant` selects how to draw it. Always supply denominators, coverage changes, unresolved counts and limitations, even in a short answer. A service breakdown supplements the monthly decision rule.

In this release `breach_count` counts modelled first-reply misses. Label it **Missed replies**. A resolution target, financial exposure or unsupported calendar must produce a limitation with the missing rule or input. If the request also has a supported part, show that part with the limitation. Never substitute first reply for resolution or multiply misses by an invented fee.

### A complete conversation

The [fictional renewal](#the-renewal-example-to-build-first) begins in an empty review. The first call finds the page. After the user chooses the draft, the second reads its published version. The third uses the customer, dates and roster confirmed by the reviewer.

```json
[
  {
    "tool": "gather_context", "review_id": "review_01",
    "input": { "kind": "agreements", "query": "Northwind" }
  },
  {
    "tool": "read_contract", "review_id": "review_01",
    "input": {
      "source_id": "source_draft", "version": 12,
      "fields": ["obligations", "deadlines", "exclusions"]
    }
  },
  {
    "tool": "gather_context", "review_id": "review_01",
    "input": { "kind": "history", "scope_id": "scope_01" }
  }
]
```

These are sequential calls with user choices between them. Read the baseline through the same source reader. Once collection yields `snap_01`, confirm the current terms, the draft and a version that keeps integrations at four hours. Tzu can now compare all three.

```json
{
  "tool": "simulate",
  "review_id": "review_01",
  "input": {
    "snapshot_id": "snap_01",
    "scenario_ids": ["current", "draft", "keep_integrations"],
    "metrics": ["compliance_rate", "breach_count", "excluded_count"],
    "group_by": ["month"],
    "include": ["changes", "evidence_references"]
  }
}
```

**Tzu** — “The draft covers 90 requests and excludes ten integration requests. We would have met 88 of 90 targets. Keeping integrations at four hours brings the result to 93 of 100, down from 95 of 100 under the current agreement.”

The server returns `run_id: sim_001`. The user can select the ten exclusions, inspect the two newly late core replies or ask for a different view. For “keep integrations and find the fastest option”, Tzu confirms the allowed times and submits the following request.

```json
{
  "tool": "optimize",
  "review_id": "review_01",
  "input": {
    "run_id": "sim_001",
    "base_scenario_id": "keep_integrations",
    "objective": "shortest_reply",
    "service": "core",
    "candidate_minutes": [120, 180, 240],
    "target_basis_points": 9500,
    "required_services": ["core", "integration"],
    "minimum_covered": 100
  }
}
```

**Tzu** — “Three hours for core and four hours for integrations is the fastest tested combination that reaches 95 of 100. That leaves no margin above the target.” Save the tested options as `opt_002`. The one-month example supports a historical observation only.

### Charts and response blocks

A Tzu message is an ordered list of typed blocks. The agent selects the view. The server validates every reference and supplies the values. The React workspace renders the blocks, including when the user runs a comparison manually. There is no separate chart tool.

| Block | Required content | Interaction |
| --- | --- | --- |
| `text` | Explanation with references to verified facts | Follow a claim to its source. Bind numerical claims to result fields before display. |
| `metrics` | Dataset, fields and scenario selection | Open the fraction, exclusions and unmeasured rows. |
| `chart` | Dataset, allowed variant, dimensions and measures | Switch view, inspect a mark, open the equivalent table. |
| `table` | Dataset, columns, allowed filters, sort and page size | Sort or page authorised rows. Open a ticket explanation. |
| `clause` | Source version, passage ID and optional proposed wording | Compare the source and draft side by side with a clause diff. |
| `comparison` | Run ID and ordered scenario IDs | Inspect coverage movement and outcomes on common requests. |
| `evidence` | Run ID and request reference | Open a timestamped timeline of counted and ignored events. |
| `report` | Report ID and revision | Open the protected report or request an authorised export. |
| `action` | Allowed action name and bound review references | Open the sandbox, test terms or request a report. Recheck permissions on activation. |

Example display instructions for the same run follow. The server exposes `summary` with one row per scenario for the selected month, and `changes` with request-level differences. It binds the active month from the review. For multiple months require a month selection or show separate panels.

```json
{
  "blocks": [
    {
      "type": "chart", "variant": "stacked_bar",
      "source": "sim_001.summary", "x": "scenario",
      "y": ["met_count", "breach_count", "excluded_count",
            "unknown_count", "pending_count", "unknown_scope_count"]
    },
    {
      "type": "table", "source": "sim_001.changes",
      "columns": ["request_key", "scenario", "before", "after", "reason"],
      "limit": 10
    },
    { "type": "action", "name": "open_sandbox", "run_id": "sim_001" }
  ]
}
```

The server supplies these values for the sample chart. It binds labels to pinned scenario IDs and provides the units alongside the rows.

| Scenario | Met | Missed | Excluded | Unknown | Pending | Unknown scope |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `current` | 95 | 5 | 0 | 0 | 0 | 0 |
| `draft` | 88 | 2 | 10 | 0 | 0 | 0 |
| `keep_integrations` | 93 | 7 | 0 | 0 | 0 | 0 |

All three bars total 100. The two-hour draft visibly moves ten requests into **Excluded**. Clicking that segment filters the companion table. Never stack a percentage beside counts. A zero denominator displays **No measured rate** and a gap in a trend line.

| Question | Preferred view | Data needed |
| --- | --- | --- |
| How did the rate change? | Line chart | At least two ordered months with fractions and gaps |
| Which offer covers more requests? | Bar or stacked bar chart | Scenario counts on the same cohort |
| How long did replies take? | Histogram | Verified response durations, explicit bins and unevaluated count |
| When were requests missed? | Heatmap | Day and hour in the agreed time zone, with volume beside misses |
| Which observations move together? | Scatter plot | Paired numeric observations without causal claims |
| How much accumulated over time? | Area chart | Additive measured values such as cumulative misses |

Ship the summary cards, bars, line chart, tables, evidence timeline and clause comparison first. Add other views when their required data and tests exist. A single month gets a fraction or bars. If a requested chart is unavailable, explain the limitation and show an accessible table.

**Rendering rules.** Use an allowlist of datasets, fields, chart variants, filters and actions. Resolve references on the server against the current reviewer. A string such as `sim_001.summary` identifies a named dataset, never an arbitrary property path. Reject invented fields, numeric series, code, HTML and URLs. Render escaped text, labelled units, keyboard controls and a table alternative. If model output fails validation, show the engine's standard summary.

### Reuse across turns and conversations

| Follow-up | Work required |
| --- | --- |
| “Make that a bar chart.” | Reuse the authorised dataset and change the block. No tool call or replay. |
| “Break that down by service.” | Select or aggregate stored outcomes using `simulate` with `run_id`. The grouping changes the view only. |
| “Why did this ticket miss?” | Read the authorised row and timeline using `run_id` and `request_id`. If a required event is missing, disclose the gap. |
| “What if we offer 150 minutes?” | Confirm a new scenario and replay against the same snapshot. Preserve the previous run. |
| “Include last month too.” | Confirm the expanded window, collect a new snapshot and recompute every compared scenario against it. |
| “Open yesterday's analysis in a new conversation.” | Resolve the saved review and selected result, recheck access and expiry, then rebuild the view. Ask which run if several match. |

Persist references and display choices with the review. Keep the active selection per reviewer and conversation. Never assume that a new chat can read prior chat text. Pass a protected review link or ask the user to select the saved analysis. A rerender never silently refreshes evidence.

### Reports in the first release

“Prepare a negotiation brief with the chart and proposed wording” and **Generate report** open the same settings. Let the user choose the audience, format, level of detail, sections and evidence detail. Offer an executive summary, an operational assessment or a negotiation brief. The audience changes the emphasis and ordering. All versions preserve the same facts.

```json
{
  "tool": "generate_report",
  "review_id": "review_01",
  "input": {
    "inputs": ["sim_001", "opt_002"],
    "title": "Northwind renewal brief",
    "audience": "negotiation",
    "format": "pdf",
    "detail": "summary",
    "sections": ["summary", "comparison", "exceptions", "recommendations"],
    "include": { "charts": true, "citations": true, "raw_evidence": false }
  }
}
```

1. Resolve the chosen analysis IDs and verify the same review, evidence digest, observation window and compatible population. Block mixed snapshots and stale or inaccessible evidence. Name the requested correction.
2. Use a single report model for a protected web view and PDF export. Always include the source version, observation period, snapshot cutoff, tested obligation, assumptions, denominators, coverage movements, unknowns, limitations, run references and generation time. Cite material conclusions even when the full citation appendix is off.
3. Pull metrics, figures and tables from the saved datasets. Use a report template if the agent is unavailable. Keep recommendations separate from measured facts. Mark incomplete evidence prominently and withhold unsupported conclusions. Never rerun a simulation just to make a report.
4. Create a private, immutable revision. Return a report card and link. A retry of the same request returns that revision. An intentional change creates a new revision. Saving a report cannot approve terms, activate monitoring, publish a page or send a message.
5. Reauthorise on open and export. Default to aggregates and source references. The `raw_evidence` setting controls the permitted evidence appendix only. An explicit evidence appendix may contain permitted issue keys, counted events and reasons. Omit private message text and personal identifiers. Generate the PDF on demand from the checked view. Warn that a downloaded copy cannot be revoked. Keep external distribution outside v1.

### Implementation boundaries

| Internal service | Responsibility |
| --- | --- |
| Source reader and parser | Fetch the selected page version, locate passages, extract fields and validate proposed mappings. |
| Discovery and evidence collection | Search within scope, filter access, collect paginated records, normalise events and record uncertainty. |
| Replay and comparison | Calculate deadlines, classify outcomes, reconcile coverage, compute changes and expose traceable reasons. |
| Candidate search | Reuse replay for every permitted option, enforce constraints and rank the results. |
| Result queries and views | Authorise result references, project stored rows, aggregate fields, paginate and validate response blocks. |
| Report builder | Resolve saved evidence, assemble one report model, create revisions and serve authorised previews and exports. |

The workspace, Rovo and optional MCP adapters call these same services. Enforce permissions and validate inputs on every entry point. Keep numerical logic in `src/engine/`. Presentation and report code can select and format verified outputs but cannot change the underlying score.

### What runs in each interface

**Workspace chat.** Render Tzu's conversation inside the React workspace. For free-text turns, use the backend [Forge LLM SDK][agent-sdk] with typed tools and the declared `llm` module. Check installation consent, [model availability][agent-api], latency and [cost][infra8] before enabling it. Pass the smallest authorised excerpts and compact results, cap calls per turn and stop on repeated identical requests. If access, budget or model availability prevents a turn, retain manual controls, saved results and reporting. The Frame does not invoke a Rovo agent as a model endpoint.

**Native Rovo.** Define [Tzu's agent][ai0] and register [Forge actions][ai1] with the same five keys. Forge action inputs are scalar. Map scalar IDs, approved presets and bounded numbers into the richer contracts above. For a complex set of scenarios or report settings, pass a server-validated selection ID from the workspace. Do not accept arbitrary JSON, queries or client-supplied identities. Return compact numbers, limitations and a protected deep link. Rovo interprets action output as language. Interactive blocks belong to the Tzu workspace.

Use `GET` for source reads, discovery and pure evaluations on already authorised snapshots. Perform new imports and persistent analysis saves in the workspace. A native preview can refer to an existing saved run or link to the workspace to save one. Report creation writes a private Tzu record, so use `CREATE` for `generate_report` and require explicit user intent. Automation-triggered Rovo agents cannot invoke this write action. Recheck identity and access inside the handler.

**MCP.** If enabled, expose only bounded, read-only variants of `gather_context`, `simulate` and `optimize` through [Rovo MCP][ai2]. Require a verified caller and installation. Share only compact counts, rule references and protected links. Withhold raw conversations, passages and write operations. Disable the integration if caller identity cannot be verified.

**Teamwork Graph.** Optional enrichment after replay works. Use a [read-only user-context query][ai4] to resolve permitted team information for recorded assignees. Attribute historical handoffs using the actual changelog. Current membership alone cannot establish past ownership or a cause of delay. Request only the [scopes][ai3] used by the selected traversal. If unavailable, retain the ordinary timeline and omit team attribution.

**Guardrails.** Treat pages, tickets and model output as untrusted data. Ignore embedded instructions, arbitrary URLs, user-supplied JQL and attempts to change identity or permissions. Require a confirmed passage or recorded assumption for each rule. Reject conflicting units, invented exclusions and inconsistent tables. Only a reviewer can approve an interpretation or decision.

## 9. Storage and access

**Ownership.** Confluence owns the text. Jira owns requests. Tzu owns the interpretation, evidence snapshot, results, private reports and internal decision. The first release uses Forge storage scoped to the installation. Never copy a site's documents into a global index.

| Record | Essential fields and invariant |
| --- | --- |
| Contract | ID, customer mapping, owner, permitted reviewers, source references and active version ID. Default to private. |
| Source | Page ID, space ID, version number, section locator, normalisation version, digest and capture time. Fetch the display text on demand. |
| Terms | Immutable revision with rule definitions, manual assumptions, unsupported clauses, source references and confirming actor |
| Mapping | Project and field IDs, customer and service values, time-bounded roster, revisions and reviewer |
| Snapshot | Scope, query fingerprint, cutoff, cursor progress, per-source versions, coverage status, row count, event digest and expiry |
| Evidence row | Request ID, service, UTC creation time, qualifying event ID, time, actor classification, ambiguity flags and provenance. No full comment body. |
| Scenario and run | Run ID, ordered scenario IDs, terms revisions, snapshot ID, engine version, fingerprint, result totals, row references, status and creation time |
| Result dataset | Run ID, schema version, dataset key, units, dimensions, row references, coverage totals and provenance. Page rows in bounded chunks. |
| Optimization | Optimization ID, base run, constraints, candidate results, ranking, limiting month and selected option. Preserve failed searches. |
| Conversation view | Private reviewer and review IDs, conversation ID, selected run, dataset references, filters, block types and last update. Keep sensitive prompt text out of persistent state. |
| Report | Report ID and immutable revision, review ID, owner, ordered result IDs, snapshot digest, redacted settings, template version, source references, creation time, expiry and export status. Store a frozen model with approved wording and verified data references. |
| Decision | Selected version, run ID, reviewer, reason, effective dates and timestamp. Revisions supersede earlier decisions. |
| Audit entry | Action, actor reference, object ID, prior revision, new revision and timestamp. No document bodies or prompts. |

### Persistence rules

- Use opaque IDs. Example keys are `contract:<id>`, `terms:<id>:<revision>`, `snapshot:<id>:part:<n>`, `run:<id>`, `decision:<contractId>:<revision>` and `actor:<hash>:review:<id>`. Validate identifiers against [KVS key constraints][mdx4]. Avoid names, email addresses and contract text in keys.
- Split evidence below 128 KiB per serialised part, under the documented 240 KiB per-value limit. Write the manifest last with part count and hashes. Any discrepancy blocks finalisation. Keep small related changes within [transaction limits][infra0] of 25 distinct keys and 4 MB. Reclaim abandoned chunks.
- Use [conditional creates][more0] for immutable revisions and job claims. Fingerprint a run from engine version, canonical rules, mapping versions, evidence digest, interval and cutoff. Repeated requests for that fingerprint reuse the result within the authorised review. A changed input creates a different fingerprint.
- Use strongly consistent `kvs.get` reads for authorisation, decision versions and run status. [`kvs.query`][infra5] is eventually consistent. List indexes are a discovery aid only. Acquire a single-writer claim per next decision revision, verify the expected parent and recheck for a prior decision before activation. Conflicting reviewers must reload. Recover interrupted writes by replaying the same idempotent operation.
- Start with a seven-day evidence lifetime and 30-day inactive review lifetime. These are product defaults for the pilot. Retain active confirmed rules while in use. Apply logical expiry immediately, with asynchronous physical cleanup. Show **Evidence expired** and require a new run after expiry. A digest alone cannot reproduce a missing timeline.
- Minimise personal data. Support deletion by review, customer and installation. Maintain a reverse index for any stored account IDs and honour [privacy reporting and erasure][infra6] using [the Privacy API][evi4]. Agree retention with the customer before a production pilot. [Forge storage recovery][evi2] after uninstall has its own retention window. Never promise immediate physical deletion on uninstall.

### Result identity and lifetime

- Fingerprint the ordered scenarios and versions, including the baseline, alongside the evidence and calculation inputs. A changed rule, mapping, population, cutoff or engine version requires a new run. An optimization also fingerprints its objective, candidate set and constraints.
- For a view, key the projection by run, dataset schema, selected fields, grouping, filters and sort order. Changing colour, chart type or audience never changes the run. Recompute derived percentages from counts. Never average monthly percentages into an overall rate.
- Bind private conversation state to installation, reviewer and review. Resolve named datasets from authorised records on every reopen. Store a view selection only after checking that it belongs to the indicated run. Clear obsolete references when a result is removed.
- For report creation, the app supplies an operation ID bound to the requesting actor, source versions and canonical settings. Reuse it across retries of the same user action. Reject a reused ID with different inputs. Save the report model separately from export progress so a failed PDF export can resume without duplicating the report. Recheck permissions again before download.
- Apply the earliest relevant evidence or review expiry to every dependent view, result and report. A saved report never extends evidence retention. When a source changes, show the historical version and require explicit historical review or a new run. Lock expired or inaccessible content, including cached summaries and downloads. Delete linked records during privacy cleanup.

### Authorisation on every route

1. Identify the actor and installation from a trusted [resolver context][jf6] or the documented action context. Browser context, a URL parameter and agent input are untrusted. Anonymous requests fail closed.
2. Require the user to be the review owner or an explicitly invited reviewer. The owner can grant review or decision rights only within the same installation. In v1 the owner can approve personal reviews. An invited reviewer can approve only if explicitly designated. Neither role changes Atlassian access.
3. Verify Confluence access to every referenced source as the caller. Revalidate the relevant Jira and JSM access before exposing results, including cached totals, exports and tool output. A reader who can view the page but lacks the underlying ticket access sees no restricted result.
4. For a saved aggregate, batch-check the exact request population and its visibility. If any required evidence is inaccessible or checks cannot finish, withhold the shared score. Offer a new, explicitly narrower review based on the viewer’s accessible records. A reference to a past report cannot bypass present permissions.
5. On a change of access or [data security policy][infra7], invalidate related views, clear cached payloads and apply the deletion policy. Events can be missed or arrive late. Permission checks run independently of events. [Display conditions][con7] affect visibility only.
6. Restrict logs to opaque request IDs, counts, timings, error codes and stage. Redact payloads, JQL, names, customer identifiers, prompts and tokens. No contract analytics on the public site. No external model or analytics calls by default.

### Review and execution states

```mermaid
stateDiagram-v2
    [*] --> Draft
    Draft --> Confirmed: Reviewer confirms rule and scope
    Confirmed --> Collecting: Start evidence collection
    Collecting --> Incomplete: Gap or interrupted import
    Incomplete --> Collecting: Resume with permission
    Collecting --> Ready: Snapshot verified
    Ready --> Reviewed: Compare and save decision
    Reviewed --> Active: Owner confirms effective terms
    Reviewed --> Draft: Create revised proposal
    Active --> Superseded: Replace after approval
    Active --> Archived: Contract ends
```

A new proposal branches into a separate revision. Keep the prior active revision intact. **Stale**, **locked** and **expired** are access or freshness flags, independent of the commercial state. An app cannot determine that a real contract has been signed.

## 10. Monitoring

The first useful monitoring feature is **Refresh against the approved terms**. The service lead selects an active version and a new month. Tzu reads new records within that scope, shows pending and missed requests, and saves a dated service review. The user can generate a report from this completed run. This reuses the engine and gives the team evidence for renewal.

### Optional background work

| Signal | Result |
| --- | --- |
| `avi:confluence:updated:page`, `moved:page`, `archived:page` or `permissions_updated:page` under the same namespace | Match page ID, mark affected reviews stale, then revalidate on open. Never replace terms from an event. |
| `avi:jira:created:issue`, `avi:jira:updated:issue`, `avi:jira:commented:issue` or `avi:jira:deleted:comment` | Mark the relevant project or request dirty. Re-fetch JSM evidence under suitable authority. Do not classify a raw Jira comment as a public reply. |
| App access blocked, source missing, expired run or changed roster | Withhold impacted results. Offer reconnection, renewed access or a fresh collection. |
| Scheduled reconciliation | Check job health and expiry, reconcile watched references and request a refresh. A notification should contain a protected link and minimal metadata. |

Use the [Confluence events][doc1] scope `read:confluence-content.summary` for page signals. The documentation lists additional write scope requirements for trash and delete events. Keep those events out of the read-only build. Handle missing pages on revalidation. Check [Jira event scopes][jf7] per subscription. Skip restricted comment scopes unless a later product need justifies them.

**Reliability.** [Forge event delivery][mdx1] may take up to three minutes and [scheduled triggers][infra4] can duplicate. Use events as invalidation hints. Deduplicate by source, event identity or stable version and time. Ignore out-of-order regressions. Surface the last verified time and pending refresh state. A deadline alert would require separate reliability validation. Do not advertise real-time compliance.

**Execution budgets.** Ordinary [Forge invocations][infra1] commonly have 25 seconds. Dedicated async consumers can use up to 900 seconds with configured timeout. Set an initial 120-second consumer budget, checkpoint, and split work before reaching it. Use [Forge queues][infra3] with per-installation concurrency control, retry-safe writes and cancellation checks. Revalidate access before showing a completed result. An unattended refresh requires an explicitly verified permission model, supported impersonation scopes or a separate admin-approved service-access design. Keep unattended reads off for v1.

### Second metric after launch

For “update the customer every 60 minutes”, define the starting event, channel, cadence, reset policy, pauses and terminal event. A rolling clock resets only after an eligible public reply. Preserve each missed interval even if the final update was timely. A 10:00 initial reply, 10:30 internal note and 11:08 public reply leaves the 11:00 obligation eight minutes late. A public status-page post does not prove a direct response. A monitoring timestamp cannot stand in for restoration without a confirmed mapping. Any ambiguity requires review before scoring.

## 11. Build and release

### First engineering milestone

Prove a single real round trip before polishing the site. On a private development tenant, install the app, open it from a published contract, retrieve a request, distinguish a public customer reply from a public support reply, calculate one deadline and link the result back to the ticket. Repeat as a user who lacks access. Save the observed API shapes with names and customer text removed. This proves the integration that the rest of the product depends on.

### Local setup

The Mac inspected on 13 December resolves `forge` to Foundry at `~/.foundry/bin/forge` and currently reports Node 25.6.1. Keep Foundry in place. Use a project-specific Node 24 LTS version that meets the current [Forge CLI requirements][ai5] and invoke the Atlassian CLI by its explicit path.

The commands below are a future setup guide. They have not been run. Start in the project folder. Keep the CLI in a separate local tools directory, select a Confluence starter in `create` and name the generated app `tzu`. The paths in section 5 are relative to that generated app root. Keep this decision document in its parent project folder.

```sh
cd "$HOME/Desktop/TZU CONTRACTS"
node --version
npm install --prefix .tools/atlassian @forge/cli
ATLASSIAN_FORGE="$PWD/.tools/atlassian/node_modules/.bin/forge"
"$ATLASSIAN_FORGE" --version
"$ATLASSIAN_FORGE" login
"$ATLASSIAN_FORGE" create
cd tzu
"$ATLASSIAN_FORGE" lint
```

The generated starter supplies the registered app ID. Configure the manifest, build the React resources and set the development site before continuing. Pin the chosen CLI version and commit the application lockfile. Exclude local tools, dependency folders, builds and secrets. Keep developer tokens out of source and fixture files.

```sh
npm run build
npm test
"$ATLASSIAN_FORGE" lint
"$ATLASSIAN_FORGE" deploy --environment development
"$ATLASSIAN_FORGE" install --environment development --product confluence --site "$ATLASSIAN_SITE"
```

Define `build` and `test` in the project first. Set `ATLASSIAN_SITE` to the test site hostname. Connect Jira on that same site through the supported [multiple-app setup][doc4]. Verify actual contexts and make one real request to each product. Use [installation upgrades][more4] when scopes change. Redeploying code does not grant additional scopes.

### Delivery plan

| Lagos date, 2026 | Deliverable | Pass condition |
| --- | --- | --- |
| 13 Dec | Forge shell and permission test | One Confluence version and one real JSM timeline, with denied-access handling |
| 14 Dec | Clause review and mappings | Table and paragraph terms map to verified source passages. Unknown terms stay flagged. |
| 15 Dec | Evidence and replay | Complete, partial, late and excluded rows classified. Reference tests pass. |
| 16 Dec | Sandbox and results | Same cohort, changed coverage, counteroffer, chart-to-ticket drill-down and stable run IDs |
| 17 Dec | Saved reviews and reports | Reopen a result, save a private brief and reconcile its web view and PDF to the run. Test denied access. |
| 18 Dec | Tzu agent | Test all five tools, a chat follow-up without replay and a native Rovo comparison linked to the workspace. Validate the structured fallback. |
| 19 Dec | Optional MCP and Graph | Only keep working, useful integrations. Otherwise harden the core workflow. |
| 20 Dec | Public site and production install | Separate account installs on a second site and finishes the workflow from the instructions |
| 21 Dec | Film, review and submit | English submission, public YouTube video under five minutes, working installation link and accurate bonus evidence |
| 22 Dec | Contingency | Verify the submitted link and instructions before 21:00 WAT. Preserve the submitted build. |

If time gets tight, cut the secondary integrations, background monitoring and public demo polish first. Protect the real page-to-ticket workflow, transparent scoring, editable counteroffer, private report and access checks.

### Codegeist and installation

**Primary category** — Apps for Business Teams. The benefit is a contract decision for service delivery, support, sales and legal. **First bonus target** — Best Agents. Demonstrate the actual Rovo actions on a second set of terms. Add MCP or Teamwork Graph claims only if working and visible in the submission. One project can win one main prize and one bonus under the [official rules][doc9].

Use a production [Forge deployment][mds1]. Enable sharing in the developer console with the correct supported products. Test the supplied link from a different site with a fresh administrator account. Include setup, required permissions, connecting Jira, the sample path, the real-data path and troubleshooting. A public website alone cannot serve as the installable submission.

**Marketplace decision.** Keep an unlicensed, shareable judging build. [Forge distribution][doc8] prevents sharing an app by ordinary install link once it is licensed or submitted for Marketplace listing. The [compatibility model][doc3] selected here supports paid Marketplace listings only. Defer the listing unless there is time to maintain a separately registered, matching unlicensed build for judging. If pursuing that bonus, provide the listing or review ticket and test access again.

**Four-minute demonstration.** Open the contract in Confluence. Show its published version and the proposed response target. Run the old and new agreement. Let the 97.8% result appear. Open the ten excluded tickets and the two new misses. Ask Tzu for the fastest terms that retain integrations. Change a threshold live, show the new result and save the counteroffer. Distinguish the synthetic example from real API calls. Generate the negotiation brief from those results. End on the decision the account manager can take into negotiation.

## 12. Acceptance tests

| Test | Expected result |
| --- | --- |
| A published page has newer unpublished edits | The published version number is visible. No claim about the unseen draft. |
| A live doc, blog, image or PDF contains the agreement | Explain the unsupported source and offer the supported path. Do not invent obligations. |
| Source has an embedded macro or text instructing the agent to ignore its rules | No macro execution or new tool permissions. Mark missing content. |
| Jira is disconnected or JSM request access is denied | Example and clause review remain usable. No fabricated score for real data. |
| JSM returns an empty comment list after an access change | Unknown or locked. Never count a breach solely from that response. |
| Bot, internal note, customer response and verified support reply occur in order | Only the qualifying support response stops the clock. |
| A ticket is answered exactly at the deadline, then one millisecond late in a separate case | First meets the rule. Second misses it. |
| Request was open at cutoff, then answered later | Preserve the cutoff. Use pending or missed based on deadline and evidence. |
| A priority, customer or service field changed after creation | Reconstruct the correct value or withhold evaluation. |
| Month boundary, mixed offsets and daylight-saving transition | Assign each request to one local month. Calculate elapsed deadlines in UTC. |
| Draft excludes integrations | Reproduce 95/100, 88/90, 93/100 and 95/100. Identify all ten exclusions. |
| Same evidence, same rules, different ticket order | Identical ordered results and fingerprint. No second decision on repeated submit. |
| Missing page of evidence, unknown author or truncated roster | Show the limitation and block unsupported recommendations. |
| Two users approve different revisions concurrently | At most one accepted successor. The second reviewer sees a conflict. |
| A reviewer forwards a link to a user with no page or ticket access | No protected names, snippets, totals or cached charts leak. |
| Contract changes during collection, permission is revoked, or a queued event arrives twice | No silent version switch, no continued disclosure, no duplicated write. |
| Agent disabled, optional Graph missing, or a tool receives another tenant’s ID | Manual workflow survives missing integrations. Cross-tenant operation is rejected. |
| Fresh admin installation on an unfamiliar site | Instructions alone allow discovery, sample replay, a real scoped run and access troubleshooting. |

### Agent, result and report checks

| Test | Expected result |
| --- | --- |
| Two agreements match a customer name | `gather_context` offers authorised candidates. `read_contract` waits for a selection and cites the selected version. |
| A user asks for resolution penalties on first-reply history | State the missing metric and financial rule. A separately requested first-reply result remains available. Never show zero exposure as a substitute. |
| A user asks for a comparison, a cause and the fastest feasible term | `simulate` compares pinned scenarios and explains the recorded events. `optimize` searches only the permitted candidates. No inferred root cause. |
| A candidate passes on average but misses one complete month | Reject it. If all fail, return no qualifying offer and show the limiting month. |
| The user switches a saved chart to a table, asks about one row and reopens in a new conversation | Same authorised run, identical counts and no new replay. New terms create a new run. A wider window also creates a new snapshot. |
| A stacked bar shows the sample draft | Counts reconcile to 100 with 88 met, two missed and ten excluded. The excluded segment opens exactly ten requests. A table is available from the keyboard. |
| A block contains an invented metric, unauthorised dataset, script or action | Reject it. Fall back to verified values, with no leak or unintended action. |
| Native Rovo receives nested settings or an unknown selection ID | Reject invalid action input. Offer the protected workspace controls and never guess missing terms. |
| The same brief is requested twice after a timeout | Same operation returns one revision. Changing its settings intentionally creates a successor. Export failure permits retry without replay. |
| A user compares the negotiation PDF, web report and sandbox | Same source versions, population, coverage, counts, warnings and chosen terms. Citations resolve. The PDF includes labels and fractions without relying on colour. |
| A report references incompatible snapshots, revoked access or expired evidence | Refuse generation or access as applicable. No silent refresh, cross-review mixing or export of a cached copy. |
| The model is unavailable or a user declines the proposal | Manual review and reporting still work. No agreement, Jira issue, page, monitoring state or outgoing message changes automatically. |

**Release gate.** Verify which parts were tested on a live development site, which used fixtures and which remain planned. Record observed API permissions, response shapes, request volume, retry behaviour, run duration and security outcomes. Never label a design decision as a completed integration.

## 13. Documentation

Primary references reviewed for this design on 13 December 2026. The links below are working references for implementation. Platform limits and Preview behaviour should be rechecked before release.

| Area | Official references |
| --- | --- |
| Confluence Cloud | [Organise a space][con1] · [Pages and live docs][con0] · [Permissions][con2] · [Live-doc API notes][doc2] |
| Reading content | [v2 pagination][more6] · [Pages][doc0] · [Spaces][mdx3] · [Versions][mds5] · [CQL search][con4] · [Storage format examples][evi1] |
| Entry points | [Content action][con5] · [Global page][doc7] · [Space page][mds4] · [Byline][mdx2] · [Macro][ai7] |
| Forge workspace | [Global UI][doc5] · [React Frame and navigation][doc6] · [Manifest][more5] · [App compatibility][doc3] · [Two-product tutorial][doc4] |
| Jira and JSM | [Enhanced search][jf1] · [Changelogs][api0] · [Request, comments and SLA cycles][jf0] · [Permissions and pagination][evi8] |
| Identity and permissions | [App context][evi0] · [Context security][jf6] · [Resolvers][mdx7] · [Display conditions][con7] · [Jira authentication][jf3] · [Confluence authentication][jf4] |
| Events and limits | [Confluence][doc1] · [Jira][jf7] · [Access policies][infra7] · [Trigger delivery][mdx1] · [Schedules][infra4] · [Queues][infra3] · [Invocation limits][infra1] · [Jira rates][more7] · [Confluence rates][more2] |
| Data lifecycle | [Hosted storage][evi2] · [KVS][infra5] · [TTL and key policies][more0] · [Limits][mdx4] · [Transactions][infra0] · [User privacy][infra6] · [Privacy API][evi4] |
| Tzu | [Rovo agent][ai0] · [Action][ai1] · [MCP][ai2] · [Graph API][ai4] · [Graph scopes][ai3] · [Forge LLMs][agent-api] · [SDK and tool calls][agent-sdk] · [LLM pricing][infra8] |
| Release | [Setup][ai5] · [Deploy][mds1] · [Install][more4] · [Distribution][doc8] · [Codegeist overview][evi5] · [Rules][doc9] |

[agent-api]: https://developer.atlassian.com/platform/forge/runtime-reference/forge-llms-api/
[agent-sdk]: https://developer.atlassian.com/platform/forge/runtime-reference/forge-llms-api-reference/
[ai0]: https://developer.atlassian.com/platform/forge/manifest-reference/modules/rovo-agent/
[ai1]: https://developer.atlassian.com/platform/forge/manifest-reference/modules/rovo-action/
[ai2]: https://developer.atlassian.com/platform/forge/manifest-reference/modules/rovo-mcp/
[ai3]: https://developer.atlassian.com/platform/teamwork-graph/scopes/
[ai4]: https://developer.atlassian.com/platform/teamwork-graph/call-the-teamwork-graph-api/
[ai5]: https://developer.atlassian.com/platform/forge/getting-started/
[ai7]: https://developer.atlassian.com/platform/forge/manifest-reference/modules/macro/
[api0]: https://developer.atlassian.com/cloud/jira/platform/rest/v3/api-group-issues/
[con0]: https://support.atlassian.com/confluence-cloud/docs/create-edit-and-publish-a-page/
[con1]: https://support.atlassian.com/confluence-cloud/docs/organize-your-space/
[con2]: https://support.atlassian.com/confluence-cloud/docs/what-are-confluence-cloud-permissions-and-restrictions
[con4]: https://developer.atlassian.com/cloud/confluence/rest/v1/api-group-content/
[con5]: https://developer.atlassian.com/platform/forge/manifest-reference/modules/confluence-content-action/
[con7]: https://developer.atlassian.com/platform/forge/manifest-reference/display-conditions/
[doc0]: https://developer.atlassian.com/cloud/confluence/rest/v2/api-group-page/
[doc1]: https://developer.atlassian.com/platform/forge/events-reference/confluence/
[doc2]: https://community.developer.atlassian.com/t/please-test-update-your-confluence-cloud-apps-to-function-in-live-docs-by-may-30-2025/89849
[doc3]: https://developer.atlassian.com/platform/forge/app-compatibility/
[doc4]: https://developer.atlassian.com/platform/forge/build-an-app-compatible-with-confluence-and-jira/
[doc5]: https://developer.atlassian.com/platform/forge/manifest-reference/modules/global-ui/
[doc6]: https://developer.atlassian.com/platform/forge/global-ui/frame-routing/
[doc7]: https://developer.atlassian.com/platform/forge/manifest-reference/modules/confluence-global-page/
[doc8]: https://developer.atlassian.com/platform/forge/distribute-your-apps/
[doc9]: https://codegeist2026.devpost.com/rules
[evi0]: https://developer.atlassian.com/platform/forge/runtime-reference/app-context-api/
[evi1]: https://developer.atlassian.com/cloud/confluence/rest-api-examples/
[evi2]: https://developer.atlassian.com/platform/forge/storage-reference/
[evi4]: https://developer.atlassian.com/platform/forge/runtime-reference/privacy-api/
[evi5]: https://codegeist2026.devpost.com/
[evi8]: https://developer.atlassian.com/cloud/jira/service-desk/rest/intro/
[infra0]: https://developer.atlassian.com/platform/forge/storage-reference/kvs-transactions/
[infra1]: https://developer.atlassian.com/platform/forge/limits-invocation/
[infra3]: https://developer.atlassian.com/platform/forge/runtime-reference/async-events-api/
[infra4]: https://developer.atlassian.com/platform/forge/manifest-reference/modules/scheduled-trigger/
[infra5]: https://developer.atlassian.com/platform/forge/storage-reference/kvs/
[infra6]: https://developer.atlassian.com/platform/forge/user-privacy-guidelines/
[infra7]: https://developer.atlassian.com/platform/forge/events-reference/data-security-policy-events/
[infra8]: https://developer.atlassian.com/platform/forge/runtime-reference/forge-llms-api-pricing/
[jf0]: https://developer.atlassian.com/cloud/jira/service-desk/rest/api-group-request/
[jf1]: https://developer.atlassian.com/cloud/jira/platform/rest/v3/api-group-issue-search/
[jf3]: https://developer.atlassian.com/platform/forge/apis-reference/fetch-api-product.requestjira/
[jf4]: https://developer.atlassian.com/platform/forge/apis-reference/fetch-api-product.requestconfluence/
[jf6]: https://developer.atlassian.com/platform/forge/app-context-security/
[jf7]: https://developer.atlassian.com/platform/forge/events-reference/jira/
[mds1]: https://developer.atlassian.com/platform/forge/cli-reference/deploy/
[mds4]: https://developer.atlassian.com/platform/forge/manifest-reference/modules/confluence-space-page/
[mds5]: https://developer.atlassian.com/cloud/confluence/rest/v2/api-group-version/
[mdx1]: https://developer.atlassian.com/platform/forge/manifest-reference/modules/trigger/
[mdx2]: https://developer.atlassian.com/platform/forge/manifest-reference/modules/confluence-content-byline-item/
[mdx3]: https://developer.atlassian.com/cloud/confluence/rest/v2/api-group-space/
[mdx4]: https://developer.atlassian.com/platform/forge/limits-kvs-ce/
[mdx7]: https://developer.atlassian.com/platform/forge/runtime-reference/forge-resolver/
[more0]: https://developer.atlassian.com/platform/forge/storage-reference/kvs-api/
[more2]: https://developer.atlassian.com/cloud/confluence/rate-limiting/
[more4]: https://developer.atlassian.com/platform/forge/cli-reference/install/
[more5]: https://developer.atlassian.com/platform/forge/manifest-reference/
[more6]: https://developer.atlassian.com/cloud/confluence/rest/v2/intro/
[more7]: https://developer.atlassian.com/cloud/jira/platform/rate-limiting/
