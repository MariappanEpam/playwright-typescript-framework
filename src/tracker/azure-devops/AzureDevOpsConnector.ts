import type { TrackerConnection } from '@config/trackers.config';
import { workItemId } from '../connections';
import { writeTestCaseFile, type TestCase, type TestCaseFile } from '../testCaseSpec';
import type { CheckResult, IssueDetails, RelatedIssue, StoryContext, SyncOptions, SyncResult, TrackerConnector } from '../types';
import { AzureDevOpsClient, type PatchOperation, type WorkItem, type WorkItemRelation } from './AzureDevOpsClient';
import { escapeHtml, htmlToText } from './html';

const PARENT = 'System.LinkTypes.Hierarchy-Reverse';
const RELATION_NAMES: Record<string, string> = {
  [PARENT]: 'parent',
  'System.LinkTypes.Hierarchy-Forward': 'child',
  'System.LinkTypes.Related': 'related',
  'System.LinkTypes.Dependency-Forward': 'successor',
  'System.LinkTypes.Dependency-Reverse': 'predecessor',
  'System.LinkTypes.Duplicate-Forward': 'duplicate',
  'System.LinkTypes.Duplicate-Reverse': 'duplicate of',
  'Microsoft.VSTS.Common.TestedBy-Forward': 'tested by',
  'Microsoft.VSTS.Common.TestedBy-Reverse': 'tests',
  'Microsoft.VSTS.Common.Affects-Forward': 'affects',
  'Microsoft.VSTS.Common.Affects-Reverse': 'affected by',
};
const PRIORITY: Record<TestCase['priority'], number> = { Highest: 1, High: 2, Medium: 3, Low: 4 };
const SUMMARY_FIELDS = ['System.Id', 'System.Title', 'System.WorkItemType', 'System.State'];

const str = (value: unknown) => (value === undefined || value === null ? '' : String(value));
const targetId = (relation: WorkItemRelation) => {
  const match = /\/_apis\/wit\/workItems\/(\d+)$/i.exec(relation.url);
  return match ? Number(match[1]) : undefined;
};

/** Test case steps in the XML Azure Test Plans stores in Microsoft.VSTS.TCM.Steps. */
function stepsXml(steps: TestCase['steps']): string {
  const xml = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  // Step text is HTML, stored escaped inside the XML. Step ids start at 2 (1 is the <steps> container).
  const para = (text: string) => xml(`<P>${escapeHtml(text)}</P>`);
  const body = steps
    .map(
      (s, i) =>
        `<step id="${i + 2}" type="ValidateStep"><parameterizedString isformatted="true">${para(s.action)}</parameterizedString><parameterizedString isformatted="true">${para(s.expected)}</parameterizedString><description/></step>`,
    )
    .join('');
  return `<steps id="0" last="${steps.length + 1}">${body}</steps>`;
}

export class AzureDevOpsConnector implements TrackerConnector {
  readonly keyPrefix: string;

  constructor(
    readonly connection: TrackerConnection,
    readonly client: AzureDevOpsClient = AzureDevOpsClient.fromEnv(connection.envPrefix),
  ) {
    if (!connection.keyPrefix) throw new Error(`Tracker ${connection.name} needs a keyPrefix`);
    this.keyPrefix = connection.keyPrefix;
  }

  private key(id: number): string {
    return `${this.keyPrefix}-${id}`;
  }

  browseUrl(key: string): string {
    return this.client.browseUrl(workItemId(key));
  }

