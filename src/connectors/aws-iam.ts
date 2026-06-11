import {
  IAMClient,
  GetUserCommand,
  ListGroupsForUserCommand,
  ListAttachedUserPoliciesCommand,
  ListAccessKeysCommand,
  RemoveUserFromGroupCommand,
  DetachUserPolicyCommand,
  UpdateAccessKeyCommand,
  NoSuchEntityException,
} from "@aws-sdk/client-iam";
import { config } from "../config.js";
import type { AccessGrant, ConnectorUser, RevocationAction } from "../domain/types.js";
import { BaseConnector } from "./base.js";
import { UnsupportedActionError } from "./types.js";

export class AwsIamConnector extends BaseConnector {
  id = "aws-iam";
  private client?: IAMClient;

  get configured() {
    return Boolean(config.AWS_ACCESS_KEY_ID && config.AWS_SECRET_ACCESS_KEY);
  }

  private iam() {
    this.client ??= new IAMClient({});
    return this.client;
  }

  async findUser(email: string): Promise<ConnectorUser | null> {
    try {
      const { User } = await this.iam().send(new GetUserCommand({ UserName: email }));
      if (!User?.UserName) return null;
      return {
        connectorId: this.id,
        externalId: User.UserName,
        email,
        displayName: User.UserName,
        active: true,
      };
    } catch (err) {
      if (err instanceof NoSuchEntityException) return null;
      throw err;
    }
  }

  async listAccess(user: ConnectorUser): Promise<AccessGrant[]> {
    const grants: AccessGrant[] = [];
    const UserName = user.externalId;

    const groups = await this.iam().send(new ListGroupsForUserCommand({ UserName }));
    for (const g of groups.Groups ?? []) {
      grants.push({
        connectorId: this.id,
        kind: "group-member",
        resource: g.GroupName!,
        role: "member",
      });
    }

    const policies = await this.iam().send(new ListAttachedUserPoliciesCommand({ UserName }));
    for (const p of policies.AttachedPolicies ?? []) {
      grants.push({
        connectorId: this.id,
        kind: "attached-policy",
        resource: p.PolicyName!,
        role: "direct",
        raw: { policyArn: p.PolicyArn },
      });
    }

    const keys = await this.iam().send(new ListAccessKeysCommand({ UserName }));
    for (const k of keys.AccessKeyMetadata ?? []) {
      grants.push({
        connectorId: this.id,
        kind: "access-key",
        resource: k.AccessKeyId!,
        role: k.Status === "Active" ? "active" : "inactive",
      });
    }

    return grants;
  }

  protected async revoke(action: RevocationAction): Promise<string> {
    const UserName = action.subject;

    if (action.type === "remove-group-member") {
      await this.iam().send(new RemoveUserFromGroupCommand({ UserName, GroupName: action.target }));
      return `removed ${UserName} from group ${action.target}`;
    }
    if (action.type === "remove-attached-policy") {
      await this.iam().send(
        new DetachUserPolicyCommand({ UserName, PolicyArn: action.meta.policyArn as string })
      );
      return `detached policy ${action.target} from ${UserName}`;
    }
    if (action.type === "remove-access-key") {
      await this.iam().send(
        new UpdateAccessKeyCommand({ UserName, AccessKeyId: action.target, Status: "Inactive" })
      );
      return `deactivated access key ${action.target}`;
    }
    throw new UnsupportedActionError(`no automated revocation for ${action.type}`);
  }
}
