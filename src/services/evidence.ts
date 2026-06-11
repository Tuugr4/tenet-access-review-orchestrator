import { pool } from "../db/pool.js";
import type { EvidenceEvent } from "../domain/types.js";

export async function recordEvidence(event: EvidenceEvent) {
  await pool.query(
    `insert into evidence_log (review_id, actor, event_type, payload)
     values ($1, $2, $3, $4)`,
    [event.reviewId, event.actor, event.eventType, JSON.stringify(event.payload)]
  );
}

export async function getEvidence(reviewId: string) {
  const { rows } = await pool.query(
    `select id, actor, event_type, payload, created_at
     from evidence_log where review_id = $1 order by created_at asc, id asc`,
    [reviewId]
  );
  return rows;
}
