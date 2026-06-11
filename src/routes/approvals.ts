import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { approveOffboard, executeOffboard } from "../services/offboard.js";

export async function approvalRoutes(app: FastifyInstance) {
  app.post<{ Params: { id: string } }>("/offboard/:id/approve", async (req) => {
    const id = z.string().uuid().parse(req.params.id);
    const body = z.object({ approvedBy: z.string().min(1) }).parse(req.body);
    return approveOffboard(id, body.approvedBy);
  });

  app.post<{ Params: { id: string } }>("/offboard/:id/execute", async (req) => {
    const id = z.string().uuid().parse(req.params.id);
    const body = z.object({ actor: z.string().min(1) }).parse(req.body ?? {});
    return executeOffboard(id, body.actor);
  });
}
