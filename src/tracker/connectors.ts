import type { TrackerConnection } from '@config/trackers.config';
import { AzureDevOpsConnector } from './azure-devops/AzureDevOpsConnector';
import { JiraConnector } from './jira/JiraConnector';
import type { TrackerConnector } from './types';

/** The connector for a connection. Reads that connection's URL and credentials from the environment. */
export function connectorFor(connection: TrackerConnection): TrackerConnector {
  switch (connection.type) {
    case 'jira':
      return new JiraConnector(connection);
    case 'azure-devops':
      return new AzureDevOpsConnector(connection);
    default: {
      const unknown: never = connection.type;
      throw new Error(`Unsupported tracker type "${unknown}"`);
    }
  }
}
