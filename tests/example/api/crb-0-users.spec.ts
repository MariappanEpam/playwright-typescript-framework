/**
 * Reference spec showing the conventions generated specs follow.
 * Story CRB-0 and test cases CRB-3/CRB-4 are placeholders: delete this file once real stories exist.
 */
import { test, expect } from '@apps/example/fixtures';
import { jira } from '@core/traceability';
import { uniqueEmail } from '@core/utils/testData';

test.describe('CRB-0 Users API', () => {
  test('[CRB-3] Created user can be read back by id', jira({ story: 'CRB-0', testCase: 'CRB-3', tags: ['smoke'] }), async ({ usersClient }) => {
    const created = await usersClient.create({ name: 'Automation User', email: uniqueEmail() });

    const fetched = await usersClient.getById(created.body.id);

    expect(fetched.body).toMatchObject({ name: 'Automation User', email: created.body.email });
    await usersClient.remove(created.body.id);
  });

  test('[CRB-4] Unknown user id returns 404', jira({ story: 'CRB-0', testCase: 'CRB-4' }), async ({ usersClient }) => {
    const result = await usersClient.getById('does-not-exist-0', 404);

    expect(result.status).toBe(404);
  });
});
