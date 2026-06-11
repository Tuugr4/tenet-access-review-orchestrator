import { config } from "../config.js";
import type { AccessGrant, ConnectorUser, RevocationAction } from "../domain/types.js";
import { BaseConnector } from "./base.js";
import { UnsupportedActionError } from "./types.js";

export class JiraConnector extends BaseConnector {
  id = "jira";

  get configured() {
    return Boolean(config.JIRA_TOKEN && config.JIRA_BASE_URL && config.JIRA_EMAIL);
  }

  private authHeader() {
    const token = Buffer.from(`${config.JIRA_EMAIL}:${config.JIRA_TOKEN}`).toString("base64");
    return `Basic ${token}`;
  }

  private async api(path: string, init?: RequestInit) {
    const res = await fetch(`${config.JIRA_BASE_URL}/rest/api/3${path}`, {
      ...init,
      headers: {
        Authorization: this.authHeader(),
        "Content-Type": "application/json",
        ...init?.headers,
      },
    });
    if (!res.ok && res.status !== 404) {
      throw new Error(`jira api ${res.status}: ${await res.text()}`);
    }
    return res;
  }

  async findUser(email: string): Promise<ConnectorUser | null> {
    const res = await this.api(`/user/search?query=${encodeURIComponent(email)}`);
    const users = (await res.json()) as {
      accountId: string;
      displayName?: string;
      active: boolean;
    }[];
    const hit = users[0];
    if (!hit) return null;
    return {
      connectorId: this.id,
      externalId: hit.accountId,
      email,
      displayName: hit.displayName,
      active: hit.active,
    };
  }

  async listAccess(user: ConnectorUser): Promise<AccessGrant[]> {
    return [
      {
        connectorId: this.id,
        kind: "site-member",
        resource: config.JIRA_BASE_URL!,
        role: user.active ? "member" : "inactive",
      },
    ];
  }

  protected async revoke(action: RevocationAction): Promise<string> {
    throw new UnsupportedActionError(
      "site access removal needs Atlassian org admin — handle via the ticket"
    );
  }

  async createTicket(summary: string, description: string): Promise<{ key: string; url: string }> {
    const res = await this.api("/issue", {
      method: "POST",
      body: JSON.stringify({
        fields: {
          project: { key: "IT" },
          issuetype: { name: "Task" },
          summary,
          description: {
            type: "doc",
            version: 1,
            content: [{ type: "paragraph", content: [{ type: "text", text: description }] }],
          },
        },
      }),
    });
    const data = (await res.json()) as { key: string };
    return { key: data.key, url: `${config.JIRA_BASE_URL}/browse/${data.key}` };
  }
}
