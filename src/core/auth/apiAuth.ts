import fs from 'node:fs';
import path from 'node:path';
import { projectRoot, requiredEnv, testEnv } from '@core/config/env';
import { ANONYMOUS, apiAuthSettings, roleEnvPrefix } from './authSettings';
import { buildTokenRequest, fetchToken, type AccessToken } from './tokenProviders';

/** Refresh this long before expiry so a token never runs out in the middle of a test. */
const EXPIRY_SKEW_MS = 120_000;

const memory = new Map<string, AccessToken>();
const pending = new Map<string, Promise<AccessToken>>();

interface CachedToken extends AccessToken {
  cacheKey: string;
}

const valid = (token: AccessToken | undefined): token is AccessToken => !!token && token.expiresAt - EXPIRY_SKEW_MS > Date.now();

/** .auth/ is gitignored. Tokens are shared between workers through this file, so one run fetches each token once. */
function cacheFile(appName: string, role: string): string {
  return path.join(projectRoot, '.auth', testEnv(), appName, `api-${role}.json`);
}

function readFileCache(file: string, cacheKey: string): AccessToken | undefined {
  try {
    const cached = JSON.parse(fs.readFileSync(file, 'utf8')) as CachedToken;
    return cached.cacheKey === cacheKey && valid(cached) ? cached : undefined;
  } catch {
    return undefined;
  }
}

function writeFileCache(file: string, token: CachedToken): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(token), { mode: 0o600 });
  fs.renameSync(tmp, file);
}

async function accessToken(appName: string, role: string): Promise<AccessToken> {
  const request = buildTokenRequest(appName, role);
  const { cacheKey } = request;

  const inMemory = memory.get(cacheKey);
  if (valid(inMemory)) return inMemory;

  const file = cacheFile(appName, role);
  const onDisk = readFileCache(file, cacheKey);
  if (onDisk) {
    memory.set(cacheKey, onDisk);
    return onDisk;
  }

  let inFlight = pending.get(cacheKey);
  if (!inFlight) {
    inFlight = withFileLock(`${file}.lock`, async () => {
      // Another worker may have fetched the token while this one waited for the lock.
      const fetched = readFileCache(file, cacheKey);
      if (fetched) return fetched;
      const token = await fetchToken(request);
      writeFileCache(file, { ...token, cacheKey });
      return token;
    })
      .then((token) => {
        memory.set(cacheKey, token);
        return token;
      })
      .finally(() => pending.delete(cacheKey));
    pending.set(cacheKey, inFlight);
  }
  return inFlight;
}

const LOCK_WAIT_MS = 30_000;

/**
 * Cross-process lock so parallel workers request a token once, not once each
 * (Auth0 limits machine-to-machine tokens). A lock older than LOCK_WAIT_MS is
 * treated as left behind by a crashed worker.
 */
async function withFileLock<T>(lockFile: string, action: () => Promise<T>): Promise<T> {
  fs.mkdirSync(path.dirname(lockFile), { recursive: true });
  const deadline = Date.now() + LOCK_WAIT_MS;
  let fd: number | undefined;
  while (fd === undefined) {
    try {
      fd = fs.openSync(lockFile, 'wx');
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
      const age = Date.now() - (fs.statSync(lockFile, { throwIfNoEntry: false })?.mtimeMs ?? Date.now());
      if (age > LOCK_WAIT_MS || Date.now() > deadline) {
        fs.rmSync(lockFile, { force: true });
        continue;
      }
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }
  try {
    return await action();
  } finally {
    fs.closeSync(fd);
    fs.rmSync(lockFile, { force: true });
  }
}

/**
 * Authorization headers for an app's API as the given role, by the provider configured for the app:
 * oauth2 / auth0 -> cached access token, bearer -> <PREFIX>[_<ROLE>]_API_TOKEN, none or 'anonymous' -> no header.
 */
export async function apiAuthHeaders(appName: string, role: string): Promise<Record<string, string>> {
  if (role === ANONYMOUS) return {};
  const { provider } = apiAuthSettings(appName);
  switch (provider) {
    case 'none':
      return {};
    case 'bearer':
      return { Authorization: `Bearer ${requiredEnv(`${roleEnvPrefix(appName, role)}_API_TOKEN`)}` };
    case 'oauth2':
    case 'auth0': {
      const token = await accessToken(appName, role);
      return { Authorization: `${token.tokenType} ${token.accessToken}` };
    }
  }
}
