import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { collectAccess } from "../services/access-review.js";
import { createOffboard } from "../services/offboard.js";

const offboardBody = z.object({
  email: z.string().email(),
  reason: z.enum(["departure", "role_change"]),
  requestedBy: z.string().min(1),
});

export async function userRoutes(app: FastifyInstance) {
  app.post("/users/offboard", async (req, reply) => {
    const body = offboardBody.parse(req.body);
    const result = await createOffboard(body.email, body.reason, body.requestedBy);
    return reply.code(201).send(result);
  });

  app.get<{ Params: { email: string } }>("/users/:email/access", async (req) => {
    const email = z.string().email().parse(req.params.email);
    const access = await collectAccess(email);
    return {
      email,
      connectors: access,
      totalGrants: access.reduce((n, r) => n + r.grants.length, 0),
    };
  });
}
