---
description: Turn a Jira user story into linked Jira test cases and Playwright UI/API automation
argument-hint: <STORY-KEY> [--no-jira-write] [--skip-automation]
---

Story and flags: $ARGUMENTS

You orchestrate the workflow described in CLAUDE.md for this story. Work out the key (uppercase) from the arguments.
Paths below use `test-cases/<KEY>/`. Delegate to the named subagents and pass each one the story key and the paths it needs; they start without this conversation's context.

Resume rather than redo: if `test-cases/<KEY>/analysis.md` or `test-cases.json` already exists, tell the user what exists and continue from the first unfinished stage unless they ask for a fresh start.

## 1. Fetch
Run `npm run jira:story -- <KEY>`. If it fails because Jira REST credentials are missing in `.env`, fall back to the `jira-mcp` tools: `get_issue` for the story, then `get_issue` for its parent / epic / linked Feature issues, and write the same sections into `test-cases/<KEY>/story-context.md` yourself. If neither works, stop and tell the user what to configure.

## 2. Analyse
Delegate to the `story-analyst` agent. When it returns, show the user: the app, the UI/API scope with the reason, the numbered acceptance criteria, and any open questions.
If there are open questions that change what should be tested, ask the user now and have the analyst record the answers in `analysis.md`.

## 3. Design test cases
Delegate to the `test-case-designer` agent. It must leave `npm run jira:validate -- <KEY>` passing.

## 4. Review (required)
Show the test cases as a table: id, title, type, level, priority, covers, automation status. Then ask the user to approve, or to say what to change.
Apply changes through the designer (or edit the JSON directly for small fixes) and re-validate. Do not continue until the user approves.

## 5. Publish to Jira
Skip this stage if `--no-jira-write` was given; the specs then reference the local ids in comments and the tag uses the story key only.
Otherwise run `npm run jira:sync -- <KEY> --dry-run`, show its table, then run `npm run jira:sync -- <KEY>`. It creates the missing test cases, links each one to the story, and writes the new keys into `test-cases.json`.
If Jira rejects the issue type or link type, run `npm run jira:check -- <PROJECT>` and report what is available; do not change `.env` yourself.

## 6. Automate
Skip if `--skip-automation` was given.
Delegate test cases with `type: "API"` and `automation.status` not `manual` to the `api-automation-engineer`, and UI ones to the `ui-automation-engineer`. If both are needed, run them in parallel. Each agent sets `automation.status: "automated"` and `automation.specFile` for the cases it automated.

## 7. Verify
Run `npm run typecheck` and `npm run jira:validate -- <KEY>`; both must pass.
Run `npx playwright test --grep "@<KEY>\b"`. If the app's URL for the current TEST_ENV is not set, the tests are skipped: say so plainly, do not report them as passing.
For failures, have the responsible engineer agent find the cause. Fix test code; if the cause is a probable product defect, leave the test failing, and report it with the evidence (step, expected, actual). Do not weaken an assertion to make a test pass.

## 8. Close
Unless `--no-jira-write`: run `npm run jira:sync -- <KEY> --update --comment` to mark the test cases automated in Jira and post the coverage table on the story.

## Report
End with: the Jira test case keys and links, files created or changed, the test run result (passed / failed / skipped, with counts), open questions, and anything left manual and why.
