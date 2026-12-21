/**
 * npm run new:app -- <app-name> [--ui-only | --api-only] [--api-auth=<provider>] [--ui-auth=<provider>] [--tracker=<connection>]
 *
 *   --api-auth  oauth2 | auth0 | bearer | none   (default none)
 *   --ui-auth   auth0 | oauth2 | form | none     (default none)
 *   --tracker   a connection from config/trackers.config.ts, e.g. jira or azure-devops (default: the first one)
 *
 * Scaffolds src/apps/<app>, tests/<app>/{ui,api} and tests/<app>/auth.setup.ts, registers the app in
 * config/apps.config.ts and adds its variables to env/.env.dev.example.
 */
import fs from 'node:fs';
import path from 'node:path';
import { projectRoot } from '@core/config/env';
import { apps } from '@config/apps.config';
import { trackers } from '@config/trackers.config';

const args = process.argv.slice(2);
const name = args.find((a) => !a.startsWith('--'));
const option = (key: string) => args.find((a) => a.startsWith(`--${key}=`))?.split('=')[1];
const usage = `Usage: npm run new:app -- <app-name> [--ui-only | --api-only] [--api-auth=oauth2|auth0|bearer|none] [--ui-auth=auth0|oauth2|form|none] [--tracker=${trackers.map((t) => t.name).join('|')}]`;

if (!name || !/^[a-z][a-z0-9-]*$/.test(name)) {
  console.error(`${usage}   (kebab-case name)`);
  process.exit(2);
}
if (apps.some((a) => a.name === name)) {
  console.error(`App "${name}" is already registered`);
  process.exit(1);
}

const suites = args.includes('--ui-only') ? ['ui'] : args.includes('--api-only') ? ['api'] : ['ui', 'api'];
const apiAuth = option('api-auth') ?? 'none';
const uiAuth = suites.includes('ui') ? (option('ui-auth') ?? 'none') : 'none';
if (!['oauth2', 'auth0', 'bearer', 'none'].includes(apiAuth) || !['auth0', 'oauth2', 'form', 'none'].includes(uiAuth)) {
  console.error(usage);
  process.exit(2);
}
const tracker = trackers.find((t) => t.name === (option('tracker') ?? trackers[0]?.name));
if (!tracker) {
  console.error(`Unknown tracker connection. ${usage}`);
  process.exit(2);
}

const prefix = name.toUpperCase().replace(/-/g, '_');
const pascal = name.replace(/(^|-)([a-z0-9])/g, (_, __, c: string) => c.toUpperCase());

const write = (rel: string, content: string) => {
  const file = path.join(projectRoot, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  if (!fs.existsSync(file)) fs.writeFileSync(file, content);
  console.log(`  ${rel}`);
};

console.log(`Scaffolding ${name} (API auth: ${apiAuth}, UI auth: ${uiAuth}):`);
write(
  `src/apps/${name}/fixtures.ts`,
  `import { createAppTest } from '@core/fixtures/appTest';

// Register page objects (ui/pages) and API clients (api/clients) of ${name} here.
// API clients take the authHeaders fixture: new MyClient(request, authHeaders).
interface ${pascal}Fixtures {}

export const test = createAppTest('${name}').extend<${pascal}Fixtures>({});

export { expect } from '@playwright/test';
`,
);
for (const dir of ['ui/pages', 'ui/components', 'api/clients', 'api/schemas', 'data']) write(`src/apps/${name}/${dir}/.gitkeep`, '');
for (const suite of suites) write(`tests/${name}/${suite}/.gitkeep`, '');
if (suites.includes('ui')) {
  write(
    `tests/${name}/auth.setup.ts`,
    uiAuth === 'form'
      ? `import { defineSessionSetup } from '@core/auth/session';

// Fill the app's own login form; the session is stored per role for the ${name}-ui tests.
defineSessionSetup({
  app: '${name}',
  login: async (page, { username, password }) => {
    await page.getByLabel('Username').fill(username); // TODO use the app's login page object
    await page.getByLabel('Password').fill(password);
    await page.getByRole('button', { name: 'Sign in' }).click();
  },
});
`
      : `import { defineSessionSetup } from '@core/auth/session';

// Signs in through the hosted login page (auth0 / oauth2) and stores the session per role.
// Runs only when the app's UI auth provider is not 'none'.
defineSessionSetup({ app: '${name}' });
`,
  );
}

const configFile = path.join(projectRoot, 'config/apps.config.ts');
const marker = '  // <new-app-marker>';
const entry = `  {
    name: '${name}',
    displayName: '${pascal}',
    envPrefix: '${prefix}',
    suites: [${suites.map((s) => `'${s}'`).join(', ')}],
    auth: {
      roles: ['default'],
      api: { provider: '${apiAuth}'${apiAuth === 'oauth2' || apiAuth === 'auth0' ? ", grant: 'client_credentials'" : ''} },
      ui: { provider: '${uiAuth}' },
    },
    tracker: {
      connection: '${tracker.name}',
      projects: [],
      components: [],
      labels: [],
    },
  },
`;
fs.writeFileSync(configFile, fs.readFileSync(configFile, 'utf8').replace(marker, `${entry}${marker}`));
console.log('  config/apps.config.ts (registered)');

const vars = [`${prefix}_UI_BASE_URL=`, `${prefix}_API_BASE_URL=`, `${prefix}_USERNAME=`, `${prefix}_PASSWORD=`];
if (apiAuth === 'oauth2') vars.push(...['TOKEN_URL', 'CLIENT_ID', 'CLIENT_SECRET', 'SCOPE', 'AUDIENCE'].map((v) => `${prefix}_OAUTH2_${v}=`));
if (apiAuth === 'auth0') vars.push(...['DOMAIN', 'CLIENT_ID', 'CLIENT_SECRET', 'AUDIENCE', 'SCOPE', 'REALM'].map((v) => `${prefix}_AUTH0_${v}=`));
if (apiAuth === 'bearer') vars.push(`${prefix}_API_TOKEN=`);
fs.appendFileSync(path.join(projectRoot, 'env/.env.dev.example'), `\n# ---------- ${name} ----------\n${vars.join('\n')}\n`);
console.log('  env/.env.dev.example (variables added)');
const trackerHint = tracker.type === 'jira' ? 'Jira project keys, components, labels' : 'Azure DevOps team projects, area paths, tags';
console.log(`\nNext: in config/apps.config.ts fill tracker.projects/components/labels for ${name} (${tracker.name}: ${trackerHint}) and auth.roles, and set ${prefix}_* in env/.env.<TEST_ENV>.`);
