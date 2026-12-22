# Tzu

Check whether your team can deliver what a contract promises before you sign. Compare proposed terms with past work, test a counteroffer and track the commitments you accept.

[Install Tzu](https://tzu.web.app/install) · [Try the sandbox](https://tzu.web.app/demo.html?scenario=service&view=Trial) · [Watch the demo](https://youtu.be/iBGGxGgiukI)

## Use Tzu in Atlassian

### Open a contract

1. As a site admin, select Confluence on the installation page. Connect Jira on the same site to review service requests or project delivery. Confluence alone is enough for payment terms.
2. On a published Confluence page, open the page actions menu and select **Simulate with Tzu**. For a separate document, open **Tzu → New review** and upload a searchable PDF, DOCX or TXT file, or paste a clause.
3. Check the terms Tzu identified. If several Jira projects or work types match, select the ones covered by the agreement.

### Compare terms and record a decision

1. Open **Impact** to see how the proposed terms compare with past performance. Use **Evidence** to check the records behind the result.
2. In **Counteroffer**, change the deadline, quantity or price. For example, compare a 24-hour resolution target with a 72-hour target using the same requests.
3. In **Decision**, choose the agreed terms and select **Record decision**. To download a copy, open **Report**, choose the audience and select **Export PDF**.
4. When the agreement takes effect, the review owner can select **Mark as active** and enable alerts in the Tzu **Inbox**.

The [setup guide](https://tzu.web.app/setup/) includes walkthroughs for payment, delivery and service reviews.

## Run locally

Use the Node.js version in [`.nvmrc`](.nvmrc). From the repository root, start the workspace.

```sh
npm ci
npm run dev
```

Open the [workspace](http://localhost:3001/) to start a review or [browse sample reviews](http://localhost:3001/sample). Reloading clears local edits. Use the installed app for live Jira and Confluence records.

For the [website and sandbox](http://localhost:5173/), run `npm run dev:site` in a second terminal.
