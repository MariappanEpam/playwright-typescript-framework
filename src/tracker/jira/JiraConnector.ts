import type { TrackerConnection } from '@config/trackers.config';
import { writeTestCaseFile, type TestCase, type TestCaseFile } from '../testCaseSpec';
import type { CheckResult, IssueDetails, RelatedIssue, StoryContext, SyncOptions, SyncResult, TrackerConnector } from '../types';
import { JiraClient } from './JiraClient';
import type { JiraIssue, JiraIssueRef } from './types';

/** Jira wiki markup (REST v2, Server/DC and Cloud). */
const cell = (text: string) => text.replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');

export class JiraConnector implements TrackerConnector {
  constructor(
    readonly connection: TrackerConnection,
    readonly client: JiraClient = JiraClient.fromEnv(connection.envPrefix),
  ) {}

  browseUrl(key: string): string {
    return this.client.browseUrl(key);
  }

  async fetchStory(key: string): Promise<Omit<StoryContext, 'suggestedApps'>> {
    const { featureIssueTypes, epicLinkField, acceptanceCriteriaField, testIssueType } = this.client.settings;
    const isFeature = (type?: string) => !!type && featureIssueTypes.some((t) => t.toLowerCase() === type.toLowerCase());
    const isTest = (type?: string) => !!type && type.toLowerCase() === testIssueType.toLowerCase();

    const issue = await this.client.getIssue(key);
    const f = issue.fields;
    const featureKeys = new Set<string>();
    const linked: RelatedIssue[] = [];

    if (f.parent) {
      if (isFeature(f.parent.fields.issuetype?.name)) featureKeys.add(f.parent.key);
      else linked.push(this.related(f.parent, 'parent'));
    }
    const epicKey = epicLinkField ? f[epicLinkField] : undefined;
    if (typeof epicKey === 'string' && epicKey) featureKeys.add(epicKey);

    for (const link of f.issuelinks ?? []) {
      const other = link.outwardIssue ?? link.inwardIssue;
      if (!other) continue;
      const relation = link.outwardIssue ? link.type.outward : link.type.inward;
      if (isFeature(other.fields.issuetype?.name)) featureKeys.add(other.key);
      else linked.push(this.related(other, relation));
    }
    for (const sub of f.subtasks ?? []) linked.push(this.related(sub, 'subtask'));

    const features = await Promise.all(
      [...featureKeys].map(async (k) => this.details(await this.client.getIssue(k), acceptanceCriteriaField)),
    );

    return {
      tracker: { name: this.connection.name, type: this.connection.type },
      fetchedAt: new Date().toISOString(),
      story: this.details(issue, acceptanceCriteriaField),
      features,
      existingTestCases: linked.filter((r) => isTest(r.type)),
      related: linked.filter((r) => !isTest(r.type)),
      attachments: (f.attachment ?? []).map((a) => `${a.filename} (${a.mimeType})`),
    };
  }

  /**
   * Creates a Jira test case for every entry without a trackerKey, links each one to the story,
   * and (with update) refreshes the ones that exist. The file is saved after every creation,
   * so a failure halfway never loses keys or creates duplicates on the next run.
   */
  async syncTestCases(spec: TestCaseFile, options: SyncOptions): Promise<SyncResult[]> {
    const { testIssueType, testLinkType, testProject } = this.client.settings;
    const story = await this.client.getIssue(spec.storyKey);
    const projectKey = testProject ?? story.fields.project.key;
    const alreadyLinked = new Set(
      (story.fields.issuelinks ?? []).map((l) => (l.outwardIssue ?? l.inwardIssue)?.key).filter((k): k is string => Boolean(k)),
    );

    const results: SyncResult[] = [];
    for (const tc of spec.testCases) {
      const fields = {
        summary: `[${spec.storyKey}] ${tc.title}`,
        description: this.renderDescription(tc, spec),
        labels: [...this.client.settings.testLabels, `app-${spec.app}`, tc.type.toLowerCase(), tc.level, `automation-${tc.automation.status}`],
      };

      let action: SyncResult['action'] = 'unchanged';
      if (!tc.trackerKey) {
        if (options.dryRun) action = 'would create';
        else {
          const created = await this.client.createIssue({ ...fields, project: { key: projectKey }, issuetype: { name: testIssueType } });
          tc.trackerKey = created.key;
          writeTestCaseFile(spec);
          action = 'created';
        }
      } else if (options.update) {
        if (options.dryRun) action = 'would update';
        else {
          await this.client.updateIssue(tc.trackerKey, fields);
          action = 'updated';
        }
      }

      let linked: SyncResult['linked'] = 'already linked';
      if (!tc.trackerKey || !alreadyLinked.has(tc.trackerKey)) {
        if (options.dryRun || !tc.trackerKey) linked = 'would link';
        else {
          await this.client.linkIssues(testLinkType, tc.trackerKey, spec.storyKey);
          alreadyLinked.add(tc.trackerKey);
          linked = 'linked';
        }
      }
      results.push({ id: tc.id, trackerKey: tc.trackerKey, action, linked });
    }
    return results;
  }

