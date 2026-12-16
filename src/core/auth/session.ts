import fs from 'node:fs';
import path from 'node:path';
import { test as setup, type Page } from '@playwright/test';
import { findApp } from '@config/apps.config';
import { optionalEnv, projectRoot, testEnv } from '@core/config/env';
import { authRoles, getCredentials, roleEnvPrefix, uiAuthProvider, type Credentials } from './authSettings';
import { loginWithAuth0, loginWithOAuth2HostedPage } from './hostedLogin';

/** Stored browser session (cookies + localStorage) of an app and role. .auth/ is gitignored. */
export function sessionFile(appName: string, role: string): string {
  return path.join(projectRoot, '.auth', testEnv(), appName, `${role}.json`);
}

/**
 * A stored session is reused while younger than AUTH_SESSION_MAX_AGE_MINUTES (default 60),
 * so local re-runs skip the login. 0 signs in on every run. CI VMs start clean anyway.
 */
function isFresh(file: string): boolean {
  const maxAgeMinutes = Number(optionalEnv('AUTH_SESSION_MAX_AGE_MINUTES') ?? 60);
  if (!(maxAgeMinutes > 0) || !fs.existsSync(file)) return false;
  return Date.now() - fs.statSync(file).mtimeMs < maxAgeMinutes * 60_000;
}

export interface SessionSetupOptions {
  app: string;
  /**
   * Sign-in steps once the login page is open. Required for provider 'form'.
   * For 'auth0' and 'oauth2' the default fills the hosted login page.
   */
  login?: (page: Page, credentials: Credentials, role: string) => Promise<void>;
  /**
   * Resolves when the app shows a signed-in page. Default: back on the app's origin,
   * off any login/callback/authorize path.
   */
  signedIn?: (page: Page, role: string) => Promise<void>;
}

/**
 * Declares one setup test per role in tests/<app>/auth.setup.ts. Each signs in through the
 * browser and saves the session with storageState; the app's UI tests start signed in with it.
 */
export function defineSessionSetup(options: SessionSetupOptions): void {
  const { app } = options;
  const provider = uiAuthProvider(app);
  const loginPath = findApp(app).auth.ui.loginPath ?? '/';

  const login =
    options.login ??
    (provider === 'auth0' ? loginWithAuth0 : provider === 'oauth2' ? loginWithOAuth2HostedPage : undefined);

  for (const role of authRoles(app)) {
    setup(`sign in to ${app} as ${role}`, async ({ page, baseURL }) => {
      setup.skip(provider === 'none', `UI auth for ${app} is "none"`);
      setup.skip(!baseURL, `${findApp(app).envPrefix}_UI_BASE_URL is not set for TEST_ENV=${testEnv()}`);
      const credentials = getCredentials(app, role);
      const prefix = roleEnvPrefix(app, role);
      setup.skip(!credentials, `${prefix}_USERNAME / ${prefix}_PASSWORD not set for TEST_ENV=${testEnv()}`);
      if (!login) throw new Error(`UI auth provider "${provider}" needs a login function in tests/${app}/auth.setup.ts`);

      const file = sessionFile(app, role);
      if (isFresh(file)) {
        setup.info().annotations.push({ type: 'session', description: `reused ${path.relative(projectRoot, file)}` });
        return;
      }

      await page.goto(loginPath);
      await login(page, credentials!, role);
      if (options.signedIn) {
        await options.signedIn(page, role);
      } else {
        const appOrigin = new URL(baseURL!).origin;
        await page.waitForURL((url) => url.origin === appOrigin && !/(login|signin|callback|authorize)/i.test(url.pathname));
      }

      fs.mkdirSync(path.dirname(file), { recursive: true });
      await page.context().storageState({ path: file });
    });
  }
}
