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

export const list = (value: string | undefined, fallback: string) =>
  (value ?? fallback).split(/[,;]/).map((s) => s.trim()).filter(Boolean);

/** Reads <prefix>_BASE_URL, <prefix>_PAT ... (prefix JIRA by default: JIRA_BASE_URL, JIRA_PAT ...). */
export function loadJiraSettings(prefix = 'JIRA'): JiraSettings {
  const env = (name: string) => optionalEnv(`${prefix}_${name}`);
  // Not set: a PAT means Server/DC, an API token without a PAT means Cloud.
  const deployment = (env('DEPLOYMENT') ?? (!env('PAT') && env('API_TOKEN') ? 'cloud' : 'server')).toLowerCase();
  if (deployment !== 'server' && deployment !== 'cloud') {
    throw new Error(`${prefix}_DEPLOYMENT must be "server" or "cloud", got "${deployment}"`);
  }

  // Cloud signs in with the account email; <prefix>_USER is accepted too.
  const cloudUser = () => {
    const user = env('EMAIL') ?? env('USER');
    if (!user) throw new Error(`Set ${prefix}_EMAIL (the Atlassian account email) for Jira Cloud. See .env.example`);
    return user;
  };
  const authHeader =
    deployment === 'cloud'
      ? `Basic ${Buffer.from(`${cloudUser()}:${requiredEnv(`${prefix}_API_TOKEN`)}`).toString('base64')}`
      : `Bearer ${requiredEnv(`${prefix}_PAT`)}`;

  return {
    baseUrl: requiredEnv(`${prefix}_BASE_URL`).replace(/\/+$/, ''),
    deployment,
    authHeader,
    testIssueType: env('TEST_ISSUE_TYPE') ?? 'Test',
    testProject: env('TEST_PROJECT'),
    testLinkType: env('TEST_LINK_TYPE') ?? 'Relates',
    testLabels: list(env('TEST_LABELS'), 'automation,crb-agentic'),
    featureIssueTypes: list(env('FEATURE_ISSUE_TYPES'), 'Feature,Epic'),
    epicLinkField: env('EPIC_LINK_FIELD'),
    acceptanceCriteriaField: env('ACCEPTANCE_CRITERIA_FIELD'),
  };
}