  renderCoverageComment(spec: TestCaseFile): string {
    const rows = spec.testCases.map(
      (tc) =>
        `|${tc.trackerKey ? `[${tc.trackerKey}|${this.browseUrl(tc.trackerKey)}]` : tc.id}|${cell(tc.title)}|${tc.type}|${tc.automation.status}|${tc.automation.specFile ? `{{${tc.automation.specFile}}}` : ' '}|`,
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

  async addStoryComment(storyKey: string, body: string): Promise<void> {
    await this.client.addComment(storyKey, body);
  }

  async check(project?: string, fallbackProject?: string): Promise<CheckResult> {
    const { testIssueType, testLinkType, testProject, deployment, baseUrl } = this.client.settings;
    const lines: string[] = [];
    let ok = true;

    const info = await this.client.serverInfo();
    const me = await this.client.myself();
    lines.push(`Connected to ${baseUrl} (${deployment}, Jira ${info.version}) as ${me.displayName}`);

    const linkTypes = await this.client.linkTypes();
    const link = linkTypes.find((t) => t.name === testLinkType);
    if (link) lines.push(`Link type   "${testLinkType}": <test case> ${link.outward} <story>`);
    else {
      ok = false;
      lines.push(`ERROR link type "${testLinkType}" not found. Available: ${linkTypes.map((t) => t.name).join(', ')}`);
    }

    const target = project?.toUpperCase() ?? testProject ?? fallbackProject;
    if (target) {
      const types = await this.client.issueTypesForProject(target);
      if (types.includes(testIssueType)) lines.push(`Issue type  "${testIssueType}" exists in ${target}`);
      else {
        ok = false;
        lines.push(`ERROR issue type "${testIssueType}" not in ${target}. Available: ${types.join(', ')}`);
      }
    } else {
      lines.push(`Pass --tracker=${this.connection.name} --project=<KEY> to also check the test issue type.`);
    }
    return { ok, lines };
  }

  renderDescription(tc: TestCase, spec: TestCaseFile): string {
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

  private details(issue: JiraIssue, acField?: string): IssueDetails {
    const f = issue.fields;
    const ac = acField ? f[acField] : undefined;
    return {
      key: issue.key,
      url: this.browseUrl(issue.key),
      type: f.issuetype.name,
      status: f.status.name,
      priority: f.priority?.name,
      summary: f.summary,
      description: f.description ?? '',
      acceptanceCriteria: typeof ac === 'string' ? ac : ac ? JSON.stringify(ac) : undefined,
      project: f.project.key,
      labels: f.labels ?? [],
      components: (f.components ?? []).map((c) => c.name),
      releases: (f.fixVersions ?? []).map((v) => v.name),
    };
  }

  private related(ref: JiraIssueRef, relation: string): RelatedIssue {
    return {
      key: ref.key,
      url: this.browseUrl(ref.key),
      type: ref.fields.issuetype?.name ?? 'unknown',
      status: ref.fields.status?.name ?? 'unknown',
      summary: ref.fields.summary,
      relation,
    };
  }
}
