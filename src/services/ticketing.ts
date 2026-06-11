import { pool } from "../db/pool.js";
import { jiraConnector } from "../connectors/registry.js";

export async function openOffboardTicket(
  offboardId: string,
  email: string,
  reason: string,
  actionCount: number
): Promise<{ key: string; url: string } | null> {
  if (!jiraConnector.configured) return null;

  const ticket = await jiraConnector.createTicket(
    `Offboard ${email}`,
    `Access revocation requested (${reason}). ${actionCount} actions pending approval.`
  );

  await pool.query(
    `insert into tickets (offboard_request_id, system, external_key, url)
     values ($1, 'jira', $2, $3)`,
    [offboardId, ticket.key, ticket.url]
  );

  return ticket;
}
