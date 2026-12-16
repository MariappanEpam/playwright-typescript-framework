import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import { findApp } from '@config/apps.config';

const ROOT = path.resolve(__dirname, '../../..');
let loaded = false;

/**
 * Load configuration once. Precedence (highest first):
 * real process environment > .env (personal overrides) > env/.env.<TEST_ENV>.
 */
export function loadEnv(): void {
  if (loaded) return;
  loaded = true;
  const rootEnv = path.join(ROOT, '.env');
  if (fs.existsSync(rootEnv)) dotenv.config({ path: rootEnv, quiet: true });
  const envFile = path.join(ROOT, 'env', `.env.${testEnv()}`);
  if (fs.existsSync(envFile)) dotenv.config({ path: envFile, quiet: true });
}

export function testEnv(): string {
  return process.env.TEST_ENV?.trim() || 'dev';
}

export function optionalEnv(name: string): string | undefined {
  loadEnv();
  const value = process.env[name]?.trim();
  return value ? value : undefined;
}

export function requiredEnv(name: string): string {
  const value = optionalEnv(name);
  if (!value) {
    throw new Error(`Missing environment variable ${name} (TEST_ENV=${testEnv()}). See .env.example and env/.env.${testEnv()}.example`);
  }
  return value;
}

export interface AppConfig {
  name: string;
  uiBaseUrl?: string;
  apiBaseUrl?: string;
  username?: string;
  password?: string;
  apiToken?: string;
}

export function getAppConfig(appName: string): AppConfig {
  const { envPrefix } = findApp(appName);
  return {
    name: appName,
    uiBaseUrl: optionalEnv(`${envPrefix}_UI_BASE_URL`),
    apiBaseUrl: optionalEnv(`${envPrefix}_API_BASE_URL`),
    username: optionalEnv(`${envPrefix}_USERNAME`),
    password: optionalEnv(`${envPrefix}_PASSWORD`),
    apiToken: optionalEnv(`${envPrefix}_API_TOKEN`),
  };
}

export const projectRoot = ROOT;
