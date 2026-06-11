import { pool } from "../db/pool.js";
import { connectors } from "../connectors/registry.js";
import type { AccessGrant, ConnectorUser } from "../domain/types.js";
import { recordEvidence } from "./evidence.js";

export interface ConnectorAccessResult {
  connectorId: string;
  configured: boolean;
  found: boolean;
  user?: ConnectorUser;
  grants: AccessGrant[];
  error?: string;
}

export async function collectAccess(email: string): Promise<ConnectorAccessResult[]> {
  const results = await Promise.allSettled(
    connectors.map(async (connector): Promise<ConnectorAccessResult> => {
      if (!connector.configured) {
        return { connectorId: connector.id, configured: false, found: false, grants: [] };
      }
      const user = await connector.findUser(email);
      if (!user) {
        return { connectorId: connector.id, configured: true, found: false, grants: [] };
      }
      const grants = await connector.listAccess(user);
      return { connectorId: connector.id, configured: true, found: true, user, grants };
    })
  );

  return results.map((result, i) => {
    if (result.status === "fulfilled") return result.value;
    return {
      connectorId: connectors[i].id,
      configured: true,
      found: false,
      grants: [],
      error: result.reason instanceof Error ? result.reason.message : String(result.reason),
    };
  });
}

export async function ensureUser(email: string): Promise<string> {
  const { rows } = await pool.query(
    `insert into users (email) values ($1)
     on conflict (email) do update set email = excluded.email
     returning id`,
    [email]
  );
  return rows[0].id;
}

export async function startReview(email: string, actor: string) {
  const userId = await ensureUser(email);
  const { rows } = await pool.query(
    `insert into review_runs (user_id) values ($1) returning id`,
    [userId]
  );
  const reviewId: string = rows[0].id;

  await recordEvidence({
    reviewId,
    actor,
    eventType: "review.started",
    payload: { email },
  });

  const access = await collectAccess(email);

  for (const result of access) {
    for (const grant of result.grants) {
      await pool.query(
        `insert into access_grants (review_id, connector_id, kind, resource, role, raw)
         values ($1, $2, $3, $4, $5, $6)`,
        [reviewId, grant.connectorId, grant.kind, grant.resource, grant.role, JSON.stringify(grant.raw ?? {})]
      );
    }
    const eventType = !result.configured
      ? "connector.skipped"
      : result.error
      ? "connector.error"
      : "connector.scanned";
    await recordEvidence({
      reviewId,
      actor: "system",
      eventType,
      payload: {
        connectorId: result.connectorId,
        found: result.found,
        grantCount: result.grants.length,
        ...(result.error ? { error: result.error } : {}),
      },
    });
  }

  await pool.query(
    `update review_runs set status = 'completed', finished_at = now() where id = $1`,
    [reviewId]
  );

  return { reviewId, userId, access };
}

export async function getReviewGrants(reviewId: string) {
  const { rows } = await pool.query(
    `select connector_id, kind, resource, role, raw, discovered_at
     from access_grants where review_id = $1 order by connector_id, kind, resource`,
    [reviewId]
  );
  return rows;
}
