import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { startReview, getReviewGrants } from "../services/access-review.js";
import { getEvidence } from "../services/evidence.js";

const startBody = z.object({
  email: z.string().email(),
  actor: z.string().min(1).default("system"),
});

export async function accessReviewRoutes(app: FastifyInstance) {
  app.post("/access-review/start", async (req, reply) => {
    const body = startBody.parse(req.body);
    const { reviewId, access } = await startReview(body.email, body.actor);
    return reply.code(201).send({
      reviewId,
      email: body.email,
      connectors: access.map((r) => ({
        connectorId: r.connectorId,
        found: r.found,
        grantCount: r.grants.length,
        error: r.error,
      })),
    });
  });

  app.get<{ Params: { id: string } }>("/access-review/:id/evidence", async (req, reply) => {
    const id = z.string().uuid().parse(req.params.id);
    const [events, grants] = await Promise.all([getEvidence(id), getReviewGrants(id)]);
    if (events.length === 0 && grants.length === 0) {
      return reply.code(404).send({ error: "review not found" });
    }
    return { reviewId: id, grants, events };
  });
}
