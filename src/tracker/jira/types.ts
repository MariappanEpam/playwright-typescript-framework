/** The parts of the Jira REST API v2 responses this repo uses. v2 works on both Server/DC and Cloud. */

export interface JiraNamed {
  name: string;
}

export interface JiraIssueRef {
  id: string;
  key: string;
  fields: {
    summary: string;
    status?: JiraNamed;
    issuetype?: JiraNamed;
    priority?: JiraNamed;
  };
}

export interface JiraIssueLink {
  id: string;
  type: { name: string; inward: string; outward: string };
  inwardIssue?: JiraIssueRef;
  outwardIssue?: JiraIssueRef;
}

export interface JiraIssue {
  id: string;
  key: string;
  fields: {
    summary: string;
    description?: string | null;
    issuetype: JiraNamed;
    status: JiraNamed;
    priority?: JiraNamed | null;
    project: { key: string; name: string };
    labels?: string[];
    components?: JiraNamed[];
    fixVersions?: JiraNamed[];
    parent?: JiraIssueRef;
    subtasks?: JiraIssueRef[];
    issuelinks?: JiraIssueLink[];
    attachment?: Array<{ filename: string; mimeType: string; size: number; content: string }>;
    [customField: string]: unknown;
  };
}

export interface JiraLinkType {
  id: string;
  name: string;
  inward: string;
  outward: string;
}
