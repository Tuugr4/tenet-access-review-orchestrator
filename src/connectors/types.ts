import type {
  AccessGrant,
  ConnectorUser,
  RevocationAction,
  RevocationResult,
} from "../domain/types.js";

export interface Connector {
  id: string;
  readonly configured: boolean;
  findUser(email: string): Promise<ConnectorUser | null>;
  listAccess(user: ConnectorUser): Promise<AccessGrant[]>;
  planRevocation(user: ConnectorUser, grants: AccessGrant[]): RevocationAction[];
  executeRevocation(action: RevocationAction): Promise<RevocationResult>;
  healthCheck(): Promise<{ ok: boolean; configured: boolean }>;
}

export class UnsupportedActionError extends Error {}
