/**
 * npm run tracker:check                               every connection, each with the first project its apps list
 * npm run tracker:check -- --tracker=jira --project=CRB
 * npm run tracker:check -- --tracker=azure-devops --project="CRB Platform"
 *
 * Shows which apps use which board, then for each connection checks credentials and that the
 * configured test case type, link type (and Azure DevOps test suite) exist, so the first real
 * sync does not fail halfway. Connections without a URL set are reported as not configured.
 */
import { apps } from '@config/apps.config';
import { findTracker, trackers } from '@config/trackers.config';
import { optionalEnv } from '@core/config/env';
import { validateTrackerConfig } from '@tracker/connections';
import { connectorFor } from '@tracker/connectors';
import { parseArgs, run } from './cli';

run(async () => {
  const { option } = parseArgs();
  validateTrackerConfig();
  const name = option('tracker');
  const selected = name ? [findTracker(name)] : trackers;
  if (option('project') && !name) throw new Error('--project needs --tracker=<connection>: a project belongs to one board');

  console.log('Apps and their boards:');
  for (const app of apps) console.log(`  ${app.name.padEnd(20)} ${app.tracker.connection} (projects: ${app.tracker.projects.join(', ') || '-'})`);

  let ok = true;
  for (const connection of selected) {
    const urlVar = `${connection.envPrefix}_${connection.type === 'jira' ? 'BASE_URL' : 'ORG_URL'}`;
    const users = apps.filter((a) => a.tracker.connection === connection.name).map((a) => a.name);
    console.log(`\n[${connection.name}] ${connection.type}, env prefix ${connection.envPrefix}${connection.keyPrefix ? `, keys ${connection.keyPrefix}-<id>` : ''}; apps: ${users.join(', ') || 'none'}`);
    if (!optionalEnv(urlVar)) {
      console.log(`  not configured: ${urlVar} is not set${users.length ? ` (needed for ${users.join(', ')})` : ''}`);
      if (name) ok = false;
      continue;
    }
    try {
      // Without --project, check the first project an app on this board lists.
      const appProject = apps.find((a) => a.tracker.connection === connection.name && a.tracker.projects.length)?.tracker.projects[0];
      const result = await connectorFor(connection).check(option('project'), appProject);
      for (const line of result.lines) console.log(`  ${line}`);
      ok &&= result.ok;
    } catch (error) {
      ok = false;
      console.log(`  ERROR ${error instanceof Error ? error.message : error}`);
    }
  }
  process.exit(ok ? 0 : 1);
});
