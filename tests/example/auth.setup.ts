/**
 * Signs in once per role in config/apps.config.ts (auth.roles) and stores the session
 * in .auth/<TEST_ENV>/example/<role>.json. The example-ui tests start signed in with it.
 *
 * The example app uses its own login form, so it supplies `login`. For an app whose UI auth
 * provider is 'auth0' or 'oauth2' this file is only: defineSessionSetup({ app: '<app>' });
 */
import { defineSessionSetup } from '@core/auth/session';
import { LoginPage } from '@apps/example/ui/pages/LoginPage';

defineSessionSetup({
  app: 'example',
  login: (page, { username, password }) => new LoginPage(page).login(username, password),
});
