import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { pool } from "../db/pool.js";
import { migrate } from "../db/migrate.js";
import { createOffboard, approveOffboard, executeOffboard, OffboardError } from "./offboard.js";
import { getEvidence } from "./evidence.js";

let dbUp = false;

beforeAll(async () => {
  try {
    await pool.query("select 1");
    dbUp = true;
    await migrate();
  } catch {
    console.warn("postgres not reachable, skipping offboard integration tests");
  }
});

afterAll(async () => {
  await pool.end();
});

describe("offboard flow", () => {
  const email = `test-${Date.now()}@acme.com`;

  it("creates a plan without executing anything", async (ctx) => {
    if (!dbUp) return ctx.skip();
    const result = await createOffboard(email, "departure", "hr@acme.com");
    expect(result.status).toBe("planned");
    expect(result.actions.length).toBeGreaterThan(0);
    expect(result.ticket.key).toMatch(/^IT-/);

    const { rows } = await pool.query(
      `select status from revocation_actions where offboard_request_id = $1`,
      [result.offboardId]
    );
    expect(rows.every((r) => r.status === "planned")).toBe(true);
  });

  it("rejects execute before approval", async (ctx) => {
    if (!dbUp) return ctx.skip();
    const { offboardId } = await createOffboard(`a-${email}`, "departure", "hr@acme.com");
    await expect(executeOffboard(offboardId, "it@acme.com")).rejects.toThrowError(OffboardError);
  });

  it("rejects self-approval", async (ctx) => {
    if (!dbUp) return ctx.skip();
    const { offboardId } = await createOffboard(`b-${email}`, "departure", "hr@acme.com");
    await expect(approveOffboard(offboardId, "hr@acme.com")).rejects.toThrowError(
      /approver must be different/
    );
  });

  it("approve then execute completes and leaves an evidence trail", async (ctx) => {
    if (!dbUp) return ctx.skip();
    const { offboardId, reviewId } = await createOffboard(`c-${email}`, "role_change", "hr@acme.com");
    await approveOffboard(offboardId, "manager@acme.com");
    const result = await executeOffboard(offboardId, "it@acme.com");
    expect(result.status).toBe("completed");
    expect(result.results.every((r) => r.ok)).toBe(true);

    const events = (await getEvidence(reviewId)).map((e) => e.event_type);
    expect(events).toContain("review.started");
    expect(events).toContain("offboard.planned");
    expect(events).toContain("offboard.approved");
    expect(events).toContain("offboard.finished");
  });

  it("re-execute skips already executed actions", async (ctx) => {
    if (!dbUp) return ctx.skip();
    const { offboardId } = await createOffboard(`d-${email}`, "departure", "hr@acme.com");
    await approveOffboard(offboardId, "manager@acme.com");
    const first = await executeOffboard(offboardId, "it@acme.com");
    expect(first.status).toBe("completed");
    await expect(executeOffboard(offboardId, "it@acme.com")).rejects.toThrowError(
      /cannot execute from status 'completed'/
    );
  });

  it("evidence log refuses updates", async (ctx) => {
    if (!dbUp) return ctx.skip();
    await expect(pool.query(`delete from evidence_log`)).rejects.toThrowError(/append-only/);
  });
});
