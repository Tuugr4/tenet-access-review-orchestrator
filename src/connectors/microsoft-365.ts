import { config } from "../config.js";
import type { AccessGrant, ConnectorUser, RevocationAction } from "../domain/types.js";
import { BaseConnector } from "./base.js";
import { UnsupportedActionError } from "./types.js";

export class Microsoft365Connector extends BaseConnector {
  id = "microsoft-365";

  get configured() {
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
    if (!res.ok && res.status !== 404 && res.status !== 204) {
      throw new Error(`graph api ${res.status}: ${await res.text()}`);
    }
    return res;
  }

  async findUser(email: string): Promise<ConnectorUser | null> {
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

  async listAccess(user: ConnectorUser): Promise<AccessGrant[]> {
    const grants: AccessGrant[] = [];

    const groups = await this.api(`/users/${user.externalId}/memberOf`);
    if (groups.status !== 404) {
      const data = (await groups.json()) as { value: { id: string; displayName?: string }[] };
      for (const g of data.value) {
        if (!g.displayName) continue;
        grants.push({
          connectorId: this.id,
          kind: "group-member",
          resource: g.displayName,
          role: "member",
          raw: { groupId: g.id },
        });
      }
    }

    const licenses = await this.api(`/users/${user.externalId}/licenseDetails`);
    if (licenses.status !== 404) {
      const data = (await licenses.json()) as { value: { skuId: string; skuPartNumber: string }[] };
      for (const lic of data.value) {
        grants.push({
          connectorId: this.id,
          kind: "license",
          resource: lic.skuPartNumber,
          role: "assigned",
          raw: { skuId: lic.skuId },
        });
      }
    }

    return grants;
  }

  protected async revoke(action: RevocationAction): Promise<string> {
    if (action.type === "remove-group-member") {
      await this.api(`/groups/${action.meta.groupId}/members/${action.subject}/$ref`, {
        method: "DELETE",
      });
      return `removed user from group ${action.target}`;
    }
    if (action.type === "remove-license") {
      await this.api(`/users/${action.subject}/assignLicense`, {
        method: "POST",
        body: JSON.stringify({ addLicenses: [], removeLicenses: [action.meta.skuId] }),
      });
      return `removed license ${action.target}`;
    }
    throw new UnsupportedActionError(`no automated revocation for ${action.type}`);
  }
}
