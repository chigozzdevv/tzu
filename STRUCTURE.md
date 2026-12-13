# Tzu Contracts | Project structure

**Original layout proposal · 13 December 2026**

For the implemented layout, build commands and pending live checks, see the [README](README.md) and [installation instructions](tzu/docs/install.md). The tree below is the original plan.

Start with a published Confluence page and one Jira Service Management (JSM) request. Verify the first public human support reply, change the deadline and explain both results from the same timeline.

The existing [product specification](./tzu.md) stays in `Tzu/`. Forge creates the child directory `tzu/`. Run application commands there, beside `manifest.yml`. The implementation uses a generated backend bundle for alias resolution.

## 1. First working version

```text
Tzu/
├── tzu.md                              # Product specification
├── STRUCTURE.md                        # This guide
├── .nvmrc                              # Supported Node 24 LTS patch
├── .gitignore                          # Tools, secrets and build outputs
├── .tools/atlassian/                   # Local Atlassian CLI, ignored
└── tzu/                                # Forge project root
    ├── manifest.yml                    # Generated ID, modules and scopes
    ├── package.json                    # App scripts and npm workspaces
    ├── package-lock.json               # One application lockfile
    ├── tsconfig.json                   # Backend and UI Kit types
    ├── src/
    │   ├── index.ts                    # Export the Forge resolver handler
    │   ├── app/
    │   │   ├── shell.tsx               # UI Kit navigation and Frame
    │   │   └── page-action.tsx         # Simulate with Tzu dialog
    │   ├── web/
    │   │   ├── package.json            # React and Vite workspace
    │   │   ├── vite.config.ts          # Relative URLs and build path
    │   │   ├── index.html              # Browser entry
    │   │   ├── main.tsx                # Mount React and sync Forge routes
    │   │   ├── bridge.ts               # Typed calls to the resolver
    │   │   └── Replay.tsx              # Ticket timeline and two deadlines
    │   ├── shared/invoke.ts            # Request and response types only
    │   ├── server/
    │   │   ├── resolvers.ts            # Validate inputs and dispatch
    │   │   ├── access.ts               # Caller, installation and review rights
    │   │   └── replay-one.ts           # Coordinate one authorised replay
    │   ├── integrations/
    │   │   ├── confluence/page.ts      # Published page body and version
    │   │   └── jsm/
    │   │       ├── request.ts          # Verify request access and creation
    │   │       └── comments.ts         # Read every visible comment page
    │   ├── evidence/timeline.ts        # Order events and classify authors
    │   ├── engine/first-reply.ts       # Apply the clock and explain the result
    │   └── storage/reviews.ts          # Expiring private review references
    ├── static/workspace/               # Generated React build, ignored
    └── tests/
        ├── engine/first-reply.test.ts  # Deadlines and missing evidence
        ├── access/replay-one.test.ts   # Unauthorised and revoked access
        ├── fixtures/                   # Synthetic or redacted API responses
        └── live/roundtrip.md           # Two-user development site checklist
```

### How Forge finds the code

| Forge configuration | Path relative to `tzu/` | Responsibility |
| --- | --- | --- |
| `global:ui` with resource `shell` | `src/app/shell.tsx` | Render the native UI Kit sidebar and place `Frame` inside `Main`. |
| `confluence:contentAction` with resource `page-action` | `src/app/page-action.tsx` | Open the dialog on a page. Confirm the selected published version before starting the private review. |
| `<Frame resource="workspace" />` | `static/workspace/` | Load the generated `index.html` and assets. Map both `/` and `/for-you` to the home view. |
| `function` with key `resolver` and handler `index.handler` | `src/index.ts` | Export the handler defined in `src/server/resolvers.ts`. Both UI modules reference this resolver. |

