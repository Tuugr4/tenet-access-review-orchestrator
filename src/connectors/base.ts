import { randomUUID } from "node:crypto";
import type {
  AccessGrant,
  ConnectorUser,
  RevocationAction,
  RevocationResult,
} from "../domain/types.js";
import { UnsupportedActionError, type Connector } from "./types.js";

export abstract class BaseConnector implements Connector {
  abstract id: string;

  abstract get configured(): boolean;

  abstract findUser(email: string): Promise<ConnectorUser | null>;
  abstract listAccess(user: ConnectorUser): Promise<AccessGrant[]>;
  protected abstract revoke(action: RevocationAction): Promise<string>;

  planRevocation(user: ConnectorUser, grants: AccessGrant[]): RevocationAction[] {
    return grants.map((grant) => ({
      id: randomUUID(),
      connectorId: this.id,
      type: `remove-${grant.kind}`,
      target: grant.resource,
      description: `Remove ${grant.role} ${grant.kind} on ${grant.resource}`,
      status: "planned",
      subject: user.externalId,
      meta: { ...grant.raw, email: user.email, kind: grant.kind, role: grant.role },
    }));
  }

  async executeRevocation(action: RevocationAction): Promise<RevocationResult> {
    try {
      const detail = await this.revoke(action);
      return { actionId: action.id, ok: true, detail };
    } catch (err) {
      if (err instanceof UnsupportedActionError) {
        return { actionId: action.id, ok: true, skipped: true, detail: err.message };
      }
      return {
        actionId: action.id,
        ok: false,
        detail: err instanceof Error ? err.message : String(err),
      };
    }
  }

  async healthCheck(): Promise<{ ok: boolean; configured: boolean }> {
    return { ok: true, configured: this.configured };
  }
}
