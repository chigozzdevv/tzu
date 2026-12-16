# Tzu

**By Muwa**

Check whether your team can meet a service agreement before you sign.

## Description

Your customer wants a reply within two hours, 95% of the time. Could your team have done that last month?

Start with a Confluence page, a file or a clause. Tzu reads the terms and checks how long your team took to reply to or resolve support requests for that customer in Jira Service Management. See which requests would have missed the target, where evidence is incomplete and what would change if you offered different terms.

In the [sandbox](https://tzu.web.app/demo.html), 76 of 100 replies met the two-hour deadline. Give Core three hours and Integrations four, and 95 make it. Try your own counteroffer and see what changes.

Compare staffing costs, check payment schedules and export a PDF for the people making the decision. Once you agree on terms, activate them to track performance and get alerts in your Tzu inbox.

On sites with Rovo, ask Tzu about a saved review. Teams can also use three read-only tools through Atlassian MCP to check coverage, test a deadline and compare alternatives.

## Highlights

### Find the requests you would have missed

Choose the customer, month and service. Check first replies or resolution times and open the evidence behind each result.

*test.png* – In the sandbox, a two-hour target would have made 19 more replies late.

### Test a counteroffer before you send it

Adjust deadlines for each service. See which changes would have met the target using the same requests.

*compare.png* – The team reaches 95% by offering three hours for Core and four hours for Integrations.

### Follow up after signing

Activate the agreed terms and enable hourly checks. Review late replies, upcoming renewals and alerts in Tzu.

*monitor.png* – Five replies missed the deadline. Open the three for Core and two for Integrations.

## Listing details

| Field | Value |
| --- | --- |
| App | Tzu |
| Publisher | [Muwa](https://marketplace.atlassian.com/vendors/95641312/) |
| Required product | Confluence Cloud |
| Optional connection | Jira Cloud for service request reviews |
| Language | English |
| Product page | [Tzu](https://tzu.web.app/) |
| Try it | [Sandbox](https://tzu.web.app/demo.html) |
| Documentation | [Set up Tzu](https://tzu.web.app/setup/) |
| Support | [Help](https://tzu.web.app/setup/#support) · [tzu@muwa.io](mailto:tzu@muwa.io) |
| Privacy | [Privacy policy](https://tzu.web.app/privacy/) |
| Release summary | Test deadlines, compare counteroffers and track agreed terms. |

## Release procedure

Manage [Tzu on Marketplace](https://marketplace.atlassian.com/manage/apps/359379249/versions) under Muwa. The permanent listing key is `io.muwa.tzu`.

The [Forge distribution rules](https://developer.atlassian.com/platform/forge/distribute-your-apps/) require a paid listing for this combination of products. Licensing or submitting the shared app would disable its installation link. Both console entries are called Tzu. Match the Marketplace app ID before making any change.

```sh
TZU_MARKETPLACE_ID=e1a313b4-4755-40a9-8782-467ea088515a npm run build:marketplace
TZU_MARKETPLACE_IMAGES=1 npm run test:e2e -- tests/browser/marketplace.spec.ts
TZU_GUIDE_IMAGES=1 npm run test:e2e -- tests/browser/setup.spec.ts
```

Run Forge lint and deploy from the printed release directory. The build checks every handler against the commercial entry point and refuses the shared app ID. Each build uses a fresh directory. Generated media stays in `.tzu/marketplace/media/` and the guide screenshots stay in `.tzu/guide/` until reviewed. Use the [Marketplace dimensions](https://developer.atlassian.com/platform/marketplace/building-your-presence-on-marketplace/) for uploads. The three service screenshots use the public sandbox. The lease guide uses base rent from [section 1.06 of the filed lease](https://www.sec.gov/Archives/edgar/data/1645260/000149315222024814/ex10-1.htm).

For a local packaging check, build the workspace and run `node scripts/build-forge.mjs --marketplace --check`. The check uses a random ID that is never registered. Production uses the [Forge license](https://developer.atlassian.com/platform/marketplace/listing-forge-apps/) from the server context. An active license or trial permits normal operations. With no entitlement, existing review access and deletion still use the original permission checks. Privacy cleanup continues. AI configuration belongs to each registration and environment separately.

Before requesting review, verify the [partner details](https://developer.atlassian.com/platform/marketplace/partner-due-diligence/), the commercial price tiers, customer terms, privacy and security answers, and the payment profile with the publisher. Keep verification documents, payment details, tokens and installation links out of the repository. Record the Marketplace review ticket only after Atlassian creates one.
