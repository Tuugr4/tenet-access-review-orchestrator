import { config } from "../config.js";
import type { AccessGrant, ConnectorUser, RevocationAction } from "../domain/types.js";
import { BaseConnector } from "./base.js";

export class GoogleWorkspaceConnector extends BaseConnector {
  id = "google-workspace";

  protected hasCredentials() {
    return Boolean(config.GOOGLE_WORKSPACE_TOKEN);
  }

  private async api(path: string, init?: RequestInit) {
    const res = await fetch(`https://admin.googleapis.com/admin/directory/v1${path}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${config.GOOGLE_WORKSPACE_TOKEN}`,
        "Content-Type": "application/json",
        ...init?.headers,
      },
    });
    if (!res.ok && res.status !== 404) {
      throw new Error(`google admin api ${res.status}: ${await res.text()}`);
    }
    return res;
  }

  protected async findUserReal(email: string): Promise<ConnectorUser | null> {
    const res = await this.api(`/users/${encodeURIComponent(email)}`);
    if (res.status === 404) return null;
    const user = (await res.json()) as {
      id: string;
      name?: { fullName?: string };
      suspended: boolean;
    };
    return {
      connectorId: this.id,
      externalId: user.id,
      email,
      displayName: user.name?.fullName,
      active: !user.suspended,
    };
  }

  protected async listAccessReal(user: ConnectorUser): Promise<AccessGrant[]> {
    const res = await this.api(`/groups?userKey=${encodeURIComponent(user.email)}`);
    if (res.status === 404) return [];
    const data = (await res.json()) as { groups?: { email: string }[] };
    return (data.groups ?? []).map((g) => ({
      connectorId: this.id,
      kind: "group-member",
      resource: g.email,
      role: "member",
    }));
  }

  protected async revokeReal(action: RevocationAction): Promise<string> {
    if (action.type === "remove-group-member") {
      throw new Error("not implemented: needs member email in action payload");
    }
    throw new Error(`unsupported action type: ${action.type}`);
  }
}
