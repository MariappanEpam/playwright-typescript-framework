/**
 * npm run new:app -- <app-name> [--ui-only | --api-only]
 *
 * Scaffolds src/apps/<app>, tests/<app>/{ui,api}, registers the app in
 * config/apps.config.ts and adds its variables to env/.env.dev.example.
 */
import fs from 'node:fs';
import path from 'node:path';
import { projectRoot } from '@core/config/env';
import { apps } from '@config/apps.config';

const args = process.argv.slice(2);
const name = args.find((a) => !a.startsWith('--'));
if (!name || !/^[a-z][a-z0-9-]*$/.test(name)) {
  console.error('Usage: npm run new:app -- <app-name> [--ui-only | --api-only]   (kebab-case name)');
  process.exit(2);
}
if (apps.some((a) => a.name === name)) {
  console.error(`App "${name}" is already registered`);
  process.exit(1);
}

const suites = args.includes('--ui-only') ? ['ui'] : args.includes('--api-only') ? ['api'] : ['ui', 'api'];
const prefix = name.toUpperCase().replace(/-/g, '_');
const pascal = name.replace(/(^|-)([a-z0-9])/g, (_, __, c: string) => c.toUpperCase());

const write = (rel: string, content: string) => {
  const file = path.join(projectRoot, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  if (!fs.existsSync(file)) fs.writeFileSync(file, content);
  console.log(`  ${rel}`);
};

console.log(`Scaffolding ${name}:`);
write(
  `src/apps/${name}/fixtures.ts`,
  `import { createAppTest } from '@core/fixtures/appTest';

// Register page objects (ui/pages) and API clients (api/clients) of ${name} here.
interface ${pascal}Fixtures {}

export const test = createAppTest('${name}').extend<${pascal}Fixtures>({});

export { expect } from '@playwright/test';
`,
);
for (const dir of ['ui/pages', 'ui/components', 'api/clients', 'api/schemas', 'data']) write(`src/apps/${name}/${dir}/.gitkeep`, '');
for (const suite of suites) write(`tests/${name}/${suite}/.gitkeep`, '');

const configFile = path.join(projectRoot, 'config/apps.config.ts');
const marker = '  // <new-app-marker>';
const entry = `  {
    name: '${name}',
    displayName: '${pascal}',
    envPrefix: '${prefix}',
    suites: [${suites.map((s) => `'${s}'`).join(', ')}],
    jira: {
      projectKeys: [],
      components: [],
      labels: [],
    },
  },
`;
fs.writeFileSync(configFile, fs.readFileSync(configFile, 'utf8').replace(marker, `${entry}${marker}`));
console.log('  config/apps.config.ts (registered)');

const envExample = path.join(projectRoot, 'env/.env.dev.example');
fs.appendFileSync(
  envExample,
  `\n# ---------- ${name} ----------\n${prefix}_UI_BASE_URL=\n${prefix}_API_BASE_URL=\n${prefix}_USERNAME=\n${prefix}_PASSWORD=\n${prefix}_API_TOKEN=\n`,
);
console.log('  env/.env.dev.example (variables added)');
console.log(`\nNext: fill jira.projectKeys/components/labels for ${name} in config/apps.config.ts and set ${prefix}_* in env/.env.<TEST_ENV>.`);
