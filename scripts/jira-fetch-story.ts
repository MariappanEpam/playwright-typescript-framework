/**
 * npm run jira:story -- CRB-123
 *
 * Reads the story and the feature(s)/epic it belongs to from Jira and writes
 *   test-cases/CRB-123/story-context.json  (raw, gitignored)
 *   test-cases/CRB-123/story-context.md    (what the agents read)
 */
import fs from 'node:fs';
import path from 'node:path';
import { projectRoot } from '@core/config/env';
import { JiraClient } from '@jira/JiraClient';
import { buildStoryContext, renderStoryContext } from '@jira/storyContext';
import { storyDir } from '@jira/testCaseSpec';

async function main() {
  const key = process.argv[2]?.toUpperCase();
  if (!key || !/^[A-Z][A-Z0-9_]+-\d+$/.test(key)) {
    console.error('Usage: npm run jira:story -- <STORY-KEY>');
    process.exit(2);
  }

  const ctx = await buildStoryContext(JiraClient.fromEnv(), key);
  const dir = storyDir(key);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'story-context.json'), `${JSON.stringify(ctx, null, 2)}\n`);
  fs.writeFileSync(path.join(dir, 'story-context.md'), renderStoryContext(ctx));

  console.log(`Story     ${ctx.story.key} [${ctx.story.type}, ${ctx.story.status}] ${ctx.story.summary}`);
  console.log(`Features  ${ctx.features.map((f) => `${f.key} ${f.summary}`).join('; ') || 'none found'}`);
  console.log(`Tests     ${ctx.existingTestCases.length} already linked`);
  console.log(`Apps      ${ctx.suggestedApps.join(', ') || 'no match in config/apps.config.ts'}`);
  console.log(`Wrote     ${path.relative(projectRoot, path.join(dir, 'story-context.md'))}`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
