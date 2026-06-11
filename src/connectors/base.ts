import type {
  AccessGrant,
  ConnectorUser,
  RevocationAction,
  RevocationResult,
} from "../domain/types.js";
import type { Connector } from "./types.js";
import { mockGrants, mockUser, newActionId } from "./mock-data.js";

export abstract class BaseConnector implements Connector {
  abstract id: string;

  protected abstract hasCredentials(): boolean;

  protected abstract findUserReal(email: string): Promise<ConnectorUser | null>;
  protected abstract listAccessReal(user: ConnectorUser): Promise<AccessGrant[]>;
  protected abstract revokeReal(action: RevocationAction): Promise<string>;

  get mode(): "real" | "mock" {
    return this.hasCredentials() ? "real" : "mock";
  }

  async findUser(email: string): Promise<ConnectorUser | null> {
    if (this.mode === "real") return this.findUserReal(email);
    return mockUser(email, this.id);
  }

  async listAccess(user: ConnectorUser): Promise<AccessGrant[]> {
    if (this.mode === "real") return this.listAccessReal(user);
    return mockGrants(user.email, this.id);
  }

  planRevocation(grants: AccessGrant[]): RevocationAction[] {
    return grants.map((grant) => ({
      id: newActionId(),
      connectorId: this.id,
      type: `remove-${grant.kind}`,
      target: grant.resource,
      description: `Remove ${grant.role} ${grant.kind} on ${grant.resource}`,
      status: "planned",
    }));
  }

  async executeRevocation(action: RevocationAction): Promise<RevocationResult> {
    if (this.mode === "real") {
      try {
        const detail = await this.revokeReal(action);
        return { actionId: action.id, ok: true, detail };
      } catch (err) {
        return {
          actionId: action.id,
          ok: false,
          detail: err instanceof Error ? err.message : String(err),
        };
      }
    }
    return {
      actionId: action.id,
      ok: true,
      detail: `[mock] ${action.description}`,
    };
  }

  async healthCheck(): Promise<{ ok: boolean; mode: "real" | "mock" }> {
    return { ok: true, mode: this.mode };
  }
}
