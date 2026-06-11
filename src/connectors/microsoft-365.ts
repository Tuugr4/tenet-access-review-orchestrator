import { config } from "../config.js";
import type { AccessGrant, ConnectorUser, RevocationAction } from "../domain/types.js";
import { BaseConnector } from "./base.js";

export class Microsoft365Connector extends BaseConnector {
  id = "microsoft-365";

  protected hasCredentials() {
    return Boolean(config.MS365_TOKEN);
  }

  private async api(path: string, init?: RequestInit) {
    const res = await fetch(`https://graph.microsoft.com/v1.0${path}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${config.MS365_TOKEN}`,
        "Content-Type": "application/json",
        ...init?.headers,
      },
    });
    if (!res.ok && res.status !== 404) {
      throw new Error(`graph api ${res.status}: ${await res.text()}`);
    }
    return res;
  }

  protected async findUserReal(email: string): Promise<ConnectorUser | null> {
    const res = await this.api(`/users/${encodeURIComponent(email)}`);
    if (res.status === 404) return null;
    const user = (await res.json()) as {
      id: string;
      displayName?: string;
      accountEnabled: boolean;
    };
    return {
      connectorId: this.id,
      externalId: user.id,
      email,
      displayName: user.displayName,
      active: user.accountEnabled,
    };
  }

  protected async listAccessReal(user: ConnectorUser): Promise<AccessGrant[]> {
    const grants: AccessGrant[] = [];

    const groups = await this.api(`/users/${user.externalId}/memberOf`);
    if (groups.status !== 404) {
      const data = (await groups.json()) as { value: { displayName?: string }[] };
      for (const g of data.value) {
        if (!g.displayName) continue;
        grants.push({
          connectorId: this.id,
          kind: "group-member",
          resource: g.displayName,
          role: "member",
        });
      }
    }

    const licenses = await this.api(`/users/${user.externalId}/licenseDetails`);
    if (licenses.status !== 404) {
      const data = (await licenses.json()) as { value: { skuPartNumber: string }[] };
      for (const lic of data.value) {
        grants.push({
          connectorId: this.id,
          kind: "license",
          resource: lic.skuPartNumber,
          role: "assigned",
        });
      }
    }

    return grants;
  }

  protected async revokeReal(action: RevocationAction): Promise<string> {
    throw new Error(`unsupported action type: ${action.type}`);
  }
}
