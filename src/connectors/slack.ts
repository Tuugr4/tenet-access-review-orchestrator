import { config } from "../config.js";
import type { AccessGrant, ConnectorUser, RevocationAction } from "../domain/types.js";
import { BaseConnector } from "./base.js";
import { UnsupportedActionError } from "./types.js";

export class SlackConnector extends BaseConnector {
  id = "slack";

  get configured() {
    return Boolean(config.SLACK_TOKEN);
  }

  private async api(method: string, params: Record<string, string> = {}) {
    const res = await fetch(`https://slack.com/api/${method}`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${config.SLACK_TOKEN}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams(params),
    });
    const data = (await res.json()) as { ok: boolean; error?: string } & Record<string, unknown>;
    if (!data.ok && data.error !== "users_not_found") {
      throw new Error(`slack api error: ${data.error}`);
    }
    return data;
  }

  async findUser(email: string): Promise<ConnectorUser | null> {
    const data = await this.api("users.lookupByEmail", { email });
    if (!data.ok) return null;
    const user = data.user as { id: string; real_name?: string; deleted: boolean };
    return {
      connectorId: this.id,
      externalId: user.id,
      email,
      displayName: user.real_name,
      active: !user.deleted,
    };
  }

  async listAccess(user: ConnectorUser): Promise<AccessGrant[]> {
    const grants: AccessGrant[] = [
      { connectorId: this.id, kind: "workspace-member", resource: "workspace", role: "member" },
    ];
    const channels = await this.api("users.conversations", {
      user: user.externalId,
      types: "private_channel",
      limit: "200",
    });
    for (const ch of (channels.channels as { id: string; name: string }[]) ?? []) {
      grants.push({
        connectorId: this.id,
        kind: "private-channel",
        resource: `#${ch.name}`,
        role: "member",
        raw: { channelId: ch.id },
      });
    }
    return grants;
  }

  protected async revoke(action: RevocationAction): Promise<string> {
    if (action.type === "remove-private-channel") {
      await this.api("conversations.kick", {
        channel: action.meta.channelId as string,
        user: action.subject,
      });
      return `removed ${action.subject} from ${action.target}`;
    }
    throw new UnsupportedActionError(
      "workspace deactivation requires a SCIM admin token — handle via the ticket"
    );
  }
}
