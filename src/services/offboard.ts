import { pool } from "../db/pool.js";
import { getConnector } from "../connectors/registry.js";
import type { OffboardReason, RevocationAction } from "../domain/types.js";
import { startReview } from "./access-review.js";
import { recordEvidence } from "./evidence.js";
import { openOffboardTicket } from "./ticketing.js";

export class OffboardError extends Error {
  constructor(message: string, public statusCode: number) {
    super(message);
  }
}

export async function createOffboard(email: string, reason: OffboardReason, requestedBy: string) {
  const { reviewId, userId, access } = await startReview(email, requestedBy);

  const { rows } = await pool.query(
    `insert into offboard_requests (user_id, review_id, reason, status, requested_by)
     values ($1, $2, $3, 'planned', $4) returning id`,
    [userId, reviewId, reason, requestedBy]
  );
  const offboardId: string = rows[0].id;

  const actions: RevocationAction[] = [];
  for (const result of access) {
    if (!result.user || result.grants.length === 0) continue;
    const connector = getConnector(result.connectorId);
    actions.push(...connector.planRevocation(result.user, result.grants));
  }

  for (const action of actions) {
    await pool.query(
      `insert into revocation_actions
         (id, offboard_request_id, connector_id, type, target, description, status, subject, meta)
       values ($1, $2, $3, $4, $5, $6, 'planned', $7, $8)`,
      [
        action.id,
        offboardId,
        action.connectorId,
        action.type,
        action.target,
        action.description,
        action.subject,
        JSON.stringify(action.meta),
      ]
    );
  }

  await pool.query(`update users set status = 'offboarding' where id = $1`, [userId]);

  const ticket = await openOffboardTicket(offboardId, email, reason, actions.length);

  await recordEvidence({
    reviewId,
    actor: requestedBy,
    eventType: "offboard.planned",
    payload: {
      offboardId,
      reason,
      actionCount: actions.length,
      ticket: ticket?.key ?? null,
    },
  });

  return { offboardId, reviewId, status: "planned", actions, ticket };
}

async function getOffboard(offboardId: string) {
  const { rows } = await pool.query(
    `select o.*, u.email from offboard_requests o join users u on u.id = o.user_id where o.id = $1`,
    [offboardId]
  );
  if (!rows[0]) throw new OffboardError("offboard request not found", 404);
  return rows[0];
}

export async function approveOffboard(offboardId: string, approvedBy: string) {
  const offboard = await getOffboard(offboardId);
  if (offboard.status !== "planned") {
    throw new OffboardError(`cannot approve from status '${offboard.status}'`, 409);
  }
  if (approvedBy === offboard.requested_by) {
    throw new OffboardError("approver must be different from requester", 409);
  }

  await pool.query(
    `update offboard_requests set status = 'approved', approved_by = $1 where id = $2`,
    [approvedBy, offboardId]
  );
  await pool.query(
    `update revocation_actions set status = 'approved' where offboard_request_id = $1 and status = 'planned'`,
    [offboardId]
  );

  await recordEvidence({
    reviewId: offboard.review_id,
    actor: approvedBy,
    eventType: "offboard.approved",
    payload: { offboardId },
  });

  return { offboardId, status: "approved" };
}

export async function executeOffboard(offboardId: string, actor: string) {
  const offboard = await getOffboard(offboardId);
  if (!["approved", "failed"].includes(offboard.status)) {
    throw new OffboardError(`cannot execute from status '${offboard.status}'`, 409);
  }

  await pool.query(`update offboard_requests set status = 'executing' where id = $1`, [offboardId]);

  const { rows: actions } = await pool.query(
    `select * from revocation_actions
     where offboard_request_id = $1 and status in ('approved', 'failed')
     order by connector_id`,
    [offboardId]
  );

  let failures = 0;
  const results = [];

  for (const action of actions) {
    const connector = getConnector(action.connector_id);
    const result = await connector.executeRevocation({
      id: action.id,
      connectorId: action.connector_id,
      type: action.type,
      target: action.target,
      description: action.description,
      status: action.status,
      subject: action.subject,
      meta: action.meta ?? {},
    });

    const status = result.skipped ? "skipped" : result.ok ? "executed" : "failed";
    if (!result.ok) failures++;

    await pool.query(
      `update revocation_actions set status = $1, result = $2, executed_at = now() where id = $3`,
      [status, JSON.stringify(result), action.id]
    );
    await recordEvidence({
      reviewId: offboard.review_id,
      actor,
      eventType: result.skipped ? "action.skipped" : result.ok ? "action.executed" : "action.failed",
      payload: { actionId: action.id, connectorId: action.connector_id, target: action.target, detail: result.detail },
    });

    results.push({ ...result, connectorId: action.connector_id, target: action.target, status });
  }

  const finalStatus = failures > 0 ? "failed" : "completed";
  await pool.query(`update offboard_requests set status = $1 where id = $2`, [finalStatus, offboardId]);
  if (finalStatus === "completed") {
    await pool.query(`update users set status = 'offboarded' where id = $1`, [offboard.user_id]);
  }

  await recordEvidence({
    reviewId: offboard.review_id,
    actor,
    eventType: "offboard.finished",
    payload: { offboardId, status: finalStatus, executed: results.length - failures, failed: failures },
  });

  return { offboardId, status: finalStatus, results };
}
