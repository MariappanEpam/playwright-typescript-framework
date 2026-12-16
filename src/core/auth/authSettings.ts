import { findApp, type ApiAuthProvider, type OAuthGrant, type UiAuthProvider } from '@config/apps.config';
import { optionalEnv, testEnv } from '@core/config/env';

/** Built-in role that means "signed out": no token, no stored session. */
export const ANONYMOUS = 'anonymous';
export const DEFAULT_ROLE = 'default';

const API_PROVIDERS: ApiAuthProvider[] = ['oauth2', 'auth0', 'bearer', 'none'];
const UI_PROVIDERS: UiAuthProvider[] = ['auth0', 'oauth2', 'form', 'none'];
const GRANTS: OAuthGrant[] = ['client_credentials', 'password'];

function pick<T extends string>(name: string, allowed: T[], fallback: T): T {
  const value = optionalEnv(name);
  if (value === undefined) return fallback;
  if (!allowed.includes(value as T)) {
    throw new Error(`${name}=${value} (TEST_ENV=${testEnv()}) must be one of: ${allowed.join(', ')}`);
  }
  return value as T;
}

export interface ApiAuthSettings {
  provider: ApiAuthProvider;
  grant: OAuthGrant;
  clientAuth: 'body' | 'basic';
}

/** Provider from config/apps.config.ts, overridable per environment with <PREFIX>_API_AUTH_PROVIDER / _GRANT. */
export function apiAuthSettings(appName: string): ApiAuthSettings {
  const { envPrefix, auth } = findApp(appName);
  return {
    provider: pick(`${envPrefix}_API_AUTH_PROVIDER`, API_PROVIDERS, auth.api.provider),
    grant: pick(`${envPrefix}_API_AUTH_GRANT`, GRANTS, auth.api.grant ?? 'client_credentials'),
    clientAuth: auth.api.clientAuth ?? 'body',
  };
}

export function uiAuthProvider(appName: string): UiAuthProvider {
  const { envPrefix, auth } = findApp(appName);
  return pick(`${envPrefix}_UI_AUTH_PROVIDER`, UI_PROVIDERS, auth.ui.provider);
}

export function authRoles(appName: string): string[] {
  const roles = findApp(appName).auth.roles;
  return roles.length ? roles : [DEFAULT_ROLE];
}

/** EXAMPLE + default -> EXAMPLE; EXAMPLE + read-only -> EXAMPLE_READ_ONLY */
export function roleEnvPrefix(appName: string, role: string): string {
  const { envPrefix } = findApp(appName);
  return role === DEFAULT_ROLE ? envPrefix : `${envPrefix}_${role.toUpperCase().replace(/[^A-Z0-9]/g, '_')}`;
}

export interface Credentials {
  username: string;
  password: string;
}

export function getCredentials(appName: string, role: string): Credentials | undefined {
  const prefix = roleEnvPrefix(appName, role);
  const username = optionalEnv(`${prefix}_USERNAME`);
  const password = optionalEnv(`${prefix}_PASSWORD`);
  return username && password ? { username, password } : undefined;
}
