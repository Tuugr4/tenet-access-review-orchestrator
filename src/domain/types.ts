export type OffboardReason = "departure" | "role_change";

export type OffboardStatus =
  | "planned"
  | "approved"
  | "executing"
  | "completed"
  | "failed";

export type ActionStatus =
  | "planned"
  | "approved"
  | "executed"
  | "failed"
  | "skipped";

export interface ConnectorUser {
  connectorId: string;
  externalId: string;
  email: string;
  displayName?: string;
  active: boolean;
}

export interface AccessGrant {
  connectorId: string;
  kind: string;
  resource: string;
  role: string;
  raw?: Record<string, unknown>;
}

export interface RevocationAction {
  id: string;
  connectorId: string;
  type: string;
  target: string;
  description: string;
  status: ActionStatus;
  subject: string;
  meta: Record<string, unknown>;
}

export interface RevocationResult {
  actionId: string;
  ok: boolean;
  skipped?: boolean;
  detail: string;
}

export interface EvidenceEvent {
  reviewId: string;
  actor: string;
  eventType: string;
  payload: Record<string, unknown>;
}
