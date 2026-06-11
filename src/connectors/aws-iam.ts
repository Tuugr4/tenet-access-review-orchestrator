import { config } from "../config.js";
import type { AccessGrant, ConnectorUser, RevocationAction } from "../domain/types.js";
import { BaseConnector } from "./base.js";

export class AwsIamConnector extends BaseConnector {
  id = "aws-iam";

  protected hasCredentials() {
    return Boolean(config.AWS_ACCESS_KEY_ID && config.AWS_SECRET_ACCESS_KEY);
  }

  protected async findUserReal(_email: string): Promise<ConnectorUser | null> {
    throw new Error("aws iam real mode not wired up yet, set up @aws-sdk/client-iam");
  }

  protected async listAccessReal(_user: ConnectorUser): Promise<AccessGrant[]> {
    throw new Error("aws iam real mode not wired up yet");
  }

  protected async revokeReal(_action: RevocationAction): Promise<string> {
    throw new Error("aws iam real mode not wired up yet");
  }
}
