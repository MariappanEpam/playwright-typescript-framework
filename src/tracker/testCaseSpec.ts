import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { findApp } from '@config/apps.config';
import { projectRoot } from '@core/config/env';
import { KEY_PATTERN, resolveKey } from './connections';

const issueKey = z.string().regex(KEY_PATTERN, 'must be a story / test case key like CRB-123 or AB-1234');

export const testCaseSchema = z.object({
  /** Local id, stable across edits: TC-01, TC-02 ... */
  id: z.string().regex(/^TC-\d{2,}$/),
  /** Filled in by `npm run story:sync` when the test case is created in the tracker (Jira or Azure DevOps). Never invent one. */
  trackerKey: issueKey.optional(),
  title: z.string().min(5).max(200),
  objective: z.string().min(1),
  type: z.enum(['UI', 'API']),
  level: z.enum(['smoke', 'regression', 'edge', 'negative']),
  priority: z.enum(['Highest', 'High', 'Medium', 'Low']),
  /** Acceptance criteria ids from analysis.md that this case covers, e.g. ["AC-1"]. */
  covers: z.array(z.string()).min(1),
  preconditions: z.array(z.string()).default([]),
  steps: z.array(z.object({ action: z.string().min(1), expected: z.string().min(1) })).min(1),
  testData: z.record(z.string(), z.unknown()).optional(),
  automation: z.object({
    status: z.enum(['planned', 'automated', 'manual']),
    app: z.string(),
    /** Repo-relative spec path, e.g. tests/portal/ui/crb-123-reset-password.spec.ts */
    specFile: z.string().optional(),
    /** Why a case stays manual. */
    reason: z.string().optional(),
  }),
});

export const testCaseFileSchema = z.object({
  storyKey: issueKey,
  storySummary: z.string(),
  featureKeys: z.array(issueKey).default([]),
  app: z.string(),
  scope: z.array(z.enum(['UI', 'API'])).min(1),
  testCases: z.array(testCaseSchema).min(1),
});

export type TestCase = z.infer<typeof testCaseSchema>;
export type TestCaseFile = z.infer<typeof testCaseFileSchema>;

export function storyDir(storyKey: string): string {
  return path.join(projectRoot, 'test-cases', storyKey.toUpperCase());
}

export function testCaseFilePath(storyKey: string): string {
  return path.join(storyDir(storyKey), 'test-cases.json');
}

export function readTestCaseFile(storyKey: string): TestCaseFile {
  const file = testCaseFilePath(storyKey);
  if (!fs.existsSync(file)) throw new Error(`${path.relative(projectRoot, file)} does not exist`);
  const result = testCaseFileSchema.safeParse(JSON.parse(fs.readFileSync(file, 'utf8')));
  if (!result.success) {
    const issues = result.error.issues.map((i) => `  - ${i.path.join('.') || '(root)'}: ${i.message}`).join('\n');
    throw new Error(`${path.relative(projectRoot, file)} is invalid:\n${issues}`);
  }
  return result.data;
}

export function writeTestCaseFile(spec: TestCaseFile): void {
  fs.writeFileSync(testCaseFilePath(spec.storyKey), `${JSON.stringify(spec, null, 2)}\n`);
}

/** Checks the schema cannot express. Returns a list of problems; empty means valid. */
export function checkTestCaseFile(spec: TestCaseFile, storyKey: string): string[] {
  const problems: string[] = [];
  if (spec.storyKey !== storyKey.toUpperCase()) problems.push(`storyKey is ${spec.storyKey}, expected ${storyKey.toUpperCase()}`);

  // The story's board must be the one the app is configured for, or test cases land on the wrong board.
  try {
    const { connection } = resolveKey(spec.storyKey);
    const expected = findApp(spec.app).tracker.connection;
    if (connection.name !== expected) {
      problems.push(`${spec.storyKey} is on tracker "${connection.name}" but app ${spec.app} uses "${expected}" (config/apps.config.ts)`);
    }
  } catch (error) {
    problems.push(error instanceof Error ? error.message : String(error));
  }

  const ids = spec.testCases.map((t) => t.id);
  const dupes = ids.filter((id, i) => ids.indexOf(id) !== i);
  if (dupes.length) problems.push(`duplicate ids: ${[...new Set(dupes)].join(', ')}`);

  for (const tc of spec.testCases) {
    if (tc.automation.status === 'manual' && !tc.automation.reason) problems.push(`${tc.id}: manual cases need automation.reason`);
    if (tc.automation.status !== 'automated') continue;
    if (!tc.automation.specFile) {
      problems.push(`${tc.id}: automated but automation.specFile is missing`);
      continue;
    }
    const specPath = path.join(projectRoot, tc.automation.specFile);
    if (!fs.existsSync(specPath)) {
      problems.push(`${tc.id}: spec file ${tc.automation.specFile} not found`);
      continue;
    }
    const source = fs.readFileSync(specPath, 'utf8');
    if (tc.trackerKey && !source.includes(`testCase: '${tc.trackerKey}'`)) {
      problems.push(`${tc.id}: ${tc.automation.specFile} has no test tagged with trace({ ..., testCase: '${tc.trackerKey}' })`);
    }
  }
  return problems;
}
