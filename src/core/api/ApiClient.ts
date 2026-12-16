import { expect, test, type APIRequestContext, type APIResponse } from '@playwright/test';
import type { ZodType } from 'zod';

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

export interface RequestOptions<T> {
  params?: Record<string, string | number | boolean>;
  data?: unknown;
  headers?: Record<string, string>;
  /** Assert the status code. Omit to skip the check (e.g. for negative tests that inspect it). */
  expectedStatus?: number;
  /** Validate and type the JSON body. */
  schema?: ZodType<T>;
}

export interface ApiResult<T> {
  status: number;
  headers: Record<string, string>;
  body: T;
  response: APIResponse;
}

/**
 * Base class for per-service API clients (src/apps/<app>/api/clients).
 * Uses the Playwright `request` fixture, whose baseURL is the app's API URL.
 * Each call is recorded as a test step and, on a status mismatch, the response
 * body is attached to the report.
 */
export abstract class ApiClient {
  constructor(
    protected readonly request: APIRequestContext,
    protected readonly defaultHeaders: Record<string, string> = {},
  ) {}

  protected get<T = unknown>(path: string, options: RequestOptions<T> = {}) {
    return this.send<T>('GET', path, options);
  }

  protected post<T = unknown>(path: string, options: RequestOptions<T> = {}) {
    return this.send<T>('POST', path, options);
  }

  protected put<T = unknown>(path: string, options: RequestOptions<T> = {}) {
    return this.send<T>('PUT', path, options);
  }

  protected patch<T = unknown>(path: string, options: RequestOptions<T> = {}) {
    return this.send<T>('PATCH', path, options);
  }

  protected delete<T = unknown>(path: string, options: RequestOptions<T> = {}) {
    return this.send<T>('DELETE', path, options);
  }

  protected async send<T>(method: HttpMethod, path: string, options: RequestOptions<T>): Promise<ApiResult<T>> {
    return test.step(`${method} ${path}`, async () => {
      const response = await this.request.fetch(path, {
        method,
        params: options.params,
        data: options.data,
        headers: { ...this.defaultHeaders, ...options.headers },
      });

      const text = await response.text();
      let body: unknown = text;
      if (text && (response.headers()['content-type'] ?? '').includes('json')) {
        body = JSON.parse(text);
      }

      if (options.expectedStatus !== undefined && response.status() !== options.expectedStatus) {
        await test.info().attach(`${method} ${path} response`, { body: text, contentType: 'text/plain' });
      }
      if (options.expectedStatus !== undefined) {
        expect(response.status(), `${method} ${path} status`).toBe(options.expectedStatus);
      }

      const parsed = options.schema ? options.schema.parse(body) : (body as T);
      return { status: response.status(), headers: response.headers(), body: parsed, response };
    });
  }
}
