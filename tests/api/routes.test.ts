import { afterAll, beforeAll, describe, expect, it } from "vitest";
import Fastify from "fastify";
import lotusPipeline from "../../specs/lotus-pipeline.pipeline-template.json" with { type: "json" };
import type { DomainEvent } from "../../src/domain/types.js";
import { LocalCalnodeClient } from "../../src/adapters/calendar.js";
import { LocalGatewayClient } from "../../src/adapters/gateway.js";
import { SalesService } from "../../src/sales/sales-service.js";
import { InMemorySalesStore } from "../../src/storage/memory-store.js";
import { registerApiRoutes } from "../../src/api/routes.js";
import { sendProblem } from "../../src/server.js";
import { registerChatRoute } from "../../src/ai/chat.js";
import type { AppConfig } from "../../src/config.js";
import { scanProjectSecrets } from "../../scripts/scan-secrets.js";

const ownerGuid = "019b0ef0-0000-7000-8000-000000000099";
const token = `local:${ownerGuid}`;
const auth = { authorization: `Bearer ${token}` };
const events: DomainEvent[] = [];
const store = new InMemorySalesStore();
const gateway = new LocalGatewayClient();
let currentTime = new Date("2026-12-10T12:00:00.000Z");
const service = new SalesService({
  store, gateway, calendar: new LocalCalnodeClient(), clock: () => new Date(currentTime),
  eventSink: { write: async (event) => { events.push(event); } },
});
const app = Fastify({ logger: false });
app.setErrorHandler((error, request, reply) => sendProblem(error as Error & { statusCode?: number; code?: string; details?: Record<string, unknown> }, request, reply));

beforeAll(async () => {
  await registerApiRoutes(app, { service, gateway, auth: { mode: "local" }, allowTestClock: true });
  await registerChatRoute(app, { service, auth: { mode: "local" }, config: { litellmModel: "standard", dataFile: "data/test.json", publicServiceUrl: "http://127.0.0.1:3000", authMode: "local", host: "127.0.0.1", port: 3000, nodeEnv: "test", allowTestClock: true } as AppConfig });
  await app.ready();
});
afterAll(async () => { await app.close(); });

function createRequest(key = "019b0ef0-0000-7000-8000-000000000201", template: unknown = lotusPipeline) {
  return app.inject({ method: "POST", url: "/api/pipelines", headers: { ...auth, "Idempotency-Key": key }, payload: { template } });
}

