import type { TestDetails } from '@playwright/test';
import { optionalEnv } from '@core/config/env';

const KEY = /^[A-Z][A-Z0-9_]+-\d+$/;

/**
 * Tags and annotations that tie an automated test to Jira.
 *
 *   test('[CRB-456] User can reset password', jira({ story: 'CRB-123', testCase: 'CRB-456' }), async ({ page }) => { ... });
 *
 * Produces tags @CRB-123 and @CRB-456 (run with `npx playwright test --grep "@CRB-123\b"`; the \b keeps CRB-12 from matching CRB-123)
 * and annotations with browse links that show up in the HTML/JSON reports.
 */
export function jira(refs: { story: string; testCase?: string; feature?: string; tags?: string[] }): TestDetails {
  const keys = [refs.story, refs.testCase, refs.feature].filter((k): k is string => Boolean(k));
  for (const key of keys) {
    if (!KEY.test(key)) throw new Error(`"${key}" is not a Jira issue key`);
  }
  const base = optionalEnv('JIRA_BASE_URL')?.replace(/\/+$/, '');
  const link = (key: string) => (base ? `${base}/browse/${key}` : key);

  const annotation: Array<{ type: string; description: string }> = [{ type: 'story', description: link(refs.story) }];
  if (refs.testCase) annotation.push({ type: 'test case', description: link(refs.testCase) });
  if (refs.feature) annotation.push({ type: 'feature', description: link(refs.feature) });

  return {
    tag: [...keys.map((k) => `@${k}`), ...(refs.tags ?? []).map((t) => (t.startsWith('@') ? t : `@${t}`))],
    annotation,
  };
}
