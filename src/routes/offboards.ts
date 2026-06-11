import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { pool } from "../db/pool.js";

export async function offboardRoutes(app: FastifyInstance) {
  app.get("/offboards", async () => {
    const { rows } = await pool.query(
      `select o.id, u.email, o.reason, o.status, o.requested_by, o.approved_by,
              o.review_id, o.created_at, t.external_key as ticket, t.url as ticket_url,
              count(a.id)::int as action_count
       from offboard_requests o
       join users u on u.id = o.user_id
       left join tickets t on t.offboard_request_id = o.id
       left join revocation_actions a on a.offboard_request_id = o.id
       group by o.id, u.email, t.external_key, t.url
       order by o.created_at desc
       limit 100`
    );
    return { offboards: rows };
  });

  app.get<{ Params: { id: string } }>("/offboard/:id", async (req, reply) => {
    const id = z.string().uuid().parse(req.params.id);
    const { rows } = await pool.query(
      `select o.id, u.email, o.reason, o.status, o.requested_by, o.approved_by, o.review_id, o.created_at
       from offboard_requests o join users u on u.id = o.user_id where o.id = $1`,
      [id]
    );
    if (!rows[0]) return reply.code(404).send({ error: "offboard request not found" });

    const { rows: actions } = await pool.query(
      `select id, connector_id, type, target, description, status, result, executed_at
       from revocation_actions where offboard_request_id = $1 order by connector_id, target`,
      [id]
    );
    return { ...rows[0], actions };
  });
}
