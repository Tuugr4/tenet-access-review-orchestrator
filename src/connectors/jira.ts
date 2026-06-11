import { config } from "../config.js";
import type { AccessGrant, ConnectorUser, RevocationAction } from "../domain/types.js";
import { BaseConnector } from "./base.js";

export class JiraConnector extends BaseConnector {
  id = "jira";

  protected hasCredentials() {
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

  protected async findUserReal(email: string): Promise<ConnectorUser | null> {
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

  protected async listAccessReal(user: ConnectorUser): Promise<AccessGrant[]> {
    return [
      {
        connectorId: this.id,
        kind: "site-member",
        resource: config.JIRA_BASE_URL!,
        role: user.active ? "member" : "inactive",
      },
    ];
  }

  protected async revokeReal(action: RevocationAction): Promise<string> {
    throw new Error(`unsupported action type: ${action.type}`);
  }

  async createTicket(summary: string, description: string): Promise<{ key: string; url: string }> {
    if (this.mode === "mock") {
      const key = `IT-${Math.floor(100 + Math.random() * 900)}`;
      return { key, url: `https://acme.atlassian.net/browse/${key}` };
    }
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
