import { createHash } from 'node:crypto';
import { findApp } from '@config/apps.config';
import { optionalEnv, requiredEnv, testEnv } from '@core/config/env';
import { apiAuthSettings, getCredentials, roleEnvPrefix, type ApiAuthSettings } from './authSettings';

export interface AccessToken {
  accessToken: string;
  tokenType: string;
  /** Epoch milliseconds. */
  expiresAt: number;
}

interface TokenRequest {
  url: string;
  headers: Record<string, string>;
  body: string;
  /** Identifies everything the token depends on, so a cached token is never reused for other settings. */
  cacheKey: string;
}

const hash = (parts: Array<string | undefined>) => createHash('sha256').update(parts.join('|')).digest('hex').slice(0, 16);

function userCredentials(appName: string, role: string) {
  const credentials = getCredentials(appName, role);
  if (!credentials) {
    const prefix = roleEnvPrefix(appName, role);
    throw new Error(`Password grant for role "${role}" needs ${prefix}_USERNAME and ${prefix}_PASSWORD (TEST_ENV=${testEnv()})`);
  }
  return credentials;
}

/**
 * Generic OAuth 2.0 token request (RFC 6749), form encoded.
 * Env: <P>_OAUTH2_TOKEN_URL, _CLIENT_ID, _CLIENT_SECRET, optional _SCOPE, _AUDIENCE.
 */
function oauth2Request(appName: string, role: string, settings: ApiAuthSettings): TokenRequest {
  const { envPrefix: p } = findApp(appName);
  const url = requiredEnv(`${p}_OAUTH2_TOKEN_URL`);
  const clientId = requiredEnv(`${p}_OAUTH2_CLIENT_ID`);
  const clientSecret = optionalEnv(`${p}_OAUTH2_CLIENT_SECRET`);
  const scope = optionalEnv(`${p}_OAUTH2_SCOPE`);
  const audience = optionalEnv(`${p}_OAUTH2_AUDIENCE`);

  const form = new URLSearchParams({ grant_type: settings.grant });
  if (scope) form.set('scope', scope);
  if (audience) form.set('audience', audience);
  if (settings.grant === 'password') {
    const { username, password } = userCredentials(appName, role);
    form.set('username', username);
    form.set('password', password);
  } else if (!clientSecret) {
    throw new Error(`client_credentials grant needs ${p}_OAUTH2_CLIENT_SECRET (TEST_ENV=${testEnv()})`);
  }

  const headers: Record<string, string> = { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' };
  if (settings.clientAuth === 'basic') {
    const basic = `${encodeURIComponent(clientId)}:${encodeURIComponent(clientSecret ?? '')}`;
    headers.Authorization = `Basic ${Buffer.from(basic).toString('base64')}`;
  } else {
    form.set('client_id', clientId);
    if (clientSecret) form.set('client_secret', clientSecret);
  }

  return {
    url,
    headers,
    body: form.toString(),
    cacheKey: hash(['oauth2', testEnv(), appName, settings.grant === 'password' ? role : '', url, clientId, settings.grant, scope, audience]),
  };
}

/**
 * Auth0 /oauth/token, JSON body. Audience selects the API the token is for.
 * Env: <P>_AUTH0_DOMAIN, _CLIENT_ID, _CLIENT_SECRET, _AUDIENCE, optional _SCOPE, _REALM (database connection for password grant).
 */
function auth0Request(appName: string, role: string, settings: ApiAuthSettings): TokenRequest {
  const { envPrefix: p } = findApp(appName);
  const domain = requiredEnv(`${p}_AUTH0_DOMAIN`).replace(/\/+$/, '');
  const url = `${/^https?:\/\//.test(domain) ? domain : `https://${domain}`}/oauth/token`;
  const clientId = requiredEnv(`${p}_AUTH0_CLIENT_ID`);
  const clientSecret = requiredEnv(`${p}_AUTH0_CLIENT_SECRET`);
  const audience = requiredEnv(`${p}_AUTH0_AUDIENCE`);
  const scope = optionalEnv(`${p}_AUTH0_SCOPE`);
  const realm = optionalEnv(`${p}_AUTH0_REALM`);

  const body: Record<string, string> = { client_id: clientId, client_secret: clientSecret, audience, grant_type: 'client_credentials' };
  if (scope) body.scope = scope;
  if (settings.grant === 'password') {
    const { username, password } = userCredentials(appName, role);
    Object.assign(body, { username, password, grant_type: realm ? 'http://auth0.com/oauth/grant-type/password-realm' : 'password' });
    if (realm) body.realm = realm;
  }

  return {
    url,
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(body),
    cacheKey: hash(['auth0', testEnv(), appName, settings.grant === 'password' ? role : '', url, clientId, settings.grant, audience, scope, realm]),
  };
}

export function buildTokenRequest(appName: string, role: string): TokenRequest {
  const settings = apiAuthSettings(appName);
  if (settings.provider === 'oauth2') return oauth2Request(appName, role, settings);
  if (settings.provider === 'auth0') return auth0Request(appName, role, settings);
  throw new Error(`${appName} uses API auth "${settings.provider}", which has no token endpoint`);
}

/** Calls the token endpoint. Errors carry the OAuth error code and description, never the request body. */
export async function fetchToken(request: TokenRequest): Promise<AccessToken> {
  const response = await fetch(request.url, { method: 'POST', headers: request.headers, body: request.body });
  const text = await response.text();
  let json: Record<string, unknown> = {};
  try {
    json = JSON.parse(text) as Record<string, unknown>;
  } catch {
    // not JSON: reported below
  }
  if (!response.ok || typeof json.access_token !== 'string') {
    const reason = [json.error, json.error_description].filter(Boolean).join(': ') || text.slice(0, 200);
    throw new Error(`Token request to ${request.url} failed (${response.status}): ${reason}`);
  }
  const expiresIn = Number(json.expires_in ?? 3600);
  const tokenType = typeof json.token_type === 'string' && json.token_type.toLowerCase() !== 'bearer' ? json.token_type : 'Bearer';
  return { accessToken: json.access_token, tokenType, expiresAt: Date.now() + expiresIn * 1000 };
}