  async fetchStory(key: string): Promise<Omit<StoryContext, 'suggestedApps'>> {
    const { featureWorkItemTypes, testWorkItemType } = this.client.settings;
    const isFeature = (type: string) => featureWorkItemTypes.some((t) => t.toLowerCase() === type.toLowerCase());
    const isTest = (type: string) => type.toLowerCase() === testWorkItemType.toLowerCase();

    const story = await this.client.getWorkItem(workItemId(key));
    const features: IssueDetails[] = [];
    const linked: Array<{ id: number; relation: string }> = [];

    // Walk up the backlog hierarchy: Story -> Feature -> Epic. A non-feature parent is only context.
    let parentId = this.parentOf(story);
    for (let depth = 0; parentId !== undefined && depth < 4; depth++) {
      const parent = await this.client.getWorkItem(parentId);
      if (!isFeature(str(parent.fields['System.WorkItemType']))) {
        linked.push({ id: parentId, relation: depth === 0 ? 'parent' : 'ancestor' });
        break;
      }
      features.push(this.details(parent));
      parentId = this.parentOf(parent);
    }

    for (const relation of story.relations ?? []) {
      const id = targetId(relation);
      if (id === undefined || relation.rel === PARENT) continue;
      linked.push({ id, relation: RELATION_NAMES[relation.rel] ?? relation.attributes?.name ?? relation.rel });
    }

    const summaries = new Map(
      (await this.client.getWorkItems([...new Set(linked.map((l) => l.id))], SUMMARY_FIELDS)).map((w) => [w.id, w]),
    );
    const related: RelatedIssue[] = [];
    for (const link of linked) {
      const item = summaries.get(link.id);
      const type = str(item?.fields['System.WorkItemType']) || 'unknown';
      if (link.relation === 'related' && isFeature(type) && !features.some((f) => f.key === this.key(link.id))) {
        features.push(this.details(await this.client.getWorkItem(link.id)));
        continue;
      }
      related.push({
        key: this.key(link.id),
        url: this.client.browseUrl(link.id),
        type,
        status: str(item?.fields['System.State']) || 'unknown',
        summary: str(item?.fields['System.Title']) || '(not visible to this user)',
        relation: link.relation,
      });
    }

    return {
      tracker: { name: this.connection.name, type: this.connection.type },
      fetchedAt: new Date().toISOString(),
      story: this.details(story),
      features,
      existingTestCases: related.filter((r) => isTest(r.type)),
      related: related.filter((r) => !isTest(r.type)),
      attachments: (story.relations ?? []).filter((r) => r.rel === 'AttachedFile').map((r) => str(r.attributes?.name) || r.url),
    };
  }

  /**
   * Creates an Azure DevOps Test Case (with steps) for every entry without a trackerKey, links it to
   * the story ("Tests" / "Tested By"), adds it to the configured test suite, and (with update)
   * refreshes existing ones. Keys are saved into test-cases.json after every creation.
   */
  async syncTestCases(spec: TestCaseFile, options: SyncOptions): Promise<SyncResult[]> {
    const { testProject, testWorkItemType, testLinkType, areaPath, iterationPath, testPlanId, testSuiteId } = this.client.settings;
    const storyId = workItemId(spec.storyKey);
    const story = await this.client.getWorkItem(storyId);
    const storyProject = str(story.fields['System.TeamProject']);
    const project = testProject ?? storyProject;
    // Area paths belong to a project: only inherit the story's when the test case goes to the same project.
    const area = areaPath ?? (project === storyProject ? str(story.fields['System.AreaPath']) : undefined);
    const alreadyLinked = new Set((story.relations ?? []).map(targetId).filter((id): id is number => id !== undefined));

    const suite = testPlanId !== undefined && testSuiteId !== undefined ? { planId: testPlanId, suiteId: testSuiteId } : undefined;
    const inSuite = new Set(suite && spec.testCases.some((t) => t.trackerKey) ? await this.client.suiteTestCaseIds(project, suite.planId, suite.suiteId) : []);

    const results: SyncResult[] = [];
    for (const tc of spec.testCases) {
      const fields = this.fieldOperations(tc, spec);

      let action: SyncResult['action'] = 'unchanged';
      if (!tc.trackerKey) {
        if (options.dryRun) action = 'would create';
        else {
          const placement: PatchOperation[] = [
            ...(area ? [{ op: 'add' as const, path: '/fields/System.AreaPath', value: area }] : []),
            ...(iterationPath ? [{ op: 'add' as const, path: '/fields/System.IterationPath', value: iterationPath }] : []),
          ];
          const created = await this.client.createWorkItem(project, testWorkItemType, [...fields, ...placement]);
          tc.trackerKey = this.key(created.id);
          writeTestCaseFile(spec);
          action = 'created';
        }
      } else if (options.update) {
        if (options.dryRun) action = 'would update';
        else {
          await this.client.updateWorkItem(workItemId(tc.trackerKey), fields);
          action = 'updated';
        }
      }

      const id = tc.trackerKey ? workItemId(tc.trackerKey) : undefined;
      let linked: SyncResult['linked'] = 'already linked';
      if (id === undefined || !alreadyLinked.has(id)) {
        if (options.dryRun || id === undefined) linked = 'would link';
        else {
          await this.client.addRelation(id, testLinkType, storyId);
          alreadyLinked.add(id);
          linked = 'linked';
        }
      }

      const result: SyncResult = { id: tc.id, trackerKey: tc.trackerKey, action, linked };
      if (suite) {
        if (id !== undefined && inSuite.has(id)) result.suite = 'already in suite';
        else if (options.dryRun || id === undefined) result.suite = 'would add';
        else {
          await this.client.addTestCasesToSuite(project, suite.planId, suite.suiteId, [id]);
          inSuite.add(id);
          result.suite = 'added';
        }
      }
      results.push(result);
    }
    return results;
  }

