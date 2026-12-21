/**
 * Registry of CRB platform applications under test.
 *
 * Each entry produces Playwright projects `<name>-ui` and/or `<name>-api`
 * (see playwright.config.ts) and tells the agentic workflow which app a story
 * belongs to and which tracker (Jira or Azure DevOps, config/trackers.config.ts) holds it.
 *
 * Add an app with `npm run new:app -- <name>` or by hand. Environment values are
 * read from env/.env.<TEST_ENV> using the prefix (e.g. EXAMPLE_UI_BASE_URL).
 */

/** How API tests get an access token. Settings and secrets per provider: env/.env.dev.example. */
export type ApiAuthProvider =
  | 'oauth2' // any OAuth 2.0 token endpoint (Keycloak, Entra ID, Okta, Ping, in-house)
  | 'auth0' // Auth0 tenant: /oauth/token with audience, optional password-realm
  | 'bearer' // static token from <PREFIX>_API_TOKEN
  | 'none';

/** How the UI session is created before UI tests run. */
export type UiAuthProvider =
  | 'auth0' // app redirects to Auth0 Universal Login
  | 'oauth2' // app redirects to another OAuth 2.0 / OIDC hosted login page
  | 'form' // the app's own login page; tests/<app>/auth.setup.ts supplies the login steps
  | 'none';

export type OAuthGrant = 'client_credentials' | 'password';

export interface AppAuthDefinition {
  /**
   * Users the tests sign in as. 'default' reads <PREFIX>_USERNAME/_PASSWORD,
   * any other role <PREFIX>_<ROLE>_USERNAME/_PASSWORD. 'anonymous' is built in and means signed out.
   */
  roles: string[];
  api: {
    provider: ApiAuthProvider;
    /** client_credentials: machine token. password: token for the role's user. */
    grant?: OAuthGrant;
    /** oauth2 only: client credentials in the form body (default) or as HTTP Basic auth. */
    clientAuth?: 'body' | 'basic';
  };
  ui: {
    provider: UiAuthProvider;
    /** Where the setup step starts signing in, relative to the UI base URL. Default '/'. */
    loginPath?: string;
  };
}

export interface AppDefinition {
  /** Folder name under src/apps and tests/. kebab-case. */
  name: string;
  displayName: string;
  /** Prefix for environment variables, e.g. EXAMPLE -> EXAMPLE_UI_BASE_URL. */
  envPrefix: string;
  /** Which kinds of suites this app has. */
  suites: Array<'ui' | 'api'>;
  /**
   * Authorization. The providers can be overridden per environment with
   * <PREFIX>_API_AUTH_PROVIDER, <PREFIX>_API_AUTH_GRANT and <PREFIX>_UI_AUTH_PROVIDER.
   */
  auth: AppAuthDefinition;
  /** Where this app's stories live, and how a story is matched to this app. */
  tracker: AppTrackerDefinition;
}

export interface AppTrackerDefinition {
  /** A connection name from config/trackers.config.ts. */
  connection: string;
  /** Jira project keys (CRB) or Azure DevOps team project names. A Jira project key also picks the connection for its stories. */
  projects: string[];
  /** Jira components, or Azure DevOps area paths (a story under a listed area path, or below it, matches). */
  components: string[];
  /** Jira labels or Azure DevOps tags. */
  labels: string[];
}

export const apps: AppDefinition[] = [
  {
    name: 'example',
    displayName: 'Example CRB application (template, replace with a real app)',
    envPrefix: 'EXAMPLE',
    suites: ['ui', 'api'],
    auth: {
      roles: ['default'],
      api: { provider: 'oauth2', grant: 'client_credentials' },
      ui: { provider: 'form', loginPath: '/login' },
    },
    tracker: {
      connection: 'jira',
      projects: ['CRB'],
      components: ['Example'],
      labels: ['example-app'],
    },
  },
  // An app whose stories are in Azure DevOps:
  //   tracker: { connection: 'azure-devops', projects: ['CRB Platform'], components: ['CRB Platform\\Billing'], labels: ['billing'] },
  // <new-app-marker> do not remove: scripts/new-app.ts inserts new apps above this line
];

export function findApp(name: string): AppDefinition {
  const app = apps.find((a) => a.name === name);
  if (!app) {
    throw new Error(`Unknown app "${name}". Registered apps: ${apps.map((a) => a.name).join(', ')}`);
  }
  return app;
}
