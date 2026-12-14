# Install and test Tzu Contracts

## Site administrators

This checkout is a development build. There is no production installation link yet. Once available, the administrator opens the Forge distribution link, selects the intended site, reviews the requested permissions, installs on Confluence and connects Jira on that same site. Use an account with access to one published page, the service project and the corresponding JSM requests and comment history.

Launch Tzu from the Atlassian app switcher. **Settings** shows whether Jira is connected. Without Jira, the sample and passage review remain available. **Try sample contract** reads fictional history only. There is no separate Tzu password.

## Deploy the registered app for development

Use Node 24.24.0. On this Mac the plain `forge` command can point to Foundry. From the repository root run

```sh
npm install --prefix .tools/atlassian --save-exact @forge/cli@16.1.0
export ATLASSIAN_FORGE="$PWD/.tools/atlassian/node_modules/.bin/forge"
cd tzu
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

Review the requested permissions. Check for both products in the same installation, then open Tzu and choose **Settings**. Follow the [optional Jira setup guide](https://developer.atlassian.com/platform/forge/add-support-for-jira-as-an-optional-atlassian-app/) if Jira is unavailable. A connected site still requires caller access to the page, project, JSM requests and their comment history.

Always run `npm run build` before a deployment, including after edits to resolvers. The native shell references the Vite build and the functions reference the generated backend entry. Recheck permissions before any installation upgrade.

## Run a review

1. On a published page, open **More actions → Apps → Simulate with Tzu** and select **Start review**. Alternatively, use **Choose Confluence page** in Tzu, search by title or numeric ID and check the published version. Drafts, live documents, attachments and embedded macros are outside the parser.
2. Select a supported passage or explicitly choose **Manual scenario**. Check any passages that need clarification. Only the first public human support reply is scored.
3. Expand **Check access to a service request**. Enter a project key and choose **Find project requests** to check up to six recent issues, or enter a known request key and choose **Check request**. An empty personal list can coexist with a populated project queue. **Use for single request** fills the project, key and month using the selected time zone. Enter a customer field such as `customfield_10001` and its historical customer ID. Use `project` only for a project dedicated to a single customer.
4. Choose the JSM request type or a historical service custom field. Use the custom field when service mappings can change or the request type has a different display name in the change history. Enter the exact Atlassian account IDs of verified agents and bots for the observation period. Unverified authors can make a result unknown.
5. Choose the customer's IANA time zone and calendar months. Begin with a single request key inside that date window. Review the matching service and reply. A single request is a provisional preview.
6. Confirm each target and deadline in whole minutes. Leave the manual baseline off unless you can supply existing terms. An edited term stays pending until you run again. A new customer or period requires fresh evidence.
7. For a monthly decision, choose **Reuse mapping** or clear the single request field and use a complete window. If the saved baseline lacks a service, enter its deadline or explicitly clear **Cover** for that service. Test changes to effective terms in a separate manual comparison. The project limit is 100 visible requests before customer filtering, up to 24 consecutive months, 20 services and five scenarios. Narrow the period if the request limit is exceeded. Collection reads batches of up to five requests. Paused imports can resume within one hour.
8. Inspect the changed rows. **Find a counteroffer** keeps the baseline coverage and tests only the listed times against every month. Unresolved months block recommendations. Historical performance cannot predict future staffing or determine legal liability.
9. Record a proposal decision and reason. Only the owner can approve and separately confirm effective terms. **Refresh against these terms** keeps the confirmed baseline and rechecks the mapping. The owner chooses when to refresh.
10. Add a reader by Atlassian account ID and copy a protected comparison link if needed. No invitation is sent. The recipient needs access to all the same sources. Reports and report links are owner-only. Downloads cannot be recalled.

## Data handling

The manifest requests Confluence page read and title search, Jira work read, JSM request read and Forge app storage. Jira and Confluence source calls run as the user. App data includes opaque references, confirmed mappings, review text and normalised event times. Comment bodies never enter the evidence model. Keep personal details out of assumptions and reasons.

Incomplete collections last at most one hour. Completed evidence, decisions, reports and saved mappings last up to seven days. The review and its confirmed rule versions last up to 30 days from review creation. Removing a review disables access and queues physical cleanup. The daily privacy job reports retained account IDs and processes erasures. Validate this lifecycle with the site administrator before using customer records.

## Troubleshooting

| Symptom | Action |
| --- | --- |
| Forge says the app details are invalid | Verify contributor access to the registered app, the manifest identity and the path to the Atlassian CLI. |
| Forge says an Atlassian app is not activated | Check the products available on the target site. Use a demo site for testing if the required products are absent. |
| The shell loads without a workspace | Rebuild both bundles. Check Frame and global UI eligibility on this site, history routing and the generated resource paths. |
| A source changed or a request is unavailable | Reopen the current published version and check the caller's page, issue, request and comment permissions. Collect a new snapshot when required. |
| Unknown outcomes | Verify the roster, historical fields, comment visibility and request type. An empty comment response alone cannot establish a miss. |
| A replay is still processing | Reopen the review. Check queue and worker status. Try a narrower period if platform timeouts persist. |
| Rovo or an LLM is unavailable | Use manual controls. Built-in prompt parsing works offline. Optional Forge model routing requires an approved model in `TZU_CHAT_MODEL`. Only use it with permission to process reviewer prompts. |

## Distribution

The public site builds separately. Configure `VITE_TZU_INSTALL_URL` with the verified Atlassian distribution URL only after a production deployment and a second-site test. The default installation action opens the setup section. The demo is a guided interactive sample. No production publishing, listing, video upload or competition submission is part of this checkout.
