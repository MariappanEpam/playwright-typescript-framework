import { optionalEnv, requiredEnv } from '@core/config/env';

export interface JiraSettings {
  baseUrl: string;
  deployment: 'server' | 'cloud';
  authHeader: string;
  testIssueType: string;
  testProject?: string;
  testLinkType: string;
  testLabels: string[];
  featureIssueTypes: string[];
  epicLinkField?: string;
  acceptanceCriteriaField?: string;
}

const list = (value: string | undefined, fallback: string) =>
  (value ?? fallback).split(',').map((s) => s.trim()).filter(Boolean);

export function loadJiraSettings(): JiraSettings {
  const deployment = (optionalEnv('JIRA_DEPLOYMENT') ?? 'server').toLowerCase();
  if (deployment !== 'server' && deployment !== 'cloud') {
    throw new Error(`JIRA_DEPLOYMENT must be "server" or "cloud", got "${deployment}"`);
  }

  const authHeader =
    deployment === 'cloud'
      ? `Basic ${Buffer.from(`${requiredEnv('JIRA_EMAIL')}:${requiredEnv('JIRA_API_TOKEN')}`).toString('base64')}`
      : `Bearer ${requiredEnv('JIRA_PAT')}`;

  return {
    baseUrl: requiredEnv('JIRA_BASE_URL').replace(/\/+$/, ''),
    deployment,
    authHeader,
    testIssueType: optionalEnv('JIRA_TEST_ISSUE_TYPE') ?? 'Test',
    testProject: optionalEnv('JIRA_TEST_PROJECT'),
    testLinkType: optionalEnv('JIRA_TEST_LINK_TYPE') ?? 'Relates',
    testLabels: list(optionalEnv('JIRA_TEST_LABELS'), 'automation,crb-agentic'),
    featureIssueTypes: list(optionalEnv('JIRA_FEATURE_ISSUE_TYPES'), 'Feature,Epic'),
    epicLinkField: optionalEnv('JIRA_EPIC_LINK_FIELD'),
    acceptanceCriteriaField: optionalEnv('JIRA_ACCEPTANCE_CRITERIA_FIELD'),
  };
}
