---
description: Turn a user story from Jira or Azure DevOps into linked test cases on the same board and Playwright UI/API automation
argument-hint: <STORY-KEY | work item id> [--tracker=<connection>] [--no-tracker-write] [--skip-automation]
---

Story and flags: $ARGUMENTS

You orchestrate the workflow described in CLAUDE.md for this story. Delegate to the named subagents and pass each one the story key and the paths it needs; they start without this conversation's context.

The story lives on the board of its app: Jira or Azure DevOps (`config/trackers.config.ts`, `config/apps.config.ts`). The npm scripts pick the right connector and credentials from the key, so the stages below are the same for both. Keys:
- Jira: `CRB-123`.
- Azure DevOps: work item 1234 is `AB-1234`, where AB is the connection's `keyPrefix`. The user may type `1234` or `AB#1234`; stage 1 prints the canonical key. Use that key everywhere after (folders, titles, tags, --grep).
Pass `--tracker=<connection>` on to the scripts if the user gave it.

Resume rather than redo: if `test-cases/<KEY>/analysis.md` or `test-cases.json` already exists, tell the user what exists and continue from the first unfinished stage unless they ask for a fresh start.

## 1. Fetch
Run `npm run story:fetch -- <input>`. It prints the tracker, the canonical key and the matching app(s).
If it fails:
- Credentials missing or rejected: tell the user which variables to set for that connection (`npm run tracker:check` shows them); do not edit `.env` yourself.
- Jira only: you may fall back to the `jira-mcp` tools (`get_issue` for the story, then its parent / epic / linked Feature issues) and write the same sections into `test-cases/<KEY>/story-context.md` yourself.
If nothing works, stop and say what to configure.

## 2. Analyse
Delegate to the `story-analyst` agent. When it returns, show the user: the tracker, the app, the UI/API scope with the reason, the numbered acceptance criteria, and any open questions.
If there are open questions that change what should be tested, ask the user now and have the analyst record the answers in `analysis.md`.

## 3. Design test cases
Delegate to the `test-case-designer` agent. It must leave `npm run story:validate -- <KEY>` passing. Validation also fails when the story's board is not the board of the chosen app.

## 4. Review (required)
Show the test cases as a table: id, title, type, level, priority, covers, automation status. Then ask the user to approve, or to say what to change.
Apply changes through the designer (or edit the JSON directly for small fixes) and re-validate. Do not continue until the user approves.

## 5. Publish to the tracker
Skip this stage if `--no-tracker-write` was given; the specs then reference the local ids in comments and the tag uses the story key only.
Otherwise run `npm run story:sync -- <KEY> --dry-run`, show its table, then run `npm run story:sync -- <KEY>`. It creates the missing test cases on the story's board (Jira issues, or Azure DevOps Test Case work items with steps), links each one to the story, adds them to the configured Azure Test Plans suite if one is set, and writes the new keys into `test-cases.json` as `trackerKey`.
If the tracker rejects the test type, link type or suite, run `npm run tracker:check -- --tracker=<connection> --project=<project>` and report what is available; do not change `.env` yourself.

## 6. Automate
Skip if `--skip-automation` was given.
Delegate test cases with `type: "API"` and `automation.status` not `manual` to the `api-automation-engineer`, and UI ones to the `ui-automation-engineer`. If both are needed, run them in parallel. Each agent sets `automation.status: "automated"` and `automation.specFile` for the cases it automated.

## 7. Verify
Run `npm run typecheck` and `npm run story:validate -- <KEY>`; both must pass.
Run `npx playwright test --grep "@<KEY>\b"`. If the app's URL for the current TEST_ENV is not set, the tests are skipped: say so plainly, do not report them as passing.
For failures, have the responsible engineer agent find the cause. Fix test code; if the cause is a probable product defect, leave the test failing, and report it with the evidence (step, expected, actual). Do not weaken an assertion to make a test pass.

## 8. Close
Unless `--no-tracker-write`: run `npm run story:sync -- <KEY> --update --comment` to mark the test cases automated on the board and post the coverage table on the story.

## Report
End with: the tracker, the test case keys and links, files created or changed, the test run result (passed / failed / skipped, with counts), open questions, and anything left manual and why.
