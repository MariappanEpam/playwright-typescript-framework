import { loadJiraSettings, type JiraSettings } from './settings';
import type { JiraIssue, JiraLinkType } from './types';

export class JiraError extends Error {
  constructor(
    readonly status: number,
    readonly method: string,
    readonly path: string,
    readonly responseBody: string,
  ) {
    super(`Jira ${method} ${path} failed with ${status}: ${JiraError.summary(status, responseBody)}`);
  }

  private static summary(status: number, body: string): string {
    try {
      const parsed = JSON.parse(body) as { message?: string; errorMessages?: string[]; errors?: Record<string, string> };
      const messages = [...(parsed.message ? [parsed.message] : []), ...(parsed.errorMessages ?? []), ...Object.entries(parsed.errors ?? {}).map(([k, v]) => `${k}: ${v}`)];
      if (messages.length) return messages.join('; ');
    } catch {
      // not JSON
    }
    if (/<html/i.test(body)) {
      return status === 401 || status === 403
        ? 'not authorized: check the token and JIRA_DEPLOYMENT (server = PAT as Bearer, cloud = email + API token)'
        : `HTML error page (${/<title>([^<]*)<\/title>/i.exec(body)?.[1]?.trim() ?? 'no title'})`;
    }
    return body.slice(0, 500);
  }
}

/**
 * Minimal Jira REST v2 client (Server/DC and Cloud). Covers what the Jira MCP server cannot do
 * (issue links, labels, updates) so the workflow also runs headless in CI.
 */
export class JiraClient {
  constructor(readonly settings: JiraSettings) {}

  static fromEnv(prefix = 'JIRA'): JiraClient {
    return new JiraClient(loadJiraSettings(prefix));
  }

  browseUrl(key: string): string {
    return `${this.settings.baseUrl}/browse/${key}`;
  }

  getIssue(key: string): Promise<JiraIssue> {
    return this.call('GET', `/rest/api/2/issue/${encodeURIComponent(key)}`);
  }

  async createIssue(fields: Record<string, unknown>): Promise<{ id: string; key: string }> {
    return this.call('POST', '/rest/api/2/issue', { fields });
  }

  async updateIssue(key: string, fields: Record<string, unknown>): Promise<void> {
    await this.call('PUT', `/rest/api/2/issue/${encodeURIComponent(key)}`, { fields });
  }

  /** "<outwardKey> <type.outward> <inwardKey>", e.g. "CRB-456 tests CRB-123". */
  async linkIssues(typeName: string, outwardKey: string, inwardKey: string): Promise<void> {
    await this.call('POST', '/rest/api/2/issueLink', {
      type: { name: typeName },
      outwardIssue: { key: outwardKey },
      inwardIssue: { key: inwardKey },
    });
  }

  async addComment(key: string, body: string): Promise<void> {
    await this.call('POST', `/rest/api/2/issue/${encodeURIComponent(key)}/comment`, { body });
  }

  async linkTypes(): Promise<JiraLinkType[]> {
    const result = await this.call<{ issueLinkTypes: JiraLinkType[] }>('GET', '/rest/api/2/issueLinkType');
    return result.issueLinkTypes;
  }

  myself(): Promise<{ name?: string; displayName: string; emailAddress?: string }> {
    return this.call('GET', '/rest/api/2/myself');
  }

  serverInfo(): Promise<{ version: string; deploymentType?: string }> {
    return this.call('GET', '/rest/api/2/serverInfo');
  }

  async issueTypesForProject(projectKey: string): Promise<string[]> {
    const project = await this.call<{ issueTypes?: Array<{ name: string }> }>('GET', `/rest/api/2/project/${encodeURIComponent(projectKey)}`);
    return (project.issueTypes ?? []).map((t) => t.name);
  }

  private async call<T>(method: string, path: string, body?: unknown): Promise<T> {
    const response = await fetch(`${this.settings.baseUrl}${path}`, {
      method,
      headers: {
        Authorization: this.settings.authHeader,
        Accept: 'application/json',
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await response.text();
    if (!response.ok) throw new JiraError(response.status, method, path, text);
    return (text ? JSON.parse(text) : undefined) as T;
  }
}