describe("Safi Sales API", () => {
  it("A02 creates a pipeline from a Workshop conversation alone", async () => {
    const response = await app.inject({ method: "POST", url: "/api/chat", headers: auth, payload: { messages: [{ role: "user", parts: [{ type: "text", text: "Create a pipeline for Lotus AI Works" }] }] } });
    expect(response.statusCode).toBe(200);
    const match = response.body.match(/Pipeline GUID: ([0-9a-f-]{36})/i);
    expect(match).not.toBeNull();
    const pipeline = await service.getPipeline({ ownerGuid, pipelineGuid: match![1]! });
    expect(pipeline.template.name).toBe("Lotus AI Works pipeline");
  });

  it("A01 registers a valid Template and refuses an invalid one", async () => {
    const valid = await createRequest("019b0ef0-0000-7000-8000-000000000201");
    expect(valid.statusCode).toBe(201);
    const invalidTemplate = structuredClone(lotusPipeline);
    delete (invalidTemplate as Partial<typeof lotusPipeline>).stages;
    const invalid = await createRequest("019b0ef0-0000-7000-8000-000000000202", invalidTemplate);
    expect(invalid.statusCode).toBe(400);
    expect(invalid.json().type).toBe("template-fails-schema");
  });

  it("A03 returns the same pipeline for a repeated idempotency key", async () => {
    const key = "019b0ef0-0000-7000-8000-000000000203";
    const first = await createRequest(key);
    const second = await createRequest(key);
    expect(first.statusCode).toBe(201);
    expect(second.statusCode).toBe(200);
    expect(second.json().guid).toBe(first.json().guid);
  });

  it("A04 creates a new Template version with its parent while leaving the old pipeline unchanged", async () => {
    const originalKey = "019b0ef0-0000-7000-8000-000000000204";
    const original = await createRequest(originalKey);
    const updated = structuredClone(lotusPipeline);
    updated.stages.push({ id: "renewal", name: "Renewal", enter_when: "The service is renewed", needs: [], follow_ups: [] });
    const next = await app.inject({ method: "POST", url: "/api/pipelines", headers: { ...auth, "Idempotency-Key": "019b0ef0-0000-7000-8000-000000000205" }, payload: { template: updated, parent_template_guid: original.json().templateGuid } });
    expect(next.statusCode).toBe(201);
    expect((await gateway.getTemplate(next.json().templateGuid, token)).parent_template_guid).toBe(original.json().templateGuid);
    expect((await app.inject({ method: "GET", url: `/api/pipelines/${original.json().guid}`, headers: auth })).json().stages).toHaveLength(9);
    expect((await app.inject({ method: "GET", url: `/api/pipelines/${next.json().guid}`, headers: auth })).json().stages).toHaveLength(10);
  });

  it("A05 hides one owner's pipeline from another signed-in owner", async () => {
    const created = await createRequest("019b0ef0-0000-7000-8000-000000000206");
    const response = await app.inject({ method: "GET", url: `/api/pipelines/${created.json().guid}`, headers: { authorization: "Bearer local:019b0ef0-0000-7000-8000-000000000098" } });
    expect(response.statusCode).toBe(404);
    expect(response.json().type).toBe("not-found");
  });

  it("A06 refuses secret-shaped lead fields", async () => {
    const created = await createRequest("019b0ef0-0000-7000-8000-000000000207");
    const secretShaped = ["sk", "live", "0123456789abcdefghijkl"].join("_");
    const response = await app.inject({ method: "POST", url: `/api/pipelines/${created.json().guid}/leads`, headers: auth, payload: { fields: { who: "Made-up Co", "wants-handled": "Support", "access-token": secretShaped } } });
    expect(response.statusCode).toBe(400);
    expect(response.json().type).toBe("secret-found");
  });

  it("A11 refuses an unready move and names each missing field", async () => {
    const created = await createRequest("019b0ef0-0000-7000-8000-000000000208");
    const lead = await app.inject({ method: "POST", url: `/api/pipelines/${created.json().guid}/leads`, headers: auth, payload: { fields: { who: "Made-up Co", "wants-handled": "Support" } } });
    await app.inject({ method: "POST", url: `/api/pipelines/${created.json().guid}/leads/${lead.json().guid}/book-call`, headers: auth, payload: { starts_at: "2026-12-11T10:00:00Z" } });
    await app.inject({ method: "PATCH", url: `/api/pipelines/${created.json().guid}/leads/${lead.json().guid}/fields`, headers: auth, payload: { fields: { "call-held": true } } });
    await app.inject({ method: "POST", url: `/api/pipelines/${created.json().guid}/leads/${lead.json().guid}/move`, headers: auth });
    const refused = await app.inject({ method: "POST", url: `/api/pipelines/${created.json().guid}/leads/${lead.json().guid}/move`, headers: auth });
    expect(refused.statusCode).toBe(400);
    expect(refused.json().errors.map((error: { message: string }) => error.message)).toEqual([
      "Missing required field: channels", "Missing required field: success", "Missing required field: decider",
    ]);
  });

  it("A17 books a call in the configured calendar adapter", async () => {
    const created = await createRequest("019b0ef0-0000-7000-8000-000000000209");
    const lead = await app.inject({ method: "POST", url: `/api/pipelines/${created.json().guid}/leads`, headers: auth, payload: { fields: { who: "Made-up Co", "wants-handled": "Support" } } });
    const response = await app.inject({ method: "POST", url: `/api/pipelines/${created.json().guid}/leads/${lead.json().guid}/book-call`, headers: auth, payload: { starts_at: "2026-12-11T10:00:00Z" } });
    expect(response.statusCode).toBe(201);
    expect(response.json().bookingId).toMatch(/^local-/);
  });

  it("A21 records only identifiers and safe event data", async () => {
    const created = await createRequest("019b0ef0-0000-7000-8000-000000000210");
    const lead = await app.inject({ method: "POST", url: `/api/pipelines/${created.json().guid}/leads`, headers: auth, payload: { fields: { who: "PII-MUST-NOT-LEAK", "wants-handled": "Private request string" } } });
    const related = events.filter((event) => event.instance_guid === created.json().instanceGuid);
    expect(JSON.stringify(related)).not.toContain("PII-MUST-NOT-LEAK");
    expect(JSON.stringify(related)).not.toContain("Private request string");
    expect(related.some((event) => event.data.lead_guid === lead.json().guid)).toBe(true);
  });

  it("A10 takes a made-up lead through all nine stages in order", async () => {
    const created = await createRequest("019b0ef0-0000-7000-8000-000000000212");
    const leadResponse = await app.inject({ method: "POST", url: `/api/pipelines/${created.json().guid}/leads`, headers: auth, payload: { fields: { who: "Made-up lead", "wants-handled": "Inbox support" } } });
    const leadGuid = leadResponse.json().guid as string;
    const detail = (await app.inject({ method: "GET", url: `/api/pipelines/${created.json().guid}`, headers: auth })).json();
    for (let index = 1; index < detail.stages.length; index += 1) {
      const stage = detail.stages[index];
      const lead = (await app.inject({ method: "GET", url: `/api/pipelines/${created.json().guid}/leads/${leadGuid}`, headers: auth })).json();
      const needed = Object.fromEntries(stage.needs.filter((key: string) => !Object.hasOwn(lead.fields, key)).map((key: string) => [key, key === "call-held" || key === "aws-access" || key === "engagement-started" ? true : key === "channels" ? ["email"] : `made-up ${key}`]));
      if (Object.keys(needed).length) await app.inject({ method: "PATCH", url: `/api/pipelines/${created.json().guid}/leads/${leadGuid}/fields`, headers: auth, payload: { fields: needed } });
      const moved = await app.inject({ method: "POST", url: `/api/pipelines/${created.json().guid}/leads/${leadGuid}/move`, headers: auth, payload: { stage_id: detail.stages.at(-1).id } });
      expect(moved.statusCode).toBe(200);
      expect(moved.json().stageId).toBe(stage.id);
    }
    expect((await app.inject({ method: "GET", url: `/api/pipelines/${created.json().guid}/leads/${leadGuid}`, headers: auth })).json().stageId).toBe("running");
  });

  it("A12 accepts no stage target and advances exactly one stage", async () => {
    const created = await createRequest("019b0ef0-0000-7000-8000-000000000213");
    const lead = await app.inject({ method: "POST", url: `/api/pipelines/${created.json().guid}/leads`, headers: auth, payload: { fields: { who: "Step lead", "wants-handled": "Inbox" } } });
    await app.inject({ method: "PATCH", url: `/api/pipelines/${created.json().guid}/leads/${lead.json().guid}/fields`, headers: auth, payload: { fields: { "call-held": true } } });
    const response = await app.inject({ method: "POST", url: `/api/pipelines/${created.json().guid}/leads/${lead.json().guid}/move`, headers: auth, payload: { stage_id: "running" } });
    expect(response.statusCode).toBe(200);
    expect(response.json().stageId).toBe("free-consultation");
  });

  it("A13 and A14 enqueue a reminder once at two days and close as quiet at seven", async () => {
    currentTime = new Date("2026-12-10T12:00:00.000Z");
    const created = await createRequest("019b0ef0-0000-7000-8000-000000000214");
    const lead = await app.inject({ method: "POST", url: `/api/pipelines/${created.json().guid}/leads`, headers: auth, payload: { fields: { who: "Follow-up lead", "wants-handled": "Inbox", "call-held": true, channels: ["email"], success: "Faster replies", decider: "Owner" } } });
    await app.inject({ method: "POST", url: `/api/pipelines/${created.json().guid}/leads/${lead.json().guid}/move`, headers: auth });
    await app.inject({ method: "POST", url: `/api/pipelines/${created.json().guid}/leads/${lead.json().guid}/move`, headers: auth });
    const runAt = async (now: string) => app.inject({ method: "POST", url: "/api/jobs/run-follow-ups", headers: auth, payload: { now } });
    const first = await runAt("2026-12-12T12:00:00Z");
    const repeated = await runAt("2026-12-12T12:00:00Z");
    expect(first.json().sent).toBe(1);
    expect(repeated.json().sent).toBe(0);
    expect((await app.inject({ method: "GET", url: `/api/pipelines/${created.json().guid}/messages`, headers: auth })).json()).toHaveLength(1);
    const closed = await runAt("2026-12-17T12:00:00Z");
    expect(closed.json().closed).toBe(1);
    expect((await app.inject({ method: "GET", url: `/api/pipelines/${created.json().guid}/leads/${lead.json().guid}`, headers: auth })).json().closedReason).toBe("quiet");
  });

  it("A15 does not follow up in a stage that defines no follow-ups", async () => {
    currentTime = new Date("2026-12-10T12:00:00.000Z");
    const created = await createRequest("019b0ef0-0000-7000-8000-000000000215");
    const lead = await app.inject({ method: "POST", url: `/api/pipelines/${created.json().guid}/leads`, headers: auth, payload: { fields: { who: "Enquiry lead", "wants-handled": "Support" } } });
    const response = await app.inject({ method: "POST", url: "/api/jobs/run-follow-ups", headers: auth, payload: { now: "2027-01-01T12:00:00Z" } });
    expect(response.json().sent).toBe(0);
    expect(response.json().closed).toBe(0);
    expect((await app.inject({ method: "GET", url: `/api/pipelines/${created.json().guid}/leads/${lead.json().guid}`, headers: auth })).json().status).toBe("open");
  });

  it("A16 resets quiet time when a field is recorded", async () => {
    currentTime = new Date("2026-12-10T12:00:00.000Z");
    const created = await createRequest("019b0ef0-0000-7000-8000-000000000216");
    const lead = await app.inject({ method: "POST", url: `/api/pipelines/${created.json().guid}/leads`, headers: auth, payload: { fields: { who: "Activity lead", "wants-handled": "Support", "call-held": true, channels: ["email"], success: "Replies", decider: "Owner" } } });
    await app.inject({ method: "POST", url: `/api/pipelines/${created.json().guid}/leads/${lead.json().guid}/move`, headers: auth });
    await app.inject({ method: "POST", url: `/api/pipelines/${created.json().guid}/leads/${lead.json().guid}/move`, headers: auth });
    currentTime = new Date("2026-12-11T12:00:00.000Z");
    await app.inject({ method: "PATCH", url: `/api/pipelines/${created.json().guid}/leads/${lead.json().guid}/fields`, headers: auth, payload: { fields: { "proposal-sent": true } } });
    const runAt = async (now: string) => app.inject({ method: "POST", url: "/api/jobs/run-follow-ups", headers: auth, payload: { now } });
    expect((await runAt("2026-12-12T12:00:00Z")).json().sent).toBe(0);
    expect((await runAt("2026-12-13T12:00:00Z")).json().sent).toBe(1);
  });

  it("A18 records a lost reason and closed leads cannot move", async () => {
    const created = await createRequest("019b0ef0-0000-7000-8000-000000000217");
    const lead = await app.inject({ method: "POST", url: `/api/pipelines/${created.json().guid}/leads`, headers: auth, payload: { fields: { who: "Lost lead", "wants-handled": "Support" } } });
    const closed = await app.inject({ method: "POST", url: `/api/pipelines/${created.json().guid}/leads/${lead.json().guid}/close`, headers: auth, payload: { reason: "timing" } });
    expect(closed.json().closedReason).toBe("timing");
    const moved = await app.inject({ method: "POST", url: `/api/pipelines/${created.json().guid}/leads/${lead.json().guid}/move`, headers: auth });
    expect(moved.statusCode).toBe(409);
    expect(moved.json().status).toBe(409);
    expect(moved.json().title).toBe("A closed lead cannot be moved.");
  });

  it("A19 runs a second business Template through the same service", async () => {
    const harbour = (await import("../../specs/harbour-kettles.pipeline-template.json", { with: { type: "json" } })).default;
    const response = await createRequest("019b0ef0-0000-7000-8000-000000000218", harbour);
    expect(response.statusCode).toBe(201);
    const pipeline = await app.inject({ method: "GET", url: `/api/pipelines/${response.json().guid}`, headers: auth });
    expect(pipeline.json().template.business).toBe("harbour-kettles");
    expect(pipeline.json().stages.map((stage: { id: string }) => stage.id)).toEqual(["new-request", "product-identified", "resolved"]);
    expect((await gateway.getTemplate(response.json().templateGuid, token)).parent_template_guid).toBeNull();
  });

  it("A20 refuses a Template whose stage requirement is undefined", async () => {
    const contradictory = structuredClone(lotusPipeline);
    contradictory.stages[0]!.needs = ["unknown-field"];
    const response = await createRequest("019b0ef0-0000-7000-8000-000000000219", contradictory);
    expect(response.statusCode).toBe(400);
    expect(response.json().type).toBe("template-fails-schema");
  });

  it("A22 keeps leads isolated between two pipelines", async () => {
    const first = await createRequest("019b0ef0-0000-7000-8000-000000000220");
    const second = await createRequest("019b0ef0-0000-7000-8000-000000000221");
    await app.inject({ method: "POST", url: `/api/pipelines/${first.json().guid}/leads`, headers: auth, payload: { fields: { who: "First pipeline", "wants-handled": "Support" } } });
    const firstLeads = await app.inject({ method: "GET", url: `/api/pipelines/${first.json().guid}/leads`, headers: auth });
    const secondLeads = await app.inject({ method: "GET", url: `/api/pipelines/${second.json().guid}/leads`, headers: auth });
    expect(firstLeads.json()).toHaveLength(1);
    expect(secondLeads.json()).toHaveLength(0);
  });

  it("A07 refuses unknown lead fields", async () => {
    const created = await createRequest("019b0ef0-0000-7000-8000-000000000222");
    const response = await app.inject({ method: "POST", url: `/api/pipelines/${created.json().guid}/leads`, headers: auth, payload: { fields: { who: "Field test", "wants-handled": "Support", undeclared: "value" } } });
    expect(response.statusCode).toBe(400);
    expect(response.json().type).toBe("invalid-request");
  });

  it("A07 refuses updates to a closed lead", async () => {
    const created = await createRequest("019b0ef0-0000-7000-8000-000000000223");
    const lead = await app.inject({ method: "POST", url: `/api/pipelines/${created.json().guid}/leads`, headers: auth, payload: { fields: { who: "Closed test", "wants-handled": "Support" } } });
    await app.inject({ method: "POST", url: `/api/pipelines/${created.json().guid}/leads/${lead.json().guid}/close`, headers: auth, payload: { reason: "fit" } });
    const response = await app.inject({ method: "PATCH", url: `/api/pipelines/${created.json().guid}/leads/${lead.json().guid}/fields`, headers: auth, payload: { fields: { decision: "accepted" } } });
    expect(response.statusCode).toBe(409);
  });

  it("A07 refuses duplicate IDs in a Template", async () => {
    const duplicate = structuredClone(lotusPipeline);
    duplicate.lead_fields.push({ ...duplicate.lead_fields[0]! });
    const response = await createRequest("019b0ef0-0000-7000-8000-000000000224", duplicate);
    expect(response.statusCode).toBe(400);
    expect(response.json().type).toBe("template-fails-schema");
  });

  it("A23 scans project text files and reports no key-shaped credentials", async () => {
    expect(await scanProjectSecrets()).toEqual([]);
  });

  it("requires sign-in for user operations", async () => {
    const response = await app.inject({ method: "POST", url: "/api/pipelines", headers: { "Idempotency-Key": "019b0ef0-0000-7000-8000-000000000211" }, payload: { template: lotusPipeline } });
    expect(response.statusCode).toBe(401);
    expect(response.json().type).toBe("not-signed-in");
  });
});

