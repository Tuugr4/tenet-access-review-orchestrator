import { config } from "../config.js";
import type { AccessGrant, ConnectorUser, RevocationAction } from "../domain/types.js";
import { BaseConnector } from "./base.js";
import { UnsupportedActionError } from "./types.js";

export class GitHubConnector extends BaseConnector {
  id = "github";

  get configured() {
    return Boolean(config.GITHUB_TOKEN && config.GITHUB_ORG);
  }

  private async api(path: string, init?: RequestInit) {
    const res = await fetch(`https://api.github.com${path}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${config.GITHUB_TOKEN}`,
        Accept: "application/vnd.github+json",
        ...init?.headers,
      },
    });
    if (!res.ok && res.status !== 404) {
      throw new Error(`github api ${res.status}: ${await res.text()}`);
    }
    return res;
  }

  async findUser(email: string): Promise<ConnectorUser | null> {
    const res = await this.api(`/search/users?q=${encodeURIComponent(email)}+in:email`);
    if (res.status === 404) return null;
    const data = (await res.json()) as { items: { login: string }[] };
    const hit = data.items[0];
    if (!hit) return null;
    return {
      connectorId: this.id,
      externalId: hit.login,
      email,
      displayName: hit.login,
      active: true,
    };
  }

  async listAccess(user: ConnectorUser): Promise<AccessGrant[]> {
    const grants: AccessGrant[] = [];
    const org = config.GITHUB_ORG!;

    const membership = await this.api(`/orgs/${org}/memberships/${user.externalId}`);
    if (membership.status !== 404) {
      const m = (await membership.json()) as { role: string };
      grants.push({ connectorId: this.id, kind: "org-member", resource: org, role: m.role });
    }

    const teams = await this.api(`/orgs/${org}/teams?per_page=100`);
    if (teams.status !== 404) {
      const list = (await teams.json()) as { slug: string }[];
      for (const team of list) {
        const tm = await this.api(`/orgs/${org}/teams/${team.slug}/memberships/${user.externalId}`);
        if (tm.status !== 404) {
          const t = (await tm.json()) as { role: string };
          grants.push({
            connectorId: this.id,
            kind: "team-member",
            resource: `${org}/${team.slug}`,
            role: t.role,
            raw: { teamSlug: team.slug },
          });
        }
      }
    }

    return grants;
  }

  protected async revoke(action: RevocationAction): Promise<string> {
    const org = config.GITHUB_ORG!;
    const login = action.subject;

    if (action.type === "remove-team-member") {
      const slug = action.meta.teamSlug as string;
      await this.api(`/orgs/${org}/teams/${slug}/memberships/${login}`, { method: "DELETE" });
      return `removed ${login} from team ${slug}`;
    }
    if (action.type === "remove-org-member") {
      await this.api(`/orgs/${org}/members/${login}`, { method: "DELETE" });
      return `removed ${login} from org ${org}`;
    }
    throw new UnsupportedActionError(`no automated revocation for ${action.type}`);
  }
}
