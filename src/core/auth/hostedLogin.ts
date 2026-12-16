import type { Locator, Page } from '@playwright/test';
import type { Credentials } from './authSettings';

/**
 * Sign-in on identity provider pages the app redirects to. Both handle the
 * one-page form and the identifier-first flow (username, Continue/Next, then password).
 * If your tenant's page differs, pass your own `login` to defineSessionSetup.
 */

async function fillIdentifierFirst(user: Locator, password: Locator, submit: Locator, credentials: Credentials) {
  await user.fill(credentials.username);
  if (!(await password.isVisible())) {
    await submit.click();
    await password.waitFor();
  }
  await password.fill(credentials.password);
  await submit.click();
}

/** Auth0 Universal Login (new and classic experience). */
export async function loginWithAuth0(page: Page, credentials: Credentials): Promise<void> {
  const user = page.locator('input#username, input[name="username"], input[name="email"]').first();
  const password = page.locator('input#password, input[name="password"]').first();
  await user.waitFor();
  // New Universal Login renders several submit buttons (social, passkeys); the primary one is name=action value=default.
  const primary = page.locator('button[type="submit"][name="action"][value="default"]:visible');
  const submit = (await primary.count()) > 0 ? primary.first() : page.locator('button[type="submit"]:visible').first();
  await fillIdentifierFirst(user, password, submit, credentials);
}

/** Hosted login of other OAuth 2.0 / OIDC providers: Keycloak, Okta, Entra ID, Ping. */
export async function loginWithOAuth2HostedPage(page: Page, credentials: Credentials): Promise<void> {
  const user = page
    .locator('input[type="email"], input[name="username"], input[name="loginfmt"], input[name="identifier"], input#username')
    .or(page.getByLabel(/user ?name|e-?mail|sign-in name/i))
    .first();
  const password = page.locator('input[type="password"]').first();
  const submit = page.getByRole('button', { name: /^(sign in|log ?in|next|continue|submit|verify)$/i }).or(page.locator('input[type="submit"]:visible')).first();
  await user.waitFor();
  await fillIdentifierFirst(user, password, submit, credentials);
}
