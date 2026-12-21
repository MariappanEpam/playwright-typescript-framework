# CRB Playwright automation

UI and API test automation for CRB platform applications, written in Playwright and TypeScript. It includes an agentic workflow that goes from a user story to linked test cases and automated tests. Each app keeps its stories on its own board: Jira or Azure DevOps.

## How the workflow works

```
/story-to-tests CRB-123          (Jira)     or   /story-to-tests 1234  (Azure DevOps work item → AB-1234)
   │
   ├─ fetch      story + linked feature/epic + already linked tests   → test-cases/CRB-123/story-context.md
   ├─ analyse    app, UI/API scope, numbered acceptance criteria      → test-cases/CRB-123/analysis.md
   ├─ design     test cases (positive, negative, boundary)            → test-cases/CRB-123/test-cases.json
   ├─ review     you approve the test cases ◄── nothing is written to the board before this
   ├─ publish    test cases created on the story's board, linked to it → keys written back to test-cases.json
   ├─ automate   page objects / API clients + specs                   → src/apps/<app>/…, tests/<app>/ui|api/…
   ├─ verify     typecheck + npx playwright test --grep "@CRB-123\b"
   └─ close      test cases marked automated, coverage comment posted on CRB-123
```

The stages are run by Claude Code subagents in `.claude/agents/`: `story-analyst`, `test-case-designer`, `ui-automation-engineer` and `api-automation-engineer`. The orchestrating command is `.claude/commands/story-to-tests.md`. The tracker calls are plain TypeScript in `src/tracker/` behind npm scripts, so CI can run the same steps without an agent.

Each test is traceable both ways. On the board, the test case is linked to its story. In code, each test has the tags `@<STORY>` and `@<TEST-CASE>`, and the reports carry annotations that link back to the board.

## Setup

```bash
npm install
npm run install:browsers
cp .env.example .env                       # tracker URLs and credentials (Jira and/or Azure DevOps)
cp env/.env.dev.example env/.env.dev       # app URLs and test accounts for the dev environment
npm run tracker:check                      # which app uses which board; checks each configured connection
```

