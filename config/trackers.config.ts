/**
 * Project management boards (trackers) the CRB apps keep their stories in.
 *
 * Each app in config/apps.config.ts names one connection under `tracker.connection`, so apps
 * in this repo can use different boards: some Jira, some Azure DevOps, or several instances
 * of either. URLs, credentials and settings of a connection come from environment variables
 * that start with its envPrefix (see .env.example); they are never written here.
 *
 * Story keys:
 * - Jira keys are used as they are (CRB-123). The project key picks the connection.
 * - Azure DevOps work items get the connection's keyPrefix: work item 1234 becomes AB-1234.
 *   That key is what folders, test titles, tags and --grep use. `npm run story:fetch -- 1234`
 *   and `AB#1234` are accepted too.
 */

export type TrackerType = 'jira' | 'azure-devops';

export interface TrackerConnection {
  /** Referenced by apps (tracker.connection) and by --tracker=<name> on the story scripts. */
  name: string;
  type: TrackerType;
  /**
   * Prefix of this connection's environment variables.
   * jira: <PREFIX>_BASE_URL, <PREFIX>_PAT ...   azure-devops: <PREFIX>_ORG_URL, <PREFIX>_PAT ...
   */
  envPrefix: string;
  /** azure-devops only: prefix that turns work item ids into keys, e.g. AB -> AB-1234. Must not be a Jira project key. */
  keyPrefix?: string;
}

export const trackers: TrackerConnection[] = [
  { name: 'jira', type: 'jira', envPrefix: 'JIRA' },
  { name: 'azure-devops', type: 'azure-devops', envPrefix: 'ADO', keyPrefix: 'AB' },
];

export function findTracker(name: string): TrackerConnection {
  const tracker = trackers.find((t) => t.name === name);
  if (!tracker) {
    throw new Error(`Unknown tracker connection "${name}". Defined in config/trackers.config.ts: ${trackers.map((t) => t.name).join(', ')}`);
  }
  return tracker;
}