Forge bundles the native shell. Vite builds the React workspace separately. With `src/web/` as the Vite root, use `base: "./"` and `build.outDir: "../../static/workspace"`. Rebuild before deployment. If the Preview shell fails on a clean site, a [Confluence global page](https://developer.atlassian.com/platform/forge/manifest-reference/modules/confluence-global-page/) can reuse the built workspace with its own route.

The names above are Tzu conventions. Atlassian documents the [native shell](https://developer.atlassian.com/platform/forge/manifest-reference/modules/global-ui/), [Frame routing](https://developer.atlassian.com/platform/forge/global-ui/frame-routing/), [resource paths](https://developer.atlassian.com/platform/forge/manifest-reference/resources/), [page action](https://developer.atlassian.com/platform/forge/manifest-reference/modules/confluence-content-action/) and [typed resolver](https://developer.atlassian.com/platform/forge/runtime-reference/forge-resolver/). Vite documents [relative asset URLs](https://vite.dev/config/shared-options.html#base) and [build output](https://vite.dev/config/build-options#build-outdir).

### The first live test

1. **Open the source.** Treat the page ID from the dialog as a hint. Read the [page as the caller](https://developer.atlassian.com/cloud/confluence/rest/v2/api-group-page/) and show its published version. Reject live docs and unpublished drafts. The reviewer confirms the clause, clock and support roster manually for this test.
2. **Hand off the review.** Store an expiring reference to the owner and pinned page version. Pass only an opaque review ID in the link. Verify the [resolver context](https://developer.atlassian.com/platform/forge/app-context-security/), owner and source access again on open. If routing fails, surface the review under **For you**.
3. **Verify the request.** Read the [JSM request and comments](https://developer.atlassian.com/cloud/jira/service-desk/rest/api-group-request/) separately. Collect all pages through one cutoff. Preserve event IDs, times, visibility, actor classifications and exclusion reasons. Omit comment bodies from storage and logs. A missing page or uncertain visibility makes the affected result unknown. Denied access locks it. Use [Jira](https://developer.atlassian.com/platform/forge/apis-reference/fetch-api-product.requestjira/) and [Confluence](https://developer.atlassian.com/platform/forge/apis-reference/fetch-api-product.requestconfluence/) calls through `api.asUser()` and `route`. Never retry a denial as the app.
4. **Compare two deadlines.** Send the two proposed times to the same resolver. Fetch and normalise the timeline once. Evaluate it twice in pure TypeScript. Show the eligible reply, ignored events, deadline, delay and link back to the request.
5. **Repeat with restricted access.** Open the review as a second user without access. Revoke a previously permitted user's ticket access and reopen. Both checks must withhold protected names, evidence and scores.

**Acceptance example.** A request arrives at 10:00. A bot replies at 10:01, the customer adds a comment at 10:02 and an agent writes an internal note at 10:04. The first public human support reply arrives at 10:19. A 15-minute promise misses by four minutes. A 20-minute promise passes. Both views must point to the same event. This is a synthetic test case.

## 2. Additions for the first release

Keep the first files. Add these paths under the same `tzu/` project as their features become usable. Move `src/web/Replay.tsx` into `src/web/screens/sandbox/` once the comparison screen grows.

```text
tzu/
├── src/
│   ├── worker.ts                       # Export the queue consumer
│   ├── rovo.ts                         # Export the five native actions
│   ├── web/
│   │   ├── screens/                    # Home, contracts, sandbox, settings
│   │   ├── review/                     # Evidence, chat, reports and refresh
│   │   └── routes.tsx                  # Navigation and protected review links
│   ├── ui/                             # Reusable charts, tables and timelines
│   ├── samples/renewal.ts              # Fictional 100-request example
│   ├── clauses/                        # Parse storage XML and cite passages
│   ├── integrations/
│   │   ├── confluence/search.ts        # Permitted CQL discovery
│   │   └── jira/                       # Enhanced search and field changelogs
│   ├── evidence/                       # Scope, history, roster and snapshots
│   ├── engine/                         # Monthly scoring, comparison, optimizer
│   ├── server/                         # Reviews, scenarios and decisions
│   ├── results/                        # Authorised datasets and drill-downs
│   ├── storage/                        # KVS records, chunks, indexes and expiry
│   ├── jobs/                           # Replay, cleanup and invalidation
│   ├── privacy/                        # Account reporting and erasure
│   ├── agent/
│   │   ├── tools/                      # Five validated tool definitions
│   │   ├── chat.ts                     # Workspace model orchestration
│   │   ├── rovo-adapter.ts             # Convert scalar inputs to tool calls
│   │   └── blocks.ts                   # Validate chart and evidence references
│   └── reports/                        # Revisions, web model and PDF export
├── resources/rovo/prompt.txt           # Native agent prompt resource
├── site/                               # Separate public Vite workspace
│   ├── package.json
│   ├── index.html
│   ├── src/                            # Landing page and fictional demo only
│   └── dist/                           # Generated site output, ignored
├── tests/
│   ├── integrations/                   # Pagination, rate limits and data gaps
│   ├── reviews/                        # Revisions, expiry and conflicting edits
│   ├── agent/                          # Tool validation and manual fallback
│   ├── reports/                        # PDF, web and sandbox agreement
│   └── e2e/                            # Browser flows and fresh installation
└── docs/install.md                     # Admin and judging instructions
```

### Build order after the first live test

| Step | Build | Pass condition |
| --- | --- | --- |
| 1 | Clause review, mappings and evidence | A reviewer can trace every rule to a passage or assumption. Partial history stays visible. |
| 2 | Monthly replay, comparisons and optimization | The same 100 requests reproduce all four sample results. A candidate must pass each complete month. |
| 3 | Sandbox, saved reviews and reports | Each chart opens the correct tickets. The private web report and PDF agree with the saved run. |
| 4 | Chat and [native Rovo](https://developer.atlassian.com/platform/forge/manifest-reference/modules/rovo-agent/) | All five tools use the same services. Manual review works with the model disabled. |
| 5 | Public demo and distribution | A fresh admin can install the app, try the fictional account and replay a real request. |

### What each part may depend on

- **User interfaces.** `src/app/` and `src/web/` call the backend through [Forge Bridge](https://developer.atlassian.com/platform/forge/apis-reference/ui-api-bridge/invoke/). `src/shared/invoke.ts` holds portable types. Server-side validation remains mandatory. Keep `@forge/api`, `@forge/kvs` and `@forge/llm` out of browser code.
- **Evidence.** `integrations/` owns transport, pagination and backoff. `evidence/` reconstructs historical scope and the support roster. `clauses/` proposes cited rules for human confirmation. The [Jira search](https://developer.atlassian.com/cloud/jira/platform/rest/v3/api-group-issue-search/), [changelog](https://developer.atlassian.com/cloud/jira/platform/rest/v3/api-group-issues/) and [JSM](https://developer.atlassian.com/cloud/jira/service-desk/rest/intro/) adapters use different pagination formats.
- **Calculations.** `engine/` consumes confirmed rules and normalised evidence. It has no Forge, network, model, UI or storage dependencies. Editing a term creates a new run on the same snapshot. Changing the evidence window creates a new snapshot. Switching charts reuses the saved run.
- **Persistence.** Keep [KVS records](https://developer.atlassian.com/platform/forge/storage-reference/kvs/) scoped to one installation. Use direct reads for access decisions, check [logical expiry](https://developer.atlassian.com/platform/forge/storage-reference/kvs-api/) on every sensitive route and split large snapshots into verified parts. Keep account reporting and erasure alongside the first retained personal data. See [Forge privacy](https://developer.atlassian.com/platform/forge/user-privacy-guidelines/).
- **Jobs.** Collect evidence in short interactive batches as the caller. Queue a reference to a verified snapshot for `worker.handler`. Make [queue retries](https://developer.atlassian.com/platform/forge/runtime-reference/async-events-api/) safe and recheck access on result retrieval. Start monitoring with a manual refresh.
- **Agent and reports.** `read_contract`, `gather_context`, `simulate`, `optimize` and `generate_report` call the same services as the manual workflow. [Rovo actions](https://developer.atlassian.com/platform/forge/manifest-reference/modules/rovo-action/) use scalar inputs. Pass a validated selection ID for complex settings. Report creation uses `CREATE`. Workspace chat separately requires the [LLM module](https://developer.atlassian.com/platform/forge/runtime-reference/forge-llms-api-reference/). The report and PDF read the same authorised results.
- **Public site.** Add `site` beside `src/web` in [npm workspaces](https://docs.npmjs.com/cli/v11/using-npm/workspaces/). Share only the pure engine, presentation components, portable types and fictional fixtures. Keep `site/dist/` outside Forge resources. No customer data or live Atlassian calls enter the public build.

## 3. Setup and release checks

- **Local tools.** This Mac resolves `forge` to Foundry and `node` to 25.6.1. Use a project-local `.tools/atlassian/node_modules/.bin/forge` and pin a [supported Node 24 LTS patch](https://developer.atlassian.com/platform/forge/getting-started/). Keep the CLI version recorded in setup instructions. The deployed runtime is `nodejs24.x`.
- **Creation.** Use the [Forge create command](https://developer.atlassian.com/platform/forge/cli-reference/create/) from `Tzu/` to generate `tzu/` and keep the registered app ID. The [Confluence starter](https://developer.atlassian.com/platform/forge/build-an-app-compatible-with-confluence-and-jira/) is a starting point. Replace its sample module with the page action and shell. Set [compatibility](https://developer.atlassian.com/platform/forge/app-compatibility/) before the first deployment. Confluence is required. Jira is optional for installation and necessary for real JSM replay on the same site.
- **Initial permissions.** For the routes above, start with `read:page:confluence`, `read:servicedesk-request` and `storage:app`. Add `read:jira-work` for Jira search and changelogs, and `search:confluence` for CQL discovery. Verify the exact [permissions](https://developer.atlassian.com/platform/forge/manifest-reference/permissions/) with the CLI and the development site.
- **One correction to the spec.** The optional [JSM SLA list endpoint](https://developer.atlassian.com/cloud/jira/service-desk/rest/api-group-request/#api-rest-servicedeskapi-request-issueidorkey-sla-get) lists classic `read:jira-work` or granular `read:request.sla:jira-service-management`, plus agent and project access. The `read:servicedesk-request` scope shown for that row in `tzu.md` applies to request and comment reads. Skip native SLA cycles for the first replay.
- **Development.** Install dependencies at the Forge root, build the embedded workspace, test, lint, [deploy](https://developer.atlassian.com/platform/forge/cli-reference/deploy/), then [install Confluence and connect Jira](https://developer.atlassian.com/platform/forge/add-support-for-jira-as-an-optional-atlassian-app/). Upgrade the installation after permission changes. Record the observed API shapes with customer data removed.
- **Release.** Verify the renewal fixture gives `95/100`, `88/90`, `93/100` and `95/100`. Check the ten exclusions, two new misses and zero margin on the counteroffer. Test the [production installation link](https://developer.atlassian.com/platform/forge/distribute-your-apps/) from a second site using only `docs/install.md`. Follow the [Codegeist rules](https://codegeist2026.devpost.com/rules) for submission.

The [60 original references](./tzu.md#13-documentation) cover the project scope. MCP, Teamwork Graph, event-driven monitoring, macros, space pages and byline entries can wait until the core workflow passes. No app, registration, installation or deployment is included in this layout proposal.
