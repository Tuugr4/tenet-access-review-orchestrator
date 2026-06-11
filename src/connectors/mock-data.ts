import { createHash, randomUUID } from "node:crypto";
import type { AccessGrant, ConnectorUser } from "../domain/types.js";

function seedFrom(email: string, connectorId: string): number {
  const hash = createHash("sha256").update(`${connectorId}:${email}`).digest();
  return hash.readUInt32BE(0);
}

function pick<T>(items: T[], seed: number, count: number): T[] {
  const result: T[] = [];
  let s = seed;
  const remaining = [...items];
  for (let i = 0; i < count && remaining.length > 0; i++) {
    s = (s * 1103515245 + 12345) % 2 ** 31;
    result.push(remaining.splice(s % remaining.length, 1)[0]);
  }
  return result;
}

const catalogs: Record<string, { kind: string; resources: string[]; roles: string[] }[]> = {
  "google-workspace": [
    { kind: "group-member", resources: ["eng@acme.com", "all@acme.com", "oncall@acme.com", "finance@acme.com"], roles: ["member", "owner"] },
    { kind: "drive-share", resources: ["Q3 Planning", "Salary Bands", "Infra Runbook"], roles: ["editor", "viewer"] },
  ],
  github: [
    { kind: "org-member", resources: ["acme-corp"], roles: ["member", "admin"] },
    { kind: "repo-collaborator", resources: ["acme-corp/api", "acme-corp/web", "acme-corp/infra", "acme-corp/mobile"], roles: ["write", "admin", "read"] },
    { kind: "team-member", resources: ["acme-corp/backend", "acme-corp/platform"], roles: ["member", "maintainer"] },
  ],
  slack: [
    { kind: "workspace-member", resources: ["acme"], roles: ["member", "admin"] },
    { kind: "private-channel", resources: ["#incidents", "#leadership", "#payroll"], roles: ["member"] },
  ],
  "aws-iam": [
    { kind: "iam-user", resources: ["arn:aws:iam::123456789012:user"], roles: ["console+keys"] },
    { kind: "group-member", resources: ["developers", "admins", "read-only"], roles: ["member"] },
    { kind: "attached-policy", resources: ["AdministratorAccess", "PowerUserAccess", "AmazonS3FullAccess"], roles: ["direct"] },
  ],
  "microsoft-365": [
    { kind: "license", resources: ["E3", "E5"], roles: ["assigned"] },
    { kind: "group-member", resources: ["All Staff", "Engineering", "VPN Users"], roles: ["member", "owner"] },
  ],
  jira: [
    { kind: "site-member", resources: ["acme.atlassian.net"], roles: ["member", "site-admin"] },
    { kind: "project-role", resources: ["API", "WEB", "OPS"], roles: ["developer", "administrator"] },
  ],
};

export function mockUser(email: string, connectorId: string): ConnectorUser | null {
  const seed = seedFrom(email, connectorId);
  if (seed % 11 === 0) return null;
  return {
    connectorId,
    externalId: `${connectorId}-${seed.toString(16)}`,
    email,
    displayName: email.split("@")[0].replace(/[._]/g, " "),
    active: true,
  };
}

export function mockGrants(email: string, connectorId: string): AccessGrant[] {
  const seed = seedFrom(email, connectorId);
  const catalog = catalogs[connectorId] ?? [];
  const grants: AccessGrant[] = [];
  for (const [i, entry] of catalog.entries()) {
    const count = 1 + ((seed >>> (i * 3)) % entry.resources.length);
    for (const resource of pick(entry.resources, seed + i, count)) {
      grants.push({
        connectorId,
        kind: entry.kind,
        resource,
        role: entry.roles[(seed >>> i) % entry.roles.length],
      });
    }
  }
  return grants;
}

export function newActionId(): string {
  return randomUUID();
}
