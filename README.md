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

The sandbox uses [public data](https://tzu.web.app/setup/#sources). You can try it without an account.

## Review a contract in Atlassian

Select **Simulate with Tzu** on a published Confluence page, upload a searchable PDF, DOCX or TXT file, or paste a clause. Connect Jira on the same site for service and delivery reviews.

1. Check **Impact** for the result and **Evidence** for the records behind it.
2. Try a different deadline, quantity or price in **Counteroffer**.
3. Record your choice in **Decision** and export a PDF from **Report**.

Once the agreement takes effect, the owner can activate the terms. Tzu checks them hourly and can flag risks in the owner’s inbox.

## How it works

Tzu runs on Atlassian Forge. [Forge AI](src/agent) identifies commitments and cites the relevant clauses. The [calculation engine](src/engine) tests each set of terms against the same evidence. Tzu flags gaps when records are missing.

[Rovo Chat](https://tzu.web.app/setup/#rovo) and [Atlassian MCP](https://tzu.web.app/setup/#mcp) share [five tools](manifest.yml) for reading contracts, checking evidence, testing terms, comparing alternatives and preparing private reports.

## Run locally

Use the Node.js version in [`.nvmrc`](.nvmrc). Start the app from the repository root.

```sh
npm ci
npm run dev
```

Open the [workspace](http://localhost:3001/) or [start with sample reviews](http://localhost:3001/sample). The local preview keeps data in memory. Live Jira and Confluence access requires a Forge installation.

| Command | Purpose |
| --- | --- |
| `npm run dev:site` | Start the [website and sandbox](http://localhost:5173/). |
| `npm run lint` and `npm test` | Check the code and run the unit tests. |
| `npm run build` and `npm run check:manifest` | Build the app and website, then validate the Forge manifest. |
| `npm run test:e2e` | Run browser tests with Chrome. See [CI](.github/workflows/checks.yml) for bundled Chromium. |

[Website](https://tzu.web.app/) · [Privacy](https://tzu.web.app/privacy/) · [Support](mailto:tzu@muwa.io)
