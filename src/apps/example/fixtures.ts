import { createAppTest } from '@core/fixtures/appTest';
import { LoginPage } from './ui/pages/LoginPage';
import { DashboardPage } from './ui/pages/DashboardPage';
import { UsersClient } from './api/clients/UsersClient';

interface ExampleFixtures {
  loginPage: LoginPage;
  dashboardPage: DashboardPage;
  usersClient: UsersClient;
}

/** The `test` every spec under tests/example imports. Register new page objects and clients here. */
export const test = createAppTest('example').extend<ExampleFixtures>({
  loginPage: async ({ page }, use) => use(new LoginPage(page)),
  dashboardPage: async ({ page }, use) => use(new DashboardPage(page)),
  // authHeaders carries the token of the test's authRole (OAuth 2.0 / Auth0 / bearer, per config/apps.config.ts).
  usersClient: async ({ request, authHeaders }, use) => use(new UsersClient(request, authHeaders)),
});

export { expect } from '@playwright/test';
