/**
 * Reference spec showing the conventions generated specs follow.
 * Story CRB-0 and test cases CRB-3/CRB-4/CRB-6 are placeholders: delete this file once real stories exist.
 */
import { test, expect } from '@apps/example/fixtures';
import { trace } from '@core/traceability';
import { uniqueEmail } from '@core/utils/testData';

// Calls go out with the access token of the default role (provider set in config/apps.config.ts).
test.describe('CRB-0 Users API', () => {
  test('[CRB-3] Created user can be read back by id', trace({ story: 'CRB-0', testCase: 'CRB-3', tags: ['smoke'] }), async ({ usersClient }) => {
    const created = await usersClient.create({ name: 'Automation User', email: uniqueEmail() });

    try {
      const fetched = await usersClient.getById(created.body.id);

      expect(fetched.body).toMatchObject({ name: 'Automation User', email: created.body.email });
    } finally {
      await usersClient.remove(created.body.id);
    }
  });

  test('[CRB-4] Unknown user id returns 404', trace({ story: 'CRB-0', testCase: 'CRB-4' }), async ({ usersClient }) => {
    const result = await usersClient.getById('does-not-exist-0', 404);

    expect(result.status).toBe(404);
  });
});

// Authorization checks: no token at all.
test.describe('CRB-0 Users API (no token)', () => {
  test.use({ authRole: 'anonymous' });

  test('[CRB-6] Request without an access token is rejected with 401', trace({ story: 'CRB-0', testCase: 'CRB-6' }), async ({ usersClient }) => {
    const result = await usersClient.getById(1, 401);

    expect(result.status).toBe(401);
  });
});
