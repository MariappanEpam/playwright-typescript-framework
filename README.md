# CRB Playwright automation

UI and API test automation for CRB platform applications, written in Playwright and TypeScript. It includes an agentic workflow that goes from a Jira user story to linked Jira test cases and automated tests.

## How the workflow works

```
/jira-to-tests CRB-123
   │
   ├─ fetch      story + linked feature/epic + already linked tests   → test-cases/CRB-123/story-context.md
   ├─ analyse    app, UI/API scope, numbered acceptance criteria      → test-cases/CRB-123/analysis.md
   ├─ design     test cases (positive, negative, boundary)            → test-cases/CRB-123/test-cases.json
   ├─ review     you approve the test cases ◄── nothing is written to Jira before this
   ├─ publish    test cases created in Jira and linked to CRB-123     → keys written back to test-cases.json
   ├─ automate   page objects / API clients + specs                   → src/apps/<app>/…, tests/<app>/ui|api/…
   ├─ verify     typecheck + npx playwright test --grep "@CRB-123\b"
   └─ close      test cases marked automated, coverage comment posted on CRB-123
```

The stages are run by Claude Code subagents in `.claude/agents/`: `story-analyst`, `test-case-designer`, `ui-automation-engineer` and `api-automation-engineer`. The orchestrating command is `.claude/commands/jira-to-tests.md`. The Jira calls are plain TypeScript in `src/jira/` behind npm scripts, so CI can run the same steps without an agent.

Each test is traceable both ways. In Jira, the test case is linked to its story. In code, each test has the tags `@<STORY>` and `@<TEST-CASE>`, and the reports carry annotations that link back to Jira.

## Setup

```bash
npm install
npm run install:browsers
cp .env.example .env                       # Jira URL and credentials, test issue type, link type
cp env/.env.dev.example env/.env.dev       # app URLs and test accounts for the dev environment
npm run jira:check -- CRB                  # checks credentials, the "Test" issue type and the link type
```

Jira settings in `.env`:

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
/jira-to-tests CRB-123
/jira-to-tests CRB-123 --no-jira-write     # local test cases and specs only, nothing written to Jira

# run tests
npx playwright test                          # everything
npx playwright test --project=<app>-api      # one app, one suite
npx playwright test --grep "@CRB-123\b"     # one story (\b: CRB-12 must not match CRB-123)
TEST_ENV=qa npx playwright test              # another environment
npm run report

# add a CRB application
npm run new:app -- billing-portal
```

Tests skip (rather than fail) when the base URL of their app is not set for the selected `TEST_ENV`.

## CI: GitHub Actions

The pipeline is `.github/workflows/playwright-tests.yml`.

Start it from **Actions → Playwright tests → Run workflow**:

| Input | Values | Effect |
|---|---|---|
| `test_category` | `smoke` | tests tagged `@smoke` |
| | `regression` | every test |
| | `ui` / `api` | every UI / API suite |
| | `story` | tests of the Jira key(s) in `filter`, e.g. `CRB-123,CRB-456` |
| | `custom` | tests whose title or tags match the regex in `filter` |
| `app` | app name, or blank | limits any category to one app |
| `filter` | see above | used by `story` and `custom` only |
| `environment` | dev / qa / uat / staging | selects the `env/.env.<environment>` values and the GitHub Environment |
| `shards` | 1–20 (default 2) | number of VMs; tests are split with `--shard` |
| `workers` | 1–16 (default 4) | parallel workers on each VM |

How a run works:
1. **Plan:** a small job validates the inputs, turns them into Playwright `--project` and `--grep` filters, and lists the matching tests. An unknown app, a bad Jira key, or a filter that matches nothing fails here, before any test VMs start.
2. **Test:** one VM per shard, in parallel. Browsers are cached, and API-only runs skip the browser download.
3. **Report:** the shard results are merged into one HTML, JUnit and JSON report. The report is uploaded as an artifact, and a pass/fail table with the failed tests is added to the run summary.

The schedule runs the full regression on `qa` at 02:00 UTC, Monday to Friday. Other workflows can call it with `uses: ./.github/workflows/playwright-tests.yml`.

One-time setup in GitHub:
- Create an Environment for each of dev, qa, uat and staging (Settings → Environments). Give each one a secret `TEST_ENV_FILE` whose value is the full content of that environment's `env/.env.<name>` file.
- Optional: set the repository variable `PLAYWRIGHT_RUNNER` to run tests on a self-hosted VM pool instead of `ubuntu-latest`. The steps use bash, so the runners must be Linux or macOS.

## Repository layout

See [CLAUDE.md](CLAUDE.md) for the folder structure and coding conventions. Both the agents and people work from that file.
