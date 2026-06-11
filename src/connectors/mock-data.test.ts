import { describe, expect, it } from "vitest";
import { mockGrants, mockUser } from "./mock-data.js";

describe("mock data", () => {
  it("returns the same grants for the same email", () => {
    const a = mockGrants("jane@acme.com", "github");
    const b = mockGrants("jane@acme.com", "github");
    expect(a).toEqual(b);
  });

  it("returns different grants for different emails", () => {
    const a = mockGrants("jane@acme.com", "github");
    const b = mockGrants("bob@acme.com", "github");
    expect(a).not.toEqual(b);
  });

  it("user lookup is deterministic", () => {
    expect(mockUser("jane@acme.com", "slack")).toEqual(mockUser("jane@acme.com", "slack"));
  });

  it("some users do not exist in some systems", () => {
    const emails = Array.from({ length: 200 }, (_, i) => `user${i}@acme.com`);
    const misses = emails.filter((e) => mockUser(e, "aws-iam") === null);
    expect(misses.length).toBeGreaterThan(0);
    expect(misses.length).toBeLessThan(emails.length);
  });

  it("grants carry the right connector id", () => {
    for (const grant of mockGrants("jane@acme.com", "microsoft-365")) {
      expect(grant.connectorId).toBe("microsoft-365");
    }
  });
});
