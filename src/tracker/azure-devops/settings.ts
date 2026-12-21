import { optionalEnv, requiredEnv } from '@core/config/env';
import { list } from '../jira/settings';

export interface AzureDevOpsSettings {
  /** https://dev.azure.com/<org>, or https://<server>/<collection> for Azure DevOps Server. */
  orgUrl: string;
  authHeader: string;
  /** 7.1 for Azure DevOps Services; 7.0 for Server 2022, 6.0 for Server 2020. */
  apiVersion: string;
  /** Team project test cases are created in. Empty = the story's project. */
  testProject?: string;
  testWorkItemType: string;
  /** Relation added on the test case pointing at the story. Default: "Tests" (the story then shows "Tested By"). */
  testLinkType: string;
  testTags: string[];
  featureWorkItemTypes: string[];
  acceptanceCriteriaField: string;
  /** Area / iteration for new test cases. Empty = the story's area path (same project only), default iteration. */
  areaPath?: string;
  iterationPath?: string;
  /** Optional Azure Test Plans suite that new test cases are added to. */
  testPlanId?: number;
  testSuiteId?: number;
}

/** Reads <prefix>_ORG_URL, <prefix>_PAT ... (prefix ADO by default). */
export function loadAzureDevOpsSettings(prefix = 'ADO'): AzureDevOpsSettings {
  const env = (name: string) => optionalEnv(`${prefix}_${name}`);

  // PAT for people and most pipelines; an Entra ID access token (e.g. from `az account get-access-token`) works too.
  const pat = env('PAT');
  const accessToken = env('ACCESS_TOKEN');
  if (!pat && !accessToken) {
    throw new Error(`Set ${prefix}_PAT (or ${prefix}_ACCESS_TOKEN) in .env for the Azure DevOps connection with prefix ${prefix}`);
  }
  const authHeader = pat ? `Basic ${Buffer.from(`:${pat}`).toString('base64')}` : `Bearer ${accessToken}`;

  const id = (name: string) => {
    const value = env(name);
    if (value === undefined) return undefined;
    if (!/^\d+$/.test(value)) throw new Error(`${prefix}_${name} must be a number, got "${value}"`);
    return Number(value);
  };
  const testPlanId = id('TEST_PLAN_ID');
  const testSuiteId = id('TEST_SUITE_ID');
  if ((testPlanId === undefined) !== (testSuiteId === undefined)) {
    throw new Error(`Set both ${prefix}_TEST_PLAN_ID and ${prefix}_TEST_SUITE_ID, or neither`);
  }

  return {
    orgUrl: requiredEnv(`${prefix}_ORG_URL`).replace(/\/+$/, ''),
    authHeader,
    apiVersion: env('API_VERSION') ?? '7.1',
    testProject: env('TEST_PROJECT'),
    testWorkItemType: env('TEST_WORK_ITEM_TYPE') ?? 'Test Case',
    testLinkType: env('TEST_LINK_TYPE') ?? 'Microsoft.VSTS.Common.TestedBy-Reverse',
    testTags: list(env('TEST_TAGS'), 'automation,crb-agentic'),
    featureWorkItemTypes: list(env('FEATURE_WORK_ITEM_TYPES'), 'Feature,Epic'),
    acceptanceCriteriaField: env('ACCEPTANCE_CRITERIA_FIELD') ?? 'Microsoft.VSTS.Common.AcceptanceCriteria',
    areaPath: env('AREA_PATH'),
    iterationPath: env('ITERATION_PATH'),
    testPlanId,
    testSuiteId,
  };
}
