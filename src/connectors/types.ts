import type {
  AccessGrant,
  ConnectorUser,
  RevocationAction,
  RevocationResult,
} from "../domain/types.js";

export interface Connector {
  id: string;
  findUser(email: string): Promise<ConnectorUser | null>;
  listAccess(user: ConnectorUser): Promise<AccessGrant[]>;
  planRevocation(grants: AccessGrant[]): RevocationAction[];
  executeRevocation(action: RevocationAction): Promise<RevocationResult>;
  healthCheck(): Promise<{ ok: boolean; mode: "real" | "mock" }>;
}
