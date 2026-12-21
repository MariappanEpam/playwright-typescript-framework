import { apps } from '@config/apps.config';
import { findTracker, trackers, type TrackerConnection } from '@config/trackers.config';
import { optionalEnv } from '@core/config/env';

/** Story and test case keys used in this repo: CRB-123 (Jira) or AB-1234 (Azure DevOps work item 1234). */
export const KEY_PATTERN = /^[A-Z][A-Z0-9_]+-\d+$/;

const keyPrefixOf = (key: string) => key.slice(0, key.lastIndexOf('-'));
const projectsOn = (connection: TrackerConnection) =>
  apps.filter((a) => a.tracker.connection === connection.name).flatMap((a) => a.tracker.projects.map((p) => p.toUpperCase()));

/** Config mistakes that would send a story to the wrong board. Thrown before any tracker call. */
export function validateTrackerConfig(): void {
  const problems: string[] = [];
  const names = trackers.map((t) => t.name);
  const dupes = names.filter((n, i) => names.indexOf(n) !== i);
  if (dupes.length) problems.push(`duplicate connection names: ${[...new Set(dupes)].join(', ')}`);

  const jiraProjects = trackers.filter((t) => t.type === 'jira').flatMap(projectsOn);
  const keyPrefixes: string[] = [];
  for (const t of trackers) {
    if (!/^[A-Z][A-Z0-9_]*$/.test(t.envPrefix)) problems.push(`${t.name}: envPrefix "${t.envPrefix}" must be UPPER_SNAKE_CASE`);
    if (t.type !== 'azure-devops') continue;
    if (!t.keyPrefix || !/^[A-Z][A-Z0-9_]+$/.test(t.keyPrefix)) {
      problems.push(`${t.name}: azure-devops connections need a keyPrefix of 2+ capitals, e.g. "AB"`);
      continue;
    }
    if (keyPrefixes.includes(t.keyPrefix)) problems.push(`${t.name}: keyPrefix "${t.keyPrefix}" is used by another connection`);
    if (jiraProjects.includes(t.keyPrefix)) problems.push(`${t.name}: keyPrefix "${t.keyPrefix}" is also a Jira project key of an app`);
    keyPrefixes.push(t.keyPrefix);
  }
  for (const app of apps) {
    if (!names.includes(app.tracker.connection)) problems.push(`app ${app.name}: tracker.connection "${app.tracker.connection}" is not defined`);
  }
  if (problems.length) throw new Error(`config/trackers.config.ts / apps.config.ts:\n${problems.map((p) => `  - ${p}`).join('\n')}`);
}

export interface ResolvedKey {
  /** Canonical key: CRB-123, or AB-1234 for an Azure DevOps work item. */
  key: string;
  connection: TrackerConnection;
}

/**
 * Turns what the user typed into a canonical key and the connection that holds it.
 * Accepts CRB-123, AB-1234, AB#1234, and a bare work item id 1234 when only one Azure DevOps
 * connection exists (or with trackerName).
 */
export function resolveKey(input: string, trackerName?: string): ResolvedKey {
  validateTrackerConfig();
  const raw = input.trim().toUpperCase().replace('#', '-');
  const explicit = trackerName ? findTracker(trackerName) : undefined;

  if (/^\d+$/.test(raw)) {
    const candidates = explicit ? [explicit] : trackers.filter((t) => t.type === 'azure-devops');
    if (candidates.length !== 1 || candidates[0].type !== 'azure-devops') {
      throw new Error(`"${input}" is a bare work item id. Write it with the connection's key prefix (${trackers.filter((t) => t.keyPrefix).map((t) => `${t.keyPrefix}-${raw}`).join(' or ')}) or pass --tracker=<azure-devops connection>.`);
    }
    return { key: `${candidates[0].keyPrefix}-${raw}`, connection: candidates[0] };
  }
  if (!KEY_PATTERN.test(raw)) throw new Error(`"${input}" is not a story key like CRB-123 or AB-1234`);

  const prefix = keyPrefixOf(raw);
  const ado = trackers.find((t) => t.type === 'azure-devops' && t.keyPrefix === prefix);
  if (explicit) {
    if (explicit.type === 'azure-devops' && explicit.keyPrefix !== prefix) {
      throw new Error(`${raw} does not use the key prefix ${explicit.keyPrefix} of tracker ${explicit.name}`);
    }
    if (explicit.type === 'jira' && ado) throw new Error(`${raw} uses the key prefix of Azure DevOps connection ${ado.name}, not Jira`);
    return { key: raw, connection: explicit };
  }
  if (ado) return { key: raw, connection: ado };

  const jira = trackers.filter((t) => t.type === 'jira');
  const byProject = jira.filter((t) => projectsOn(t).includes(prefix));
  if (byProject.length === 1) return { key: raw, connection: byProject[0] };
  if (byProject.length === 0 && jira.length === 1) return { key: raw, connection: jira[0] };
  throw new Error(
    byProject.length
      ? `Project ${prefix} is listed by apps on several Jira connections (${byProject.map((t) => t.name).join(', ')}). Pass --tracker=<name>.`
      : `No app lists Jira project ${prefix} and there are several Jira connections. Add ${prefix} to an app's tracker.projects or pass --tracker=<name>.`,
  );
}

/** The numeric Azure DevOps work item id of AB-1234. */
export const workItemId = (key: string) => Number(key.slice(key.lastIndexOf('-') + 1));

/**
 * Browse link for a key, for report annotations. Needs only the tracker's base URL, no credentials;
 * returns undefined when the URL is not set or the key does not resolve.
 */
export function browseUrlFor(key: string): string | undefined {
  try {
    const { connection } = resolveKey(key);
    if (connection.type === 'jira') {
      const base = optionalEnv(`${connection.envPrefix}_BASE_URL`)?.replace(/\/+$/, '');
      return base ? `${base}/browse/${key}` : undefined;
    }
    const org = optionalEnv(`${connection.envPrefix}_ORG_URL`)?.replace(/\/+$/, '');
    return org ? `${org}/_workitems/edit/${workItemId(key)}` : undefined;
  } catch {
    return undefined;
  }
}

/** Apps on this connection that match the story's components / area path, labels / tags, or project. */
export function suggestApps(connection: TrackerConnection, story: { project: string; components: string[]; labels: string[] }): string[] {
  const lower = (xs: string[]) => xs.map((x) => x.toLowerCase());
  const storyComponents = lower(story.components);
  const storyLabels = lower(story.labels);
  const onTracker = apps.filter((a) => a.tracker.connection === connection.name);

  // An Azure DevOps area path matches itself and everything below it.
  const componentMatch = (c: string) => storyComponents.some((s) => s === c || s.startsWith(`${c}\\`));
  const matched = onTracker.filter(
    (a) => lower(a.tracker.components).some(componentMatch) || lower(a.tracker.labels).some((l) => storyLabels.includes(l)),
  );
  const result = matched.length ? matched : onTracker.filter((a) => lower(a.tracker.projects).includes(story.project.toLowerCase()));
  return result.map((a) => a.name);
}
