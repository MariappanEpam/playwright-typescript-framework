/**
 * npm run jira:check -- [PROJECT-KEY]
 *
 * Verifies credentials and that the configured test issue type and link type exist,
 * so the first real sync does not fail halfway.
 */
import { JiraClient } from '@jira/JiraClient';

async function main() {
  const client = JiraClient.fromEnv();
  const { testIssueType, testLinkType, testProject, deployment, baseUrl } = client.settings;
  let ok = true;

  const info = await client.serverInfo();
  const me = await client.myself();
  console.log(`Connected to ${baseUrl} (${deployment}, Jira ${info.version}) as ${me.displayName}`);

  const linkTypes = await client.linkTypes();
  const link = linkTypes.find((t) => t.name === testLinkType);
  if (link) console.log(`Link type   "${testLinkType}": <test case> ${link.outward} <story>`);
  else {
    ok = false;
    console.error(`Link type   "${testLinkType}" not found. Available: ${linkTypes.map((t) => t.name).join(', ')}`);
  }

  const project = process.argv[2]?.toUpperCase() ?? testProject;
  if (project) {
    const types = await client.issueTypesForProject(project);
    if (types.includes(testIssueType)) console.log(`Issue type  "${testIssueType}" exists in ${project}`);
    else {
      ok = false;
      console.error(`Issue type  "${testIssueType}" not in ${project}. Available: ${types.join(', ')}`);
    }
  } else {
    console.log('Pass a project key (npm run jira:check -- CRB) to also check the test issue type.');
  }
  process.exit(ok ? 0 : 1);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
