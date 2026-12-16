/**
 * Registry of CRB platform applications under test.
 *
 * Each entry produces Playwright projects `<name>-ui` and/or `<name>-api`
 * (see playwright.config.ts) and tells the agentic workflow which app a Jira
 * story belongs to, by matching the story's components and labels.
 *
 * Add an app with `npm run new:app -- <name>` or by hand. Environment values are
 * read from env/.env.<TEST_ENV> using the prefix (e.g. EXAMPLE_UI_BASE_URL).
 */
export interface AppDefinition {
  /** Folder name under src/apps and tests/. kebab-case. */
  name: string;
  displayName: string;
  /** Prefix for environment variables, e.g. EXAMPLE -> EXAMPLE_UI_BASE_URL. */
  envPrefix: string;
  /** Which kinds of suites this app has. */
  suites: Array<'ui' | 'api'>;
  /** Used by the story analyst to map a Jira story to this app. */
  jira: {
    projectKeys: string[];
    components: string[];
    labels: string[];
  };
}

export const apps: AppDefinition[] = [
  {
    name: 'example',
    displayName: 'Example CRB application (template, replace with a real app)',
    envPrefix: 'EXAMPLE',
    suites: ['ui', 'api'],
    jira: {
      projectKeys: ['CRB'],
      components: ['Example'],
      labels: ['example-app'],
    },
  },
  // <new-app-marker> do not remove: scripts/new-app.ts inserts new apps above this line
];

export function findApp(name: string): AppDefinition {
  const app = apps.find((a) => a.name === name);
  if (!app) {
    throw new Error(`Unknown app "${name}". Registered apps: ${apps.map((a) => a.name).join(', ')}`);
  }
  return app;
}
