import type { TrackerConnection, TrackerType } from '@config/trackers.config';
import type { TestCaseFile } from './testCaseSpec';

/** A story, feature or epic, the same shape for every tracker. */
export interface IssueDetails {
  key: string;
  url: string;
  type: string;
  status: string;
  priority?: string;
  summary: string;
  /** Plain text. Azure DevOps HTML is converted. */
  description: string;
  acceptanceCriteria?: string;
  /** Jira project key or Azure DevOps team project. */
  project: string;
  /** Jira labels or Azure DevOps tags. */
  labels: string[];
  /** Jira components or the Azure DevOps area path. */
  components: string[];
  /** Jira fix versions or the Azure DevOps iteration path. */
  releases: string[];
}

export interface RelatedIssue {
  key: string;
  url: string;
  type: string;
  status: string;
  summary: string;
  /** How it relates to the story, e.g. "is blocked by", "parent", "related", "subtask". */
  relation: string;
}

export interface StoryContext {
  tracker: { name: string; type: TrackerType };
  fetchedAt: string;
  story: IssueDetails;
  /** Features/epics the story belongs to, with full text. */
  features: IssueDetails[];
  /** Test cases already linked to the story: reuse or update these, do not duplicate them. */
  existingTestCases: RelatedIssue[];
  /** Every other linked item, for context only. */
  related: RelatedIssue[];
  attachments: string[];
  /** Apps from config/apps.config.ts on this tracker whose components, labels or project match the story. */
  suggestedApps: string[];
}

export interface SyncOptions {
  /** Print what would happen; change nothing in the tracker or on disk. */
  dryRun: boolean;
  /** Also rewrite the content of test cases that already have a trackerKey. */
  update: boolean;
}

export interface SyncResult {
  id: string;
  trackerKey?: string;
  action: 'created' | 'updated' | 'unchanged' | 'would create' | 'would update';
  linked: 'linked' | 'already linked' | 'would link';
  /** Azure DevOps with a test plan and suite configured. */
  suite?: 'added' | 'already in suite' | 'would add';
}

export interface CheckResult {
  ok: boolean;
  lines: string[];
}

/**
 * What the workflow needs from a project management board. One implementation per tracker type;
 * scripts get the right one from connectorFor() and never talk to a tracker API directly.
 */
export interface TrackerConnector {
  readonly connection: TrackerConnection;
  browseUrl(key: string): string;
  /** The story, its feature(s)/epic, linked test cases, other links and attachments. */
  fetchStory(key: string): Promise<Omit<StoryContext, 'suggestedApps'>>;
  /** Create missing test cases, link them to the story, optionally refresh existing ones. Saves keys into the spec as it goes. */
  syncTestCases(spec: TestCaseFile, options: SyncOptions): Promise<SyncResult[]>;
  /** Coverage table posted on the story, in the tracker's own markup. */
  renderCoverageComment(spec: TestCaseFile): string;
  addStoryComment(storyKey: string, body: string): Promise<void>;
  /**
   * Credentials, permissions and the configured test type / link type / suite.
   * Project checked: project, else the configured test project, else fallbackProject.
   */
  check(project?: string, fallbackProject?: string): Promise<CheckResult>;
}
