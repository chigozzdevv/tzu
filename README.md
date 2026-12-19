# Tzu

**Know what your team can deliver before you sign.**

Tzu is a contract sandbox and monitoring app for Jira and Confluence. Compare proposed terms with past work, test a counteroffer and track the commitments you accept.

[Try the sandbox](https://tzu.web.app/demo.html?scenario=service&view=Trial) · [Watch the demo](https://youtu.be/iBGGxGgiukI) · [Install Tzu](https://tzu.web.app/install) · [Setup guide](https://tzu.web.app/setup/)

## Try an example

| Agreement | What you can test in the sandbox |
| --- | --- |
| [Service agreement](https://tzu.web.app/demo.html?scenario=service&view=Trial) | Would we have met our 90% target with 24 hours to resolve each request instead of 72? |
| [Project delivery](https://tzu.web.app/demo.html?scenario=delivery&view=Trial) | We’ve promised 36 bug fixes. Can we take on 15 more and finish in six weeks? |
| [Lease renewal](https://tzu.web.app/demo.html?scenario=lease) | If the landlord accepts $21,000 a month, will we still need a bigger budget? |

Try the sandbox without an account. It uses [public records and example terms](https://tzu.web.app/setup/#sources) in your browser.

## Review a contract in Atlassian

Install Tzu in Confluence. Connect Jira on the same site for service and delivery reviews. You can compare payment terms with Confluence alone.

Select **Simulate with Tzu** on a published page or open **New review** to paste a clause or upload a searchable PDF, DOCX or TXT file.

1. Check **Impact** for the result and **Evidence** for the records behind it.
2. Try a different deadline, quantity or price in **Counteroffer**.
3. Record your choice in **Decision** and export a PDF from **Report**.

The owner can [activate agreed terms](https://tzu.web.app/setup/#monitor) for hourly checks and private inbox alerts.

## How it works

Tzu runs on Atlassian Forge. [Forge AI](src/agent) identifies commitments and cites the relevant clauses. The [calculation engine](src/engine) compares terms against the same evidence and flags gaps. Tzu can [forecast staffing needs](src/forecast) from service history and shifts, then estimate costs when rates are available.

[Rovo Chat](https://tzu.web.app/setup/#rovo) and [Atlassian MCP](https://tzu.web.app/setup/#mcp) share [five tools](manifest.yml) to read contracts, check evidence, test terms, compare alternatives and prepare reports. Saving a new review or generating a report [requires confirmation](resources/rovo/prompt.txt).

Reviews start private. Tzu checks source permissions and [masks personal details it detects](https://tzu.web.app/privacy/#processing). Check exports before sharing them.

## Run locally

Use the Node.js version in [`.nvmrc`](.nvmrc). Run both commands from the repository root.

```sh
npm ci
npm run dev
```

Open the [workspace](http://localhost:3001/) or [sample reviews](http://localhost:3001/sample). Reloading clears local edits. Live Jira and Confluence access requires Forge.

| Command | Purpose |
| --- | --- |
| `npm run dev:site` | Start the [website and sandbox](http://localhost:5173/). |
| `npm run lint` and `npm test` | Check the code and run the unit tests. |
| `npm run build` and `npm run check:manifest` | Build the app and website, then validate the Forge manifest. |
| `npm run test:e2e` | Run browser tests in Chrome. [CI](.github/workflows/checks.yml) uses Playwright Chromium with `TZU_CHROMIUM=bundled`. |

<details>
<summary>Deploy on Forge</summary>

The root [manifest](manifest.yml) points to the shared app. For an independent copy, [register a separate checkout](https://developer.atlassian.com/platform/forge/cli-reference/register/) and keep its app ID local.

After `npm run build`, check that `forge` points to the Atlassian CLI. These commands enable AI and deploy to development.

```sh
forge variables set --environment development TZU_AI development
forge lint
forge deploy --environment development
```

In production, set `TZU_AI` to `production` for the shared app or `marketplace` for the licensed app. [Redeploy after changes](https://developer.atlassian.com/platform/forge/cli-reference/variables-set/). Each installation has its own [AI allowance](src/agent/budget.ts). If AI is unavailable, use **Review other terms**.

For a licensed build, set `TZU_MARKETPLACE_ID` to the separate Marketplace app UUID. Run `npm run build:marketplace` and deploy from the directory it prints.

</details>

<details>
<summary>Connect Bitbucket, Gusto or Deputy</summary>

Jira shows linked pull requests directly. For repository, payroll or shift totals, run the [connector](src/cli/operations.ts) on a company machine.

1. Run `npm run operations -- keygen`. Keep the private key and provider tokens on that machine.
2. Enter the team and public key in **Connect evidence sources** or **Payroll and shifts**. Store the review’s pairing code as `TZU_PAIRING` on the machine.
3. Preview totals for your Jira project key or month. Append `--send` to send signed totals to the paired review.

| Preview command | Environment variables |
| --- | --- |
| `npm run operations -- bitbucket PROJECT` | `BITBUCKET_REPOSITORY` (`workspace/repository`), `BITBUCKET_TOKEN` for private repositories |
| `npm run operations -- gusto YYYY-MM` | `GUSTO_COMPANY` (company UUID), `GUSTO_TOKEN` |
| `npm run operations -- roster YYYY-MM` or `npm run operations -- timesheet YYYY-MM` | `DEPUTY_HOST` (hostname), `DEPUTY_UNIT` (work area ID), `DEPUTY_TOKEN` |

For ongoing Bitbucket monitoring, schedule the sync daily after midnight UTC.

</details>

[Website](https://tzu.web.app/) · [Privacy](https://tzu.web.app/privacy/) · [Support](mailto:tzu@muwa.io)