Jira settings in `.env` (for Azure DevOps see [Project management boards](#project-management-boards-jira-and-azure-devops)):

| Variable | Purpose |
|---|---|
| `JIRA_DEPLOYMENT` | `server` (Server/Data Center, PAT) or `cloud` (email + API token) |
| `JIRA_TEST_ISSUE_TYPE` | issue type of generated test cases, e.g. `Test` (Xray/Zephyr) or `Test Case` |
| `JIRA_TEST_LINK_TYPE` | link type name between test case and story, e.g. `Tests` or `Relates` |
| `JIRA_FEATURE_ISSUE_TYPES` | issue types treated as the story's feature (parent, epic link, or issue link) |
| `JIRA_EPIC_LINK_FIELD`, `JIRA_ACCEPTANCE_CRITERIA_FIELD` | custom field ids, if your Jira uses them |

UI test cases work best with the Playwright MCP server (`.mcp.json`), which lets the UI agent open the app and read real locators. The config starts it with `cmd /c npx` for Windows; on macOS/Linux, change the command to `npx`.

## Daily use

```bash
# in Claude Code
/story-to-tests CRB-123                     # Jira story
/story-to-tests 1234                        # Azure DevOps work item 1234 (key AB-1234)
/story-to-tests AB-1234 --no-tracker-write  # local test cases and specs only, nothing written to the board

# run tests
npx playwright test                          # everything
npx playwright test --project=<app>-api      # one app, one suite
npx playwright test --grep "@CRB-123\b"     # one story (\b: CRB-12 must not match CRB-123)
TEST_ENV=qa npx playwright test              # another environment
npm run report

# add a CRB application
npm run new:app -- billing-portal --api-auth=auth0 --ui-auth=auth0 --tracker=azure-devops
```

Tests skip (rather than fail) when the base URL of their app is not set for the selected `TEST_ENV`.

## Project management boards: Jira and Azure DevOps

Apps in this repo can keep their stories on different boards. `config/trackers.config.ts` defines the connections, and each app points at one:

```ts
// config/trackers.config.ts
{ name: 'jira',         type: 'jira',         envPrefix: 'JIRA' },
{ name: 'azure-devops', type: 'azure-devops', envPrefix: 'ADO', keyPrefix: 'AB' },

// config/apps.config.ts, per app
tracker: { connection: 'azure-devops', projects: ['CRB Platform'], components: ['CRB Platform\\Billing'], labels: ['billing'] },
```

- **Credentials** come from `.env`, per connection, using its env prefix: `JIRA_*` for Jira and `ADO_*` for Azure DevOps (all variables are in `.env.example`). A second Jira instance or Azure DevOps organization is another connection with its own prefix, e.g. `JIRA_PAYMENTS_*`.
- **Keys:** Jira keys are used as they are. An Azure DevOps work item becomes `<keyPrefix>-<id>` (`AB-1234`), so test titles, `@AB-1234` tags, `test-cases/AB-1234/` and `--grep` work the same as for Jira. The scripts also accept `1234` and `AB#1234`.
- **Routing:** the key picks the connection: the Azure DevOps key prefix, or the Jira project key listed by an app. `story:validate` fails if the story's board is not the board of the app the test cases are for.
- **Story matching:** the story analyst suggests apps on the story's board whose `components` (Jira components, or an Azure DevOps area path and everything below it), `labels` (Jira labels or Azure DevOps tags) or `projects` match.

What each connector does:

| | Jira (Server/DC and Cloud) | Azure DevOps (Services and Server) |
|---|---|---|
| Auth | `JIRA_PAT` (Server/DC) or `JIRA_EMAIL` + `JIRA_API_TOKEN` (Cloud) | `ADO_PAT`, or `ADO_ACCESS_TOKEN` (Entra ID token) |
| Story's feature | parent, epic link, or a linked issue of a feature type | parent chain (Feature → Epic), or a related Feature/Epic |
| Acceptance criteria | custom field `JIRA_ACCEPTANCE_CRITERIA_FIELD` | `Microsoft.VSTS.Common.AcceptanceCriteria` (HTML converted to text) |
| Test case created as | issue of `JIRA_TEST_ISSUE_TYPE`, steps as a table in the description | `Test Case` work item with real test steps, priority, tags, area path |
| Link to the story | `JIRA_TEST_LINK_TYPE`, e.g. `Tests` | `Tests` / `Tested By` (`ADO_TEST_LINK_TYPE`) |
| Test suite | n/a | added to `ADO_TEST_PLAN_ID` / `ADO_TEST_SUITE_ID` when set |
| Coverage comment | comment on the story | entry in the work item's Discussion |

Azure DevOps PAT scopes: Work Items (Read & write), Project and Team (Read), and Test Management (Read & write) if a test suite is set. On Azure DevOps Server, set `ADO_API_VERSION` (7.0 for Server 2022, 6.0 for Server 2020).

```bash
npm run tracker:check                                              # all boards; unconfigured ones are listed, not failed
npm run tracker:check -- --tracker=azure-devops --project="CRB Platform"
npm run story:fetch -- 1234                                        # → test-cases/AB-1234/story-context.md
```

## Authorization

Each app chooses its providers in `config/apps.config.ts`:

```ts
auth: {
  roles: ['default', 'admin'],
  api: { provider: 'auth0', grant: 'client_credentials' }, // or 'oauth2' | 'bearer' | 'none'
  ui:  { provider: 'auth0' },                              // or 'oauth2' | 'form' | 'none'
},
```

| API provider | What it does | Variables (prefix per app) |
|---|---|---|
| `oauth2` | any OAuth 2.0 token endpoint (Keycloak, Entra ID, Okta, in-house); grant `client_credentials` or `password`; client auth in the body or HTTP Basic (`clientAuth: 'basic'`) | `_OAUTH2_TOKEN_URL`, `_CLIENT_ID`, `_CLIENT_SECRET`, `_SCOPE`, `_AUDIENCE` |
| `auth0` | Auth0 `/oauth/token` with audience; `password` grant uses password-realm when `_AUTH0_REALM` is set | `_AUTH0_DOMAIN`, `_CLIENT_ID`, `_CLIENT_SECRET`, `_AUDIENCE`, `_SCOPE`, `_REALM` |
| `bearer` | static token | `_API_TOKEN` |

- **Overrides per environment:** `<PREFIX>_API_AUTH_PROVIDER`, `<PREFIX>_API_AUTH_GRANT` and `<PREFIX>_UI_AUTH_PROVIDER` replace the configured providers for one environment, e.g. Keycloak in dev and Auth0 in qa.
- **Token caching:** each token is fetched once and shared by all workers through a file lock, then refreshed 2 minutes before it expires. This keeps runs within Auth0's limits on machine-to-machine tokens.
- **Stored UI sessions:** the `<app>-auth` setup project runs `tests/<app>/auth.setup.ts` before the UI tests. It signs in once per role (through Auth0 Universal Login, an OAuth 2.0 hosted page, or the app's own form) and saves the session with Playwright `storageState` in `.auth/<env>/<app>/<role>.json`. UI tests then start signed in. Locally a session is reused for `AUTH_SESSION_MAX_AGE_MINUTES` (default 60).
- **Roles:** `test.use({ authRole: 'admin' })` switches both the API token and the UI session; `'anonymous'` means signed out. The `default` role reads `<PREFIX>_USERNAME` / `_PASSWORD`, other roles read `<PREFIX>_<ROLE>_USERNAME` / `_PASSWORD`. A role without credentials makes its tests skip with the reason.
- **Secrets:** tracing, video and screenshots are off for the sign-in step, so passwords never reach reports, and `.auth/` is gitignored.

## CI: GitHub Actions

The pipeline is `.github/workflows/playwright-tests.yml`.

Start it from **Actions → Playwright tests → Run workflow**:

| Input | Values | Effect |
|---|---|---|
| `test_category` | `smoke` | tests tagged `@smoke` |
| | `regression` | every test |
| | `ui` / `api` | every UI / API suite |
| | `story` | tests of the story key(s) in `filter`, e.g. `CRB-123,AB-1234` |
| | `custom` | tests whose title or tags match the regex in `filter` |
| `app` | app name, or blank | limits any category to one app |
| `filter` | see above | used by `story` and `custom` only |
| `environment` | dev / qa / uat / staging | selects the `env/.env.<environment>` values and the GitHub Environment |
| `shards` | 1–20 (default 2) | number of VMs; tests are split with `--shard` |
| `workers` | 1–16 (default 4) | parallel workers on each VM |

How a run works:
1. **Plan:** a small job validates the inputs, turns them into Playwright `--project` and `--grep` filters, and lists the matching tests. An unknown app, a bad story key, or a filter that matches nothing fails here, before any test VMs start.
2. **Test:** one VM per shard, in parallel. Browsers are cached, and API-only runs skip the browser download.
3. **Report:** the shard results are merged into one HTML, JUnit and JSON report. The report is uploaded as an artifact, and a pass/fail table with the failed tests is added to the run summary.

The schedule runs the full regression on `qa` at 02:00 UTC, Monday to Friday. Other workflows can call it with `uses: ./.github/workflows/playwright-tests.yml`.

One-time setup in GitHub:
- Create an Environment for each of dev, qa, uat and staging (Settings → Environments). Give each one a secret `TEST_ENV_FILE` whose value is the full content of that environment's `env/.env.<name>` file.
- Optional: set the repository variable `PLAYWRIGHT_RUNNER` to run tests on a self-hosted VM pool instead of `ubuntu-latest`. The steps use bash, so the runners must be Linux or macOS.

## Repository layout

See [CLAUDE.md](CLAUDE.md) for the folder structure and coding conventions. Both the agents and people work from that file.
