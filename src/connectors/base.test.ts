import { describe, expect, it } from "vitest";
import type { ConnectorUser, RevocationAction } from "../domain/types.js";
import { BaseConnector } from "./base.js";
import { UnsupportedActionError } from "./types.js";
import { connectors } from "./registry.js";

class StubConnector extends BaseConnector {
  id = "stub";
  get configured() {
    return true;
  }
  async findUser(email: string): Promise<ConnectorUser> {
    return { connectorId: this.id, externalId: "u-1", email, active: true };
  }
  async listAccess() {
    return [];
  }
  protected async revoke(action: RevocationAction): Promise<string> {
    if (action.type === "remove-group-member") return `removed from ${action.target}`;
    if (action.type === "remove-broken") throw new Error("api exploded");
    throw new UnsupportedActionError("manual step required");
  }
}

const user: ConnectorUser = { connectorId: "stub", externalId: "u-1", email: "jane@acme.com", active: true };

describe("connector base", () => {
  it("registers all six connectors", () => {
    expect(connectors.map((c) => c.id).sort()).toEqual([
      "aws-iam",
      "github",
      "google-workspace",
      "jira",
      "microsoft-365",
      "slack",
    ]);
  });

  it("reports unconfigured without credentials", async () => {
    for (const connector of connectors) {
      const health = await connector.healthCheck();
      expect(health.configured).toBe(false);
    }
  });

  it("plans one action per grant with subject and meta", () => {
    const stub = new StubConnector();
    const actions = stub.planRevocation(user, [
      { connectorId: "stub", kind: "group-member", resource: "eng", role: "member", raw: { groupId: "g1" } },
      { connectorId: "stub", kind: "license", resource: "E5", role: "assigned" },
    ]);
    expect(actions).toHaveLength(2);
    expect(actions[0]).toMatchObject({
      type: "remove-group-member",
      target: "eng",
      status: "planned",
      subject: "u-1",
      meta: { groupId: "g1", email: "jane@acme.com" },
    });
  });

  it("maps revoke outcomes to executed, skipped and failed", async () => {
    const stub = new StubConnector();
    const base = { id: "a", connectorId: "stub", target: "eng", description: "", status: "approved" as const, subject: "u-1", meta: {} };

    const ok = await stub.executeRevocation({ ...base, type: "remove-group-member" });
    expect(ok.ok).toBe(true);
    expect(ok.skipped).toBeUndefined();

    const skipped = await stub.executeRevocation({ ...base, type: "remove-site-member" });
    expect(skipped).toMatchObject({ ok: true, skipped: true, detail: "manual step required" });

    const failed = await stub.executeRevocation({ ...base, type: "remove-broken" });
    expect(failed).toMatchObject({ ok: false, detail: "api exploded" });
  });
});