  renderCoverageComment(spec: TestCaseFile): string {
    const automated = spec.testCases.filter((t) => t.automation.status === 'automated').length;
    const rows = spec.testCases
      .map((tc) => {
        const ref = tc.trackerKey
          ? `<a href="${this.browseUrl(tc.trackerKey)}">#${workItemId(tc.trackerKey)}</a>`
          : escapeHtml(tc.id);
        const file = tc.automation.specFile ? `<code>${escapeHtml(tc.automation.specFile)}</code>` : '';
        return `<tr><td>${ref}</td><td>${escapeHtml(tc.title)}</td><td>${tc.type}</td><td>${tc.automation.status}</td><td>${file}</td></tr>`;
      })
      .join('');
    return [
      `<p>Test coverage for this story: ${spec.testCases.length} test case(s), ${automated} automated.</p>`,
      `<table><tr><th>Test case</th><th>Title</th><th>Type</th><th>Automation</th><th>Spec</th></tr>${rows}</table>`,
      `<p>Run locally: <code>npx playwright test --grep "@${spec.storyKey}\\b"</code></p>`,
    ].join('');
  }

  async addStoryComment(storyKey: string, body: string): Promise<void> {
    await this.client.addComment(workItemId(storyKey), body);
  }

  async check(project?: string, fallbackProject?: string): Promise<CheckResult> {
    const { orgUrl, apiVersion, testProject, testWorkItemType, testLinkType, testPlanId, testSuiteId } = this.client.settings;
    const lines: string[] = [];
    let ok = true;

    const me = await this.client.connectionData();
    lines.push(`Connected to ${orgUrl} (Azure DevOps, api-version ${apiVersion}) as ${me.authenticatedUser?.providerDisplayName ?? 'unknown user'}`);

    const relationTypes = await this.client.relationTypes();
    const link = relationTypes.find((t) => t.referenceName === testLinkType);
    if (link) lines.push(`Link type   ${testLinkType}: <test case> ${link.name} <story>`);
    else {
      ok = false;
      const workItemLinks = relationTypes.filter((t) => t.referenceName.includes('.LinkTypes.') || t.referenceName.startsWith('Microsoft.VSTS.'));
      lines.push(`ERROR link type ${testLinkType} not found. Available: ${workItemLinks.map((t) => t.referenceName).join(', ')}`);
    }

    const target = project ?? testProject ?? fallbackProject;
    if (!target) {
      lines.push(`Pass --tracker=${this.connection.name} --project="<team project>" or set ${this.connection.envPrefix}_TEST_PROJECT to check the test case type${testPlanId ? ' and test suite' : ''}.`);
      return { ok, lines };
    }
    await this.client.project(target);
    const types = await this.client.workItemTypes(target);
    if (types.includes(testWorkItemType)) lines.push(`Work item type "${testWorkItemType}" exists in ${target}`);
    else {
      ok = false;
      lines.push(`ERROR work item type "${testWorkItemType}" not in ${target}. Available: ${types.join(', ')}`);
    }
    if (testPlanId !== undefined && testSuiteId !== undefined) {
      try {
        const suite = await this.client.testSuite(target, testPlanId, testSuiteId);
        lines.push(`Test suite  ${testPlanId}/${testSuiteId} "${suite.name}" found; new test cases are added to it`);
      } catch (error) {
        ok = false;
        lines.push(`ERROR test plan ${testPlanId} / suite ${testSuiteId} in ${target}: ${error instanceof Error ? error.message : error}`);
      }
    }
    return { ok, lines };
  }

