/**
 * npm run jira:validate -- CRB-123            check test-cases/CRB-123/test-cases.json, no Jira calls
 * npm run jira:sync     -- CRB-123 --dry-run  show what would be created and linked
 * npm run jira:sync     -- CRB-123            create missing test cases and link them to the story
 * npm run jira:sync     -- CRB-123 --update --comment
 *                                             also refresh existing test cases and post a coverage comment on the story
 */
import { JiraClient } from '@jira/JiraClient';
import { checkTestCaseFile, readTestCaseFile } from '@jira/testCaseSpec';
import { renderStoryComment, syncTestCases } from '@jira/testCaseSync';

async function main() {
  const args = process.argv.slice(2);
  const key = args.find((a) => !a.startsWith('--'))?.toUpperCase();
  const flag = (name: string) => args.includes(`--${name}`);
  if (!key) {
    console.error('Usage: npm run jira:sync -- <STORY-KEY> [--validate-only] [--dry-run] [--update] [--comment]');
    process.exit(2);
  }

  const spec = readTestCaseFile(key);
  const problems = checkTestCaseFile(spec, key);
  if (problems.length) {
    console.error(`test-cases/${key}/test-cases.json has problems:\n${problems.map((p) => `  - ${p}`).join('\n')}`);
    process.exit(1);
  }
  console.log(`Valid: ${spec.testCases.length} test case(s) for ${spec.storyKey} (${spec.app}, ${spec.scope.join('+')})`);
  if (flag('validate-only')) return;

  const client = JiraClient.fromEnv();
  const dryRun = flag('dry-run');
  const results = await syncTestCases(client, spec, { dryRun, update: flag('update') });
  console.table(results);

  if (flag('comment')) {
    if (dryRun) console.log(`Would comment on ${spec.storyKey}:\n${renderStoryComment(spec, client)}`);
    else {
      await client.addComment(spec.storyKey, renderStoryComment(spec, client));
      console.log(`Commented on ${client.browseUrl(spec.storyKey)}`);
    }
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
