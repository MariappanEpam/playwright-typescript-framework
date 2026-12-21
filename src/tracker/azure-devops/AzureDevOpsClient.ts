import { loadAzureDevOpsSettings, type AzureDevOpsSettings } from './settings';

/** The parts of the Work Item Tracking and Test Plans REST APIs this repo uses. */
export interface WorkItemRelation {
  /** e.g. System.LinkTypes.Hierarchy-Reverse (parent), Microsoft.VSTS.Common.TestedBy-Forward, AttachedFile */
  rel: string;
  url: string;
  attributes?: { name?: string; comment?: string; [key: string]: unknown };
}

export interface WorkItem {
  id: number;
  rev?: number;
  fields: Record<string, unknown>;
  relations?: WorkItemRelation[];
}

export interface PatchOperation {
  op: 'add' | 'replace' | 'remove' | 'test';
  path: string;
  value?: unknown;
}

export class AzureDevOpsError extends Error {
  constructor(
    readonly status: number,
    readonly method: string,
    readonly path: string,
    readonly responseBody: string,
  ) {
    super(`Azure DevOps ${method} ${path} failed with ${status}: ${AzureDevOpsError.message(responseBody)}`);
  }

  private static message(body: string): string {
    try {
      const parsed = JSON.parse(body) as { message?: string };
      if (parsed.message) return parsed.message;
    } catch {
      // not JSON (HTML sign-in page on a bad token, proxy error page ...)
    }
    return /<html/i.test(body) ? 'HTML response; the PAT is probably invalid or expired' : body.slice(0, 500);
  }
}

/** Minimal Azure DevOps REST client for Services (dev.azure.com) and Server. */
export class AzureDevOpsClient {
  constructor(readonly settings: AzureDevOpsSettings) {}

  static fromEnv(prefix = 'ADO'): AzureDevOpsClient {
    return new AzureDevOpsClient(loadAzureDevOpsSettings(prefix));
  }

  browseUrl(id: number): string {
    return `${this.settings.orgUrl}/_workitems/edit/${id}`;
  }

  /** The URL a relation uses to point at a work item. */
  workItemApiUrl(id: number): string {
    return `${this.settings.orgUrl}/_apis/wit/workItems/${id}`;
  }

  getWorkItem(id: number): Promise<WorkItem> {
    return this.call('GET', `/_apis/wit/workitems/${id}?$expand=relations`);
  }

  /** Up to 200 ids per call; items the user cannot see are left out. */
  async getWorkItems(ids: number[], fields: string[]): Promise<WorkItem[]> {
    const result: WorkItem[] = [];
    if (ids.length === 0) return result;
    for (let i = 0; i < ids.length; i += 200) {
      const batch = ids.slice(i, i + 200);
      const page = await this.call<{ value: Array<WorkItem | null> }>(
        'GET',
        `/_apis/wit/workitems?ids=${batch.join(',')}&fields=${fields.map(encodeURIComponent).join(',')}&errorPolicy=omit`,
      );
      result.push(...page.value.filter((w): w is WorkItem => Boolean(w)));
    }
    return result;
  }

  createWorkItem(project: string, type: string, operations: PatchOperation[]): Promise<WorkItem> {
    return this.call('POST', `/${encodeURIComponent(project)}/_apis/wit/workitems/$${encodeURIComponent(type)}`, operations, 'application/json-patch+json');
  }

  updateWorkItem(id: number, operations: PatchOperation[]): Promise<WorkItem> {
    return this.call('PATCH', `/_apis/wit/workitems/${id}`, operations, 'application/json-patch+json');
  }

  async addRelation(fromId: number, rel: string, toId: number): Promise<void> {
    await this.updateWorkItem(fromId, [{ op: 'add', path: '/relations/-', value: { rel, url: this.workItemApiUrl(toId) } }]);
  }

  /**
   * Adds a comment to the work item's discussion. Writing System.History works on every
   * API version, unlike the comments endpoint, which is still in preview.
   */
  async addComment(id: number, html: string): Promise<void> {
    await this.updateWorkItem(id, [{ op: 'add', path: '/fields/System.History', value: html }]);
  }

  async connectionData(): Promise<{ authenticatedUser?: { providerDisplayName?: string } }> {
    return this.call('GET', '/_apis/connectionData', undefined, undefined, false);
  }

  async project(name: string): Promise<{ id: string; name: string }> {
    return this.call('GET', `/_apis/projects/${encodeURIComponent(name)}`);
  }

  async workItemTypes(project: string): Promise<string[]> {
    const result = await this.call<{ value: Array<{ name: string }> }>('GET', `/${encodeURIComponent(project)}/_apis/wit/workitemtypes`);
    return result.value.map((t) => t.name);
  }

  async relationTypes(): Promise<Array<{ referenceName: string; name: string }>> {
    const result = await this.call<{ value: Array<{ referenceName: string; name: string }> }>('GET', '/_apis/wit/workitemrelationtypes');
    return result.value;
  }

  async testSuite(project: string, planId: number, suiteId: number): Promise<{ id: number; name: string }> {
    return this.call('GET', `/${encodeURIComponent(project)}/_apis/testplan/Plans/${planId}/suites/${suiteId}`);
  }

  async suiteTestCaseIds(project: string, planId: number, suiteId: number): Promise<number[]> {
    const ids: number[] = [];
    let continuation: string | undefined;
    do {
      const query = continuation ? `?continuationToken=${encodeURIComponent(continuation)}` : '';
      const { body, headers } = await this.request<{ value: Array<{ workItem: { id: number } }> }>(
        'GET',
        `/${encodeURIComponent(project)}/_apis/testplan/Plans/${planId}/Suites/${suiteId}/TestCase${query}`,
      );
      ids.push(...body.value.map((v) => v.workItem.id));
      continuation = headers.get('x-ms-continuationtoken') ?? undefined;
    } while (continuation);
    return ids;
  }

  async addTestCasesToSuite(project: string, planId: number, suiteId: number, ids: number[]): Promise<void> {
    await this.call('POST', `/${encodeURIComponent(project)}/_apis/testplan/Plans/${planId}/Suites/${suiteId}/TestCase`, ids.map((id) => ({ workItem: { id } })));
  }

  private async call<T>(method: string, path: string, body?: unknown, contentType?: string, versioned = true): Promise<T> {
    return (await this.request<T>(method, path, body, contentType, versioned)).body;
  }

  private async request<T>(
    method: string,
    path: string,
    body?: unknown,
    contentType = 'application/json',
    versioned = true,
  ): Promise<{ body: T; headers: Headers }> {
    const url = versioned ? `${this.settings.orgUrl}${path}${path.includes('?') ? '&' : '?'}api-version=${this.settings.apiVersion}` : `${this.settings.orgUrl}${path}`;
    const response = await fetch(url, {
      method,
      headers: {
        Authorization: this.settings.authHeader,
        Accept: 'application/json',
        ...(body === undefined ? {} : { 'Content-Type': contentType }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      // A bad PAT makes Azure DevOps redirect to a sign-in page; report that instead of following it.
      redirect: 'manual',
    });
    const text = await response.text();
    // An invalid PAT can also come back as 203 with the HTML sign-in page.
    const isHtml = /^\s*</.test(text);
    if (!response.ok || isHtml) {
      throw new AzureDevOpsError(response.status, method, path, response.status >= 300 && response.status < 400 ? '<html> redirect to sign-in' : text);
    }
    return { body: (text ? JSON.parse(text) : undefined) as T, headers: response.headers };
  }
}
