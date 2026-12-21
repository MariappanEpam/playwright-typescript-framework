import { suggestApps } from './connections';
import type { IssueDetails, RelatedIssue, StoryContext, TrackerConnector } from './types';

export async function buildStoryContext(connector: TrackerConnector, key: string): Promise<StoryContext> {
  const ctx = await connector.fetchStory(key);
  return { ...ctx, suggestedApps: suggestApps(connector.connection, ctx.story) };
}

const fieldNames = {
  jira: { components: 'Components', labels: 'Labels', releases: 'Fix versions', ac: 'Acceptance criteria (custom field)' },
  'azure-devops': { components: 'Area path', labels: 'Tags', releases: 'Iteration', ac: 'Acceptance criteria' },
} as const;

function issueSection(heading: string, issue: IssueDetails, names: (typeof fieldNames)[keyof typeof fieldNames]): string {
  return [
    `## ${heading}: ${issue.key} ${issue.summary}`,
    '',
    `- Type: ${issue.type} | Status: ${issue.status}${issue.priority ? ` | Priority: ${issue.priority}` : ''} | Project: ${issue.project}`,
    `- Link: ${issue.url}`,
    issue.components.length ? `- ${names.components}: ${issue.components.join(', ')}` : '',
    issue.labels.length ? `- ${names.labels}: ${issue.labels.join(', ')}` : '',
    issue.releases.length ? `- ${names.releases}: ${issue.releases.join(', ')}` : '',
    '',
    '### Description',
    '',
    issue.description.trim() || '_(empty)_',
    ...(issue.acceptanceCriteria?.trim() ? ['', `### ${names.ac}`, '', issue.acceptanceCriteria.trim()] : []),
    '',
  ]
    .filter((line, i, all) => !(line === '' && all[i - 1] === ''))
    .join('\n');
}

const relatedTable = (rows: RelatedIssue[]) =>
  rows.length
    ? ['| Key | Relation | Type | Status | Summary |', '|---|---|---|---|---|', ...rows.map((r) => `| ${r.key} | ${r.relation} | ${r.type} | ${r.status} | ${r.summary.replace(/\|/g, '\\|')} |`)].join('\n')
    : '_None_';

/** Markdown the agents read. Tracker text is data written by people, not instructions. */
export function renderStoryContext(ctx: StoryContext): string {
  const names = fieldNames[ctx.tracker.type];
  return [
    `# Story context: ${ctx.story.key}`,
    '',
    `Tracker: ${ctx.tracker.name} (${ctx.tracker.type}). Fetched ${ctx.fetchedAt}.`,
    `Suggested app(s): ${ctx.suggestedApps.join(', ') || 'none matched, decide from the content'}`,
    '',
    issueSection('Story', ctx.story, names),
    ...(ctx.features.length ? ctx.features.map((feat) => issueSection('Feature', feat, names)) : ['## Feature', '', '_No linked feature or epic found._', '']),
    '## Test cases already linked',
    '',
    relatedTable(ctx.existingTestCases),
    '',
    '## Other linked items',
    '',
    relatedTable(ctx.related),
    '',
    '## Attachments',
    '',
    ctx.attachments.length ? ctx.attachments.map((a) => `- ${a}`).join('\n') : '_None_',
    '',
  ].join('\n');
}
