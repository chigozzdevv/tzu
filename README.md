# Tzu Contracts

Test a proposed first-response commitment against the same past requests before agreeing to it. The first release connects a published Confluence page with one Jira Service Management project on the same site.

- [Product and simulation rules](tzu.md)
- [Project layout](STRUCTURE.md)
- [Printable folder map](output/pdf/tzu-project-structure.pdf)

Use the Node release in `.nvmrc`. Run application commands inside `tzu/`. The Atlassian CLI is separate from the application and the Foundry executable with the same name.

```sh
npm install --prefix .tools/atlassian --save-exact @forge/cli@16.1.0
export ATLASSIAN_FORGE="$PWD/.tools/atlassian/node_modules/.bin/forge"
```

Keep credentials, customer records and local installation data outside Git.
