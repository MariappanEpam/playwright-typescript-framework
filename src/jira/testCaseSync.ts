import type { JiraClient } from './JiraClient';
import { writeTestCaseFile, type TestCase, type TestCaseFile } from './testCaseSpec';

export interface SyncOptions {
  /** Print what would happen; change nothing in Jira or on disk. */
  dryRun: boolean;
  /** Also rewrite description and labels of test cases that already have a jiraKey. */
  update: boolean;
}

export interface SyncResult {
  id: string;
  jiraKey?: string;
  action: 'created' | 'updated' | 'unchanged' | 'would create' | 'would update';
  linked: 'linked' | 'already linked' | 'would link';
}

/** Jira wiki markup (used by REST v2 on Server/DC and Cloud). */
const cell = (text: string) => text.replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');

export function renderDescription(tc: TestCase, spec: TestCaseFile): string {
  const lines = [
    'h3. Objective',
    tc.objective,
    '',
    `*Type:* ${tc.type} | *Level:* ${tc.level} | *Priority:* ${tc.priority} | *Covers:* ${tc.covers.join(', ')}`,
    '',
    'h3. Preconditions',
    ...(tc.preconditions.length ? tc.preconditions.map((p) => `* ${p}`) : ['None']),
    '',
    'h3. Steps',
    '||#||Action||Expected result||',
    ...tc.steps.map((s, i) => `|${i + 1}|${cell(s.action)}|${cell(s.expected)}|`),
  ];
  if (tc.testData && Object.keys(tc.testData).length) {
    lines.push('', 'h3. Test data', '{code:json}', JSON.stringify(tc.testData, null, 2), '{code}');
  }
  lines.push(
    '',
    'h3. Traceability',
    `* Story: ${spec.storyKey}`,
    ...(spec.featureKeys.length ? [`* Feature: ${spec.featureKeys.join(', ')}`] : []),
    `* Local id: ${tc.id}`,
    `* Automation: ${tc.automation.status}${tc.automation.specFile ? ` ({{${tc.automation.specFile}}})` : ''}${tc.automation.reason ? ` - ${tc.automation.reason}` : ''}`,
    '',
    '_Maintained by the CRB agentic test workflow. Edit test-cases.json in the automation repo, not this description._',
  );
  return lines.join('\n');
}

function labels(client: JiraClient, tc: TestCase, spec: TestCaseFile): string[] {
  return [...client.settings.testLabels, `app-${spec.app}`, tc.type.toLowerCase(), tc.level, `automation-${tc.automation.status}`];
}

/**
 * Create a Jira test case for every entry without a jiraKey, link each one to the story,
 * and (with update) refresh the ones that exist. The file is saved after every creation
 * so a failure halfway never loses keys or creates duplicates on the next run.
 */
export async function syncTestCases(client: JiraClient, spec: TestCaseFile, options: SyncOptions): Promise<SyncResult[]> {
  const { testIssueType, testLinkType, testProject } = client.settings;
  const story = await client.getIssue(spec.storyKey);
  const projectKey = testProject ?? story.fields.project.key;
  const alreadyLinked = new Set(
    (story.fields.issuelinks ?? []).map((l) => (l.outwardIssue ?? l.inwardIssue)?.key).filter((k): k is string => Boolean(k)),
  );

  const results: SyncResult[] = [];
  for (const tc of spec.testCases) {
    const fields = {
      summary: `[${spec.storyKey}] ${tc.title}`,
      description: renderDescription(tc, spec),
      labels: labels(client, tc, spec),
    };

    let action: SyncResult['action'] = 'unchanged';
    if (!tc.jiraKey) {
      if (options.dryRun) {
        action = 'would create';
      } else {
        const created = await client.createIssue({ ...fields, project: { key: projectKey }, issuetype: { name: testIssueType } });
        tc.jiraKey = created.key;
        writeTestCaseFile(spec);
        action = 'created';
      }
    } else if (options.update) {
      if (options.dryRun) action = 'would update';
      else {
        await client.updateIssue(tc.jiraKey, fields);
        action = 'updated';
      }
    }

    let linked: SyncResult['linked'] = 'already linked';
    if (!tc.jiraKey || !alreadyLinked.has(tc.jiraKey)) {
      if (options.dryRun || !tc.jiraKey) linked = 'would link';
      else {
        await client.linkIssues(testLinkType, tc.jiraKey, spec.storyKey);
        alreadyLinked.add(tc.jiraKey);
        linked = 'linked';
      }
    }
    results.push({ id: tc.id, jiraKey: tc.jiraKey, action, linked });
  }
  return results;
}

export function renderStoryComment(spec: TestCaseFile, client: JiraClient): string {
  const rows = spec.testCases.map(
    (tc) => `|${tc.jiraKey ? `[${tc.jiraKey}|${client.browseUrl(tc.jiraKey)}]` : tc.id}|${cell(tc.title)}|${tc.type}|${tc.automation.status}|${tc.automation.specFile ? `{{${tc.automation.specFile}}}` : ' '}|`,
  );
  const automated = spec.testCases.filter((t) => t.automation.status === 'automated').length;
  return [
    `Test coverage for this story: ${spec.testCases.length} test case(s), ${automated} automated.`,
    '',
    '||Test case||Title||Type||Automation||Spec||',
    ...rows,
    '',
    `Run locally: {{npx playwright test --grep "@${spec.storyKey}\\b"}}`,
  ].join('\n');
}
