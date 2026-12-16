import { randomUUID } from 'node:crypto';

/** Short unique suffix so parallel workers never collide on test data. */
export function uniqueId(prefix = 'auto'): string {
  return `${prefix}-${Date.now().toString(36)}-${randomUUID().slice(0, 6)}`;
}

export function uniqueEmail(prefix = 'qa'): string {
  return `${uniqueId(prefix)}@example.test`;
}
