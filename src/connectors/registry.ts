import type { Connector } from "./types.js";
import { GoogleWorkspaceConnector } from "./google-workspace.js";
import { GitHubConnector } from "./github.js";
import { SlackConnector } from "./slack.js";
import { AwsIamConnector } from "./aws-iam.js";
import { Microsoft365Connector } from "./microsoft-365.js";
import { JiraConnector } from "./jira.js";

export const jiraConnector = new JiraConnector();

export const connectors: Connector[] = [
  new GoogleWorkspaceConnector(),
  new GitHubConnector(),
  new SlackConnector(),
  new AwsIamConnector(),
  new Microsoft365Connector(),
  jiraConnector,
];

export function getConnector(id: string): Connector {
  const connector = connectors.find((c) => c.id === id);
  if (!connector) throw new Error(`unknown connector: ${id}`);
  return connector;
}
