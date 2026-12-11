import { describe, expect, it } from "vitest";
import { InMemorySalesStore } from "../../src/storage/memory-store.js";
import { SalesService } from "../../src/sales/sales-service.js";
import lotusPipeline from "../../specs/lotus-pipeline.pipeline-template.json" with { type: "json" };

const ownerGuid = "019b0ef0-0000-7000-8000-000000000001";

function makeService(now = new Date("2026-12-10T12:00:00.000Z")) {
  let currentTime = new Date(now);
  const store = new InMemorySalesStore();
  const events: Array<Record<string, unknown>> = [];
  const service = new SalesService({
    store,
    clock: () => new Date(currentTime),
    gateway: {
      registerTemplate: async () => ({ guid: "019b0ef0-0000-7000-8000-000000000010" }),
      registerInstance: async () => ({ guid: "019b0ef0-0000-7000-8000-000000000011" }),
    },
    eventSink: { write: async (event) => { events.push(event as unknown as Record<string, unknown>); } },
    calendar: { book: async () => ({ bookingId: "booking-1", startsAt: "2026-12-11T10:00:00Z" }) },
  });
  return { service, store, events, setTime: (value: Date) => { currentTime = new Date(value); } };
}

describe("Safi Sales pipeline rules", () => {
  it("creates a pipeline from a valid registered Template and is idempotent", async () => {
    const { service, store } = makeService();
    const first = await service.createPipeline({ ownerGuid, template: lotusPipeline, idempotencyKey: "019b0ef0-0000-7000-8000-000000000020" });
    const repeated = await service.createPipeline({ ownerGuid, template: lotusPipeline, idempotencyKey: "019b0ef0-0000-7000-8000-000000000020" });

    expect(first.guid).toBe(repeated.guid);
    expect(store.pipelineCount()).toBe(1);
    expect((await service.getPipeline({ ownerGuid, pipelineGuid: first.guid })).stages).toHaveLength(9);
  });

  it("rejects a Template whose stage requires a field it does not define", async () => {
    const { service } = makeService();
    const inconsistent = structuredClone(lotusPipeline);
    inconsistent.stages[0]!.needs = ["missing-field"];

    await expect(service.createPipeline({ ownerGuid, template: inconsistent, idempotencyKey: "019b0ef0-0000-7000-8000-000000000021" }))
      .rejects.toMatchObject({ code: "template-fails-schema" });
  });

  it("adds leads only when the first stage requirements are known", async () => {
    const { service } = makeService();
    const pipeline = await service.createPipeline({ ownerGuid, template: lotusPipeline, idempotencyKey: "019b0ef0-0000-7000-8000-000000000022" });

    await expect(service.addLead({ ownerGuid, pipelineGuid: pipeline.guid, fields: { who: "Example Co" } }))
      .rejects.toMatchObject({ code: "not-ready", details: { missing: ["wants-handled"] } });
    const lead = await service.addLead({ ownerGuid, pipelineGuid: pipeline.guid, fields: { who: "Example Co", "wants-handled": "Support inbox" } });
    expect(lead.stageId).toBe("enquiry");
  });

  it("moves one stage forward and refuses a move with missing fields without changing state", async () => {
    const { service } = makeService();
    const pipeline = await service.createPipeline({ ownerGuid, template: lotusPipeline, idempotencyKey: "019b0ef0-0000-7000-8000-000000000023" });
    const lead = await service.addLead({ ownerGuid, pipelineGuid: pipeline.guid, fields: { who: "Example Co", "wants-handled": "Support inbox" } });
    await service.bookCall({ ownerGuid, pipelineGuid: pipeline.guid, leadGuid: lead.guid, startsAt: "2026-12-11T10:00:00Z" });
    await service.setLeadFields({ ownerGuid, pipelineGuid: pipeline.guid, leadGuid: lead.guid, fields: { "call-held": true } });
    await service.moveLead({ ownerGuid, pipelineGuid: pipeline.guid, leadGuid: lead.guid });

    await expect(service.moveLead({ ownerGuid, pipelineGuid: pipeline.guid, leadGuid: lead.guid }))
      .rejects.toMatchObject({ code: "not-ready", details: { missing: ["channels", "success", "decider"] } });
    expect((await service.getLead({ ownerGuid, pipelineGuid: pipeline.guid, leadGuid: lead.guid })).stageId).toBe("free-consultation");
  });

  it("refuses secret-shaped lead fields and keeps lead details out of events", async () => {
    const { service, events } = makeService();
    const pipeline = await service.createPipeline({ ownerGuid, template: lotusPipeline, idempotencyKey: "019b0ef0-0000-7000-8000-000000000024" });
    const lead = await service.addLead({ ownerGuid, pipelineGuid: pipeline.guid, fields: { who: "Example Co", "wants-handled": "Support inbox" } });

    const secretShaped = ["sk", "live", "12345678901234567890"].join("_");
    await expect(service.setLeadFields({ ownerGuid, pipelineGuid: pipeline.guid, leadGuid: lead.guid, fields: { token: secretShaped } }))
      .rejects.toMatchObject({ code: "secret-found" });
    expect(JSON.stringify(events)).not.toContain("Example Co");
    expect(JSON.stringify(events)).not.toContain("Support inbox");
  });

  it("sends each configured follow-up once and closes a quiet lead at seven days", async () => {
    let now = new Date("2026-12-10T12:00:00.000Z");
    const { service, store, setTime } = makeService(now);
    const pipeline = await service.createPipeline({ ownerGuid, template: lotusPipeline, idempotencyKey: "019b0ef0-0000-7000-8000-000000000025" });
    const lead = await service.addLead({ ownerGuid, pipelineGuid: pipeline.guid, fields: { who: "Example Co", "wants-handled": "Support inbox" } });
    await service.setLeadFields({ ownerGuid, pipelineGuid: pipeline.guid, leadGuid: lead.guid, fields: { "call-held": true, channels: ["email"], success: "Faster replies", decider: "Owner" } });
    await service.moveLead({ ownerGuid, pipelineGuid: pipeline.guid, leadGuid: lead.guid });
    await service.moveLead({ ownerGuid, pipelineGuid: pipeline.guid, leadGuid: lead.guid });

    now = new Date("2026-12-12T12:00:00.000Z"); setTime(now);
    const first = await service.runFollowUps({ now });
    const second = await service.runFollowUps({ now });
    expect(first.sent).toBe(1);
    expect(second.sent).toBe(0);
    expect(store.messageCount()).toBe(1);

    now = new Date("2026-12-17T12:00:00.000Z"); setTime(now);
    await service.runFollowUps({ now });
    expect((await service.getLead({ ownerGuid, pipelineGuid: pipeline.guid, leadGuid: lead.guid })).status).toBe("closed");
  });

  it("does not allow one owner to read another owner's pipeline", async () => {
    const { service } = makeService();
    const pipeline = await service.createPipeline({ ownerGuid, template: lotusPipeline, idempotencyKey: "019b0ef0-0000-7000-8000-000000000026" });
    await expect(service.getPipeline({ ownerGuid: "019b0ef0-0000-7000-8000-000000000099", pipelineGuid: pipeline.guid }))
      .rejects.toMatchObject({ code: "not-found" });
  });
});
