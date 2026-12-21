import type { TestDetails } from '@playwright/test';
import { browseUrlFor, KEY_PATTERN } from '@tracker/connections';

/**
 * Tags and annotations that tie an automated test to its story and test case, in Jira or Azure DevOps.
 *
 *   test('[CRB-456] User can reset password', trace({ story: 'CRB-123', testCase: 'CRB-456' }), async ({ page }) => { ... });
 *   test('[AB-5678] User can reset password', trace({ story: 'AB-1234', testCase: 'AB-5678' }), async ({ page }) => { ... });
 *
 * Produces tags @CRB-123 and @CRB-456 (run with `npx playwright test --grep "@CRB-123\b"`; the \b keeps CRB-12 from
 * matching CRB-123) and annotations linking to the tracker (when its URL is set) in the HTML/JSON reports.
 */
export function trace(refs: { story: string; testCase?: string; feature?: string; tags?: string[] }): TestDetails {
  const keys = [refs.story, refs.testCase, refs.feature].filter((k): k is string => Boolean(k));
  for (const key of keys) {
    if (!KEY_PATTERN.test(key)) throw new Error(`"${key}" is not a story / test case key like CRB-123 or AB-1234`);
  }
  const link = (key: string) => browseUrlFor(key) ?? key;

  const annotation: Array<{ type: string; description: string }> = [{ type: 'story', description: link(refs.story) }];
  if (refs.testCase) annotation.push({ type: 'test case', description: link(refs.testCase) });
  if (refs.feature) annotation.push({ type: 'feature', description: link(refs.feature) });

  return {
    tag: [...keys.map((k) => `@${k}`), ...(refs.tags ?? []).map((t) => (t.startsWith('@') ? t : `@${t}`))],
    annotation,
  };
}
