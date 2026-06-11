import type { FastifyInstance } from "fastify";
import { pool } from "../db/pool.js";

export async function statsRoutes(app: FastifyInstance) {
  app.get("/stats", async () => {
    const [users, offboards, actions, grants, recent] = await Promise.all([
      pool.query(`select status, count(*)::int as count from users group by status`),
      pool.query(`select status, count(*)::int as count from offboard_requests group by status`),
      pool.query(`select status, count(*)::int as count from revocation_actions group by status`),
      pool.query(
        `select connector_id, count(*)::int as count from access_grants
         group by connector_id order by count desc`
      ),
      pool.query(
        `select e.event_type, e.actor, e.payload, e.created_at, u.email
         from evidence_log e
         join review_runs r on r.id = e.review_id
         left join users u on u.id = r.user_id
         order by e.created_at desc limit 15`
      ),
    ]);

    const toMap = (rows: { status: string; count: number }[]) =>
      Object.fromEntries(rows.map((r) => [r.status, r.count]));

    return {
      users: toMap(users.rows),
      offboards: toMap(offboards.rows),
      actions: toMap(actions.rows),
      grantsByConnector: grants.rows,
      recentActivity: recent.rows,
    };
  });

  app.get("/users", async () => {
    const { rows } = await pool.query(
      `select u.id, u.email, u.full_name, u.status, u.created_at,
              (select count(*) from offboard_requests o where o.user_id = u.id)::int as offboard_count,
              (select max(r.started_at) from review_runs r where r.user_id = u.id) as last_review_at
       from users u order by u.created_at desc limit 200`
    );
    return { users: rows };
  });

  app.get("/access-reviews", async () => {
    const { rows } = await pool.query(
      `select r.id, u.email, r.status, r.started_at, r.finished_at,
              count(g.id)::int as grant_count
       from review_runs r
       left join users u on u.id = r.user_id
       left join access_grants g on g.review_id = r.id
       group by r.id, u.email
       order by r.started_at desc limit 100`
    );
    return { reviews: rows };
  });
}
