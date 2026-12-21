/**
 * npm run story:fetch -- CRB-123                 Jira story
 * npm run story:fetch -- AB-1234                 Azure DevOps work item 1234 (AB = the connection's keyPrefix)
 * npm run story:fetch -- 1234 [--tracker=<name>] bare work item id
 *
 * Reads the story and the feature(s)/epic it belongs to from the app's tracker and writes
 *   test-cases/<KEY>/story-context.json  (raw, gitignored)
 *   test-cases/<KEY>/story-context.md    (what the agents read)
 */
import fs from 'node:fs';
import path from 'node:path';
import { projectRoot } from '@core/config/env';
import { resolveKey } from '@tracker/connections';
import { connectorFor } from '@tracker/connectors';
import { buildStoryContext, renderStoryContext } from '@tracker/storyContext';
import { storyDir } from '@tracker/testCaseSpec';
import { parseArgs, run } from './cli';

run(async () => {
  const { positional, option } = parseArgs();
  if (!positional[0]) {
    console.error('Usage: npm run story:fetch -- <STORY-KEY | work item id> [--tracker=<connection>]');
    process.exit(2);
  }

  const { key, connection } = resolveKey(positional[0], option('tracker'));
  const ctx = await buildStoryContext(connectorFor(connection), key);
  const dir = storyDir(key);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'story-context.json'), `${JSON.stringify(ctx, null, 2)}\n`);
  fs.writeFileSync(path.join(dir, 'story-context.md'), renderStoryContext(ctx));

  console.log(`Tracker   ${connection.name} (${connection.type})`);
  console.log(`Story     ${ctx.story.key} [${ctx.story.type}, ${ctx.story.status}] ${ctx.story.summary}`);
  console.log(`Features  ${ctx.features.map((f) => `${f.key} ${f.summary}`).join('; ') || 'none found'}`);
  console.log(`Tests     ${ctx.existingTestCases.length} already linked`);
  console.log(`Apps      ${ctx.suggestedApps.join(', ') || `no app on tracker ${connection.name} matched in config/apps.config.ts`}`);
  console.log(`Wrote     ${path.relative(projectRoot, path.join(dir, 'story-context.md'))}`);
});