  private fieldOperations(tc: TestCase, spec: TestCaseFile): PatchOperation[] {
    const tags = [...this.client.settings.testTags, `app-${spec.app}`, tc.type.toLowerCase(), tc.level, `automation-${tc.automation.status}`];
    const set = (field: string, value: unknown): PatchOperation => ({ op: 'add', path: `/fields/${field}`, value });
    return [
      set('System.Title', `[${spec.storyKey}] ${tc.title}`.slice(0, 255)),
      set('System.Description', this.renderDescription(tc, spec)),
      set('Microsoft.VSTS.TCM.Steps', stepsXml(tc.steps)),
      set('Microsoft.VSTS.Common.Priority', PRIORITY[tc.priority]),
      set('System.Tags', tags.join('; ')),
    ];
  }

  /** Steps go into the Steps field; the description holds everything else. */
  renderDescription(tc: TestCase, spec: TestCaseFile): string {
    const list = (items: string[]) => `<ul>${items.map((i) => `<li>${escapeHtml(i)}</li>`).join('')}</ul>`;
    const automation = `${tc.automation.status}${tc.automation.specFile ? ` (<code>${escapeHtml(tc.automation.specFile)}</code>)` : ''}${tc.automation.reason ? ` - ${escapeHtml(tc.automation.reason)}` : ''}`;
    return [
      `<h3>Objective</h3><p>${escapeHtml(tc.objective)}</p>`,
      `<p><b>Type:</b> ${tc.type} | <b>Level:</b> ${tc.level} | <b>Priority:</b> ${tc.priority} | <b>Covers:</b> ${escapeHtml(tc.covers.join(', '))}</p>`,
      `<h3>Preconditions</h3>${tc.preconditions.length ? list(tc.preconditions) : '<p>None</p>'}`,
      tc.testData && Object.keys(tc.testData).length ? `<h3>Test data</h3><pre>${escapeHtml(JSON.stringify(tc.testData, null, 2))}</pre>` : '',
      '<h3>Traceability</h3>',
      list([`Story: ${spec.storyKey}`, ...(spec.featureKeys.length ? [`Feature: ${spec.featureKeys.join(', ')}`] : []), `Local id: ${tc.id}`]).replace('</ul>', `<li>Automation: ${automation}</li></ul>`),
      '<p><i>Maintained by the CRB agentic test workflow. Edit test-cases.json in the automation repo, not this work item.</i></p>',
    ].join('');
  }

  private parentOf(item: WorkItem): number | undefined {
    const relation = (item.relations ?? []).find((r) => r.rel === PARENT);
    return relation ? targetId(relation) : undefined;
  }

  private details(item: WorkItem): IssueDetails {
    const f = item.fields;
    const tags = str(f['System.Tags']);
    return {
      key: this.key(item.id),
      url: this.client.browseUrl(item.id),
      type: str(f['System.WorkItemType']),
      status: str(f['System.State']),
      priority: f['Microsoft.VSTS.Common.Priority'] === undefined ? undefined : str(f['Microsoft.VSTS.Common.Priority']),
      summary: str(f['System.Title']),
      description: htmlToText(f['System.Description']),
      acceptanceCriteria: htmlToText(f[this.client.settings.acceptanceCriteriaField]) || undefined,
      project: str(f['System.TeamProject']),
      labels: tags ? tags.split(';').map((t) => t.trim()).filter(Boolean) : [],
      components: f['System.AreaPath'] ? [str(f['System.AreaPath'])] : [],
      releases: f['System.IterationPath'] ? [str(f['System.IterationPath'])] : [],
    };
  }
}
