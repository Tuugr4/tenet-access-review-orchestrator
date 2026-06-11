import { describe, expect, it } from "vitest";
import { GitHubConnector } from "./github.js";
import { connectors } from "./registry.js";

describe("connectors (mock mode)", () => {
  it("all six are registered", () => {
    expect(connectors.map((c) => c.id).sort()).toEqual([
      "aws-iam",
      "github",
      "google-workspace",
      "jira",
      "microsoft-365",
      "slack",
    ]);
  });

  it("report mock mode without credentials", async () => {
    for (const connector of connectors) {
      const health = await connector.healthCheck();
      expect(health).toEqual({ ok: true, mode: "mock" });
    }
  });

  it("plans one action per grant", async () => {
    const gh = new GitHubConnector();
    const user = await gh.findUser("jane@acme.com");
    expect(user).not.toBeNull();
    const grants = await gh.listAccess(user!);
    const actions = gh.planRevocation(grants);
    expect(actions).toHaveLength(grants.length);
    for (const action of actions) {
      expect(action.status).toBe("planned");
      expect(action.connectorId).toBe("github");
    }
  });

  it("mock execution succeeds and is marked as mock", async () => {
    const gh = new GitHubConnector();
    const user = await gh.findUser("jane@acme.com");
    const [action] = gh.planRevocation(await gh.listAccess(user!));
    const result = await gh.executeRevocation(action);
    expect(result.ok).toBe(true);
    expect(result.detail).toContain("[mock]");
  });
});
