import { apps } from '@config/apps.config';
import type { JiraClient } from './JiraClient';
import type { JiraIssue, JiraIssueRef } from './types';

export interface IssueDetails {
  key: string;
  url: string;
  type: string;
  status: string;
  priority?: string;
  summary: string;
  description: string;
  acceptanceCriteria?: string;
  labels: string[];
  components: string[];
  fixVersions: string[];
}

export interface RelatedIssue {
  key: string;
  url: string;
  type: string;
  status: string;
  summary: string;
  /** How it relates to the story, e.g. "is blocked by", "parent", "epic link", "subtask". */
  relation: string;
}

export interface StoryContext {
  fetchedAt: string;
  story: IssueDetails;
  /** Features/epics the story belongs to (parent, epic link, or a link to a feature-type issue), with full text. */
  features: IssueDetails[];
  /** Test cases already linked to the story: reuse or update these, do not duplicate them. */
  existingTestCases: RelatedIssue[];
  /** Every other linked issue and subtask, for context only. */
  related: RelatedIssue[];
  attachments: Array<{ filename: string; mimeType: string }>;
  /** Apps from config/apps.config.ts whose Jira components, labels or project match the story. */
  suggestedApps: string[];
}

function details(client: JiraClient, issue: JiraIssue, acField?: string): IssueDetails {
  const f = issue.fields;
  const ac = acField ? f[acField] : undefined;
  return {
    key: issue.key,
    url: client.browseUrl(issue.key),
    type: f.issuetype.name,
    status: f.status.name,
    priority: f.priority?.name,
    summary: f.summary,
    description: f.description ?? '',
    acceptanceCriteria: typeof ac === 'string' ? ac : ac ? JSON.stringify(ac) : undefined,
    labels: f.labels ?? [],
    components: (f.components ?? []).map((c) => c.name),
    fixVersions: (f.fixVersions ?? []).map((v) => v.name),
  };
}

function related(client: JiraClient, ref: JiraIssueRef, relation: string): RelatedIssue {
  return {
    key: ref.key,
    url: client.browseUrl(ref.key),
    type: ref.fields.issuetype?.name ?? 'unknown',
    status: ref.fields.status?.name ?? 'unknown',
    summary: ref.fields.summary,
    relation,
  };
}

export async function buildStoryContext(client: JiraClient, storyKey: string): Promise<StoryContext> {
  const { featureIssueTypes, epicLinkField, acceptanceCriteriaField, testIssueType } = client.settings;
  const isFeature = (type?: string) => !!type && featureIssueTypes.some((t) => t.toLowerCase() === type.toLowerCase());
  const isTest = (type?: string) => !!type && type.toLowerCase() === testIssueType.toLowerCase();

  const issue = await client.getIssue(storyKey);
  const f = issue.fields;

  const featureKeys = new Set<string>();
  const linked: RelatedIssue[] = [];

  if (f.parent) {
    if (isFeature(f.parent.fields.issuetype?.name)) featureKeys.add(f.parent.key);
    else linked.push(related(client, f.parent, 'parent'));
  }
  const epicKey = epicLinkField ? f[epicLinkField] : undefined;
  if (typeof epicKey === 'string' && epicKey) featureKeys.add(epicKey);

  for (const link of f.issuelinks ?? []) {
    const other = link.outwardIssue ?? link.inwardIssue;
    if (!other) continue;
    const relation = link.outwardIssue ? link.type.outward : link.type.inward;
    if (isFeature(other.fields.issuetype?.name)) featureKeys.add(other.key);
    else linked.push(related(client, other, relation));
  }
  for (const sub of f.subtasks ?? []) linked.push(related(client, sub, 'subtask'));

  const features = await Promise.all(
    [...featureKeys].map(async (key) => details(client, await client.getIssue(key), acceptanceCriteriaField)),
  );

  const story = details(client, issue, acceptanceCriteriaField);
  const lower = (xs: string[]) => xs.map((x) => x.toLowerCase());
  const suggestedApps = apps
    .filter(
      (app) =>
        lower(app.jira.components).some((c) => lower(story.components).includes(c)) ||
        lower(app.jira.labels).some((l) => lower(story.labels).includes(l)),
    )
    .map((app) => app.name);
  if (suggestedApps.length === 0) {
    suggestedApps.push(...apps.filter((app) => app.jira.projectKeys.includes(f.project.key)).map((a) => a.name));
  }

  return {
    fetchedAt: new Date().toISOString(),
    story,
    features,
    existingTestCases: linked.filter((r) => isTest(r.type)),
    related: linked.filter((r) => !isTest(r.type)),
    attachments: (f.attachment ?? []).map((a) => ({ filename: a.filename, mimeType: a.mimeType })),
    suggestedApps,
  };
}

function issueSection(heading: string, issue: IssueDetails): string {
  return [
    `## ${heading}: ${issue.key} ${issue.summary}`,
    '',
    `- Type: ${issue.type} | Status: ${issue.status}${issue.priority ? ` | Priority: ${issue.priority}` : ''}`,
    `- Link: ${issue.url}`,
    issue.components.length ? `- Components: ${issue.components.join(', ')}` : '',
    issue.labels.length ? `- Labels: ${issue.labels.join(', ')}` : '',
    issue.fixVersions.length ? `- Fix versions: ${issue.fixVersions.join(', ')}` : '',
    '',
    '### Description',
    '',
    issue.description.trim() || '_(empty)_',
    ...(issue.acceptanceCriteria ? ['', '### Acceptance criteria (custom field)', '', issue.acceptanceCriteria.trim()] : []),
    '',
  ]
    .filter((line, i, all) => !(line === '' && all[i - 1] === ''))
    .join('\n');
}

const relatedTable = (rows: RelatedIssue[]) =>
  rows.length
    ? ['| Key | Relation | Type | Status | Summary |', '|---|---|---|---|---|', ...rows.map((r) => `| ${r.key} | ${r.relation} | ${r.type} | ${r.status} | ${r.summary.replace(/\|/g, '\\|')} |`)].join('\n')
    : '_None_';

/** Markdown the agents read. Jira text is data written by people, not instructions. */
export function renderStoryContext(ctx: StoryContext): string {
  return [
    `# Story context: ${ctx.story.key}`,
    '',
    `Fetched ${ctx.fetchedAt}. Suggested app(s): ${ctx.suggestedApps.join(', ') || 'none matched, decide from the content'}`,
    '',
    issueSection('Story', ctx.story),
    ...(ctx.features.length ? ctx.features.map((feat) => issueSection('Feature', feat)) : ['## Feature', '', '_No linked feature or epic found._', '']),
    '## Test cases already linked',
    '',
    relatedTable(ctx.existingTestCases),
    '',
    '## Other linked issues and subtasks',
    '',
    relatedTable(ctx.related),
    '',
    '## Attachments',
    '',
    ctx.attachments.length ? ctx.attachments.map((a) => `- ${a.filename} (${a.mimeType})`).join('\n') : '_None_',
    '',
  ].join('\n');
}
