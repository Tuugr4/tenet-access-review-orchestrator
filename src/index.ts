import path from "node:path";
import { fileURLToPath } from "node:url";
import Fastify from "fastify";
import fastifyStatic from "@fastify/static";
import { ZodError } from "zod";
import { config } from "./config.js";
import { migrate } from "./db/migrate.js";
import { connectors } from "./connectors/registry.js";
import { userRoutes } from "./routes/users.js";
import { accessReviewRoutes } from "./routes/access-review.js";
import { approvalRoutes } from "./routes/approvals.js";
import { offboardRoutes } from "./routes/offboards.js";
import { statsRoutes } from "./routes/stats.js";
import { OffboardError } from "./services/offboard.js";

const app = Fastify({ logger: true });

app.setErrorHandler((err, _req, reply) => {
  if (err instanceof ZodError) {
    return reply.code(400).send({ error: "validation failed", detail: err.issues });
  }
  if (err instanceof OffboardError) {
    return reply.code(err.statusCode).send({ error: err.message });
  }
  app.log.error(err);
  const detail = err instanceof Error ? err.message : String(err);
  return reply.code(500).send({ error: "internal error", detail });
});

app.get("/connectors/health", async () => {
  const checks = await Promise.all(
    connectors.map(async (c) => ({ connectorId: c.id, ...(await c.healthCheck()) }))
  );
  return { connectors: checks };
});

app.register(fastifyStatic, {
  root: path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "public"),
});

app.register(userRoutes);
app.register(accessReviewRoutes);
app.register(approvalRoutes);
app.register(offboardRoutes);
app.register(statsRoutes);

async function main() {
  await migrate();
  await app.listen({ port: config.PORT, host: "0.0.0.0" });
}

main().catch((err) => {
  app.log.error(err);
  process.exit(1);
});
