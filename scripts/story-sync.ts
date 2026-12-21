/**
 * npm run story:validate -- CRB-123            check test-cases/CRB-123/test-cases.json, no tracker calls
 * npm run story:sync     -- CRB-123 --dry-run  show what would be created and linked
 * npm run story:sync     -- CRB-123            create missing test cases in the story's tracker and link them
 * npm run story:sync     -- CRB-123 --update --comment
 *                                              also refresh existing test cases and post a coverage comment on the story
 *
 * The tracker (Jira or Azure DevOps) follows from the key; see config/trackers.config.ts.
 */
import { resolveKey } from '@tracker/connections';
import { connectorFor } from '@tracker/connectors';
import { checkTestCaseFile, readTestCaseFile } from '@tracker/testCaseSpec';
import { parseArgs, run } from './cli';

run(async () => {
  const { positional, option, flag } = parseArgs();
  if (!positional[0]) {
    console.error('Usage: npm run story:sync -- <STORY-KEY> [--tracker=<connection>] [--validate-only] [--dry-run] [--update] [--comment]');
    process.exit(2);
  }
  const { key, connection } = resolveKey(positional[0], option('tracker'));

  const spec = readTestCaseFile(key);
  const problems = checkTestCaseFile(spec, key);
  if (problems.length) {
    console.error(`test-cases/${key}/test-cases.json has problems:\n${problems.map((p) => `  - ${p}`).join('\n')}`);
    process.exit(1);
  }
  console.log(`Valid: ${spec.testCases.length} test case(s) for ${spec.storyKey} (${spec.app}, ${spec.scope.join('+')}, tracker ${connection.name})`);
  if (flag('validate-only')) return;

  const connector = connectorFor(connection);
  const dryRun = flag('dry-run');
  const results = await connector.syncTestCases(spec, { dryRun, update: flag('update') });
  console.table(results);

  if (flag('comment')) {
    const comment = connector.renderCoverageComment(spec);
    if (dryRun) console.log(`Would comment on ${spec.storyKey}:\n${comment}`);
    else {
      await connector.addStoryComment(spec.storyKey, comment);
      console.log(`Commented on ${connector.browseUrl(spec.storyKey)}`);
    }
  }
});
