import { ApiClient } from '@core/api/ApiClient';
import { userListSchema, userSchema, type NewUser } from '../schemas/user.schema';

/** One client per API resource. Methods mirror endpoints; specs assert on the results. */
export class UsersClient extends ApiClient {
  list() {
    return this.get('/users', { expectedStatus: 200, schema: userListSchema });
  }

  getById(id: string | number, expectedStatus = 200) {
    return this.get(`/users/${id}`, expectedStatus === 200 ? { expectedStatus, schema: userSchema } : { expectedStatus });
  }

  create(user: NewUser) {
    return this.post('/users', { data: user, expectedStatus: 201, schema: userSchema });
  }

  remove(id: string | number) {
    return this.delete(`/users/${id}`);
  }
}
