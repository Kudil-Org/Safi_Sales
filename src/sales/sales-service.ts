// Copyright 2026 Lotus AI Works LLC. Proprietary and confidential.

import schema from "../../specs/pipeline-template.schema.json" with { type: "json" };
import type { CalendarClient, DomainEvent, EventSink, GatewayClient, Guid, Lead, Pipeline, PipelineTemplate, QueuedMessage, SalesStore } from "../domain/types.js";
import { SalesError } from "../domain/types.js";
import { guidV7, isGuidV7 } from "../security/guid.js";
import { refuseSecrets } from "../security/secrets.js";
import { recordEvent } from "../events/event-writer.js";
import { validateTemplate } from "./template-validator.js";

interface ServiceDependencies {
  store: SalesStore;
  gateway: GatewayClient;
  eventSink: EventSink;
  calendar: CalendarClient;
  clock?: () => Date;
  instanceLocation?: string;
}

export interface LeadFilter {
  ownerGuid: Guid;
  pipelineGuid: Guid;
  stageId?: string;
  status?: "open" | "closed";
}

function isKnown(value: unknown): boolean {
  if (value === null || value === undefined) return false;
  if (typeof value === "string") return value.trim().length > 0;
  if (Array.isArray(value)) return value.length > 0;
  return true;
}

function stableConfiguration(template: PipelineTemplate) {
  return { business: template.business, pipeline_template_name: template.name, stage_ids: template.stages.map((stage) => stage.id) };
}

export class SalesService {
  private readonly clock: () => Date;
  private readonly createLocks = new Map<string, Promise<void>>();

  constructor(private readonly dependencies: ServiceDependencies) {
    this.clock = dependencies.clock ?? (() => new Date());
  }

  async createPipeline(input: { ownerGuid: Guid; template: unknown; idempotencyKey: Guid; token?: string; parentTemplateGuid?: Guid | null; instanceLocation?: string }): Promise<Pipeline> {
    if (!isGuidV7(input.idempotencyKey)) throw new SalesError("invalid-request", "Idempotency-Key must be a version 7 UUID.", 400);
    try {
      validateTemplate(input.template);
      refuseSecrets(input.template);
    } catch (error) {
      const reason = error instanceof SalesError ? error.code : "invalid-request";
      await recordEvent(this.dependencies.eventSink, {
        time: this.clock(), name: "pipeline.created", outcome: "refused",
        template_guid: null, instance_guid: null, actor_guid: input.ownerGuid, data: { reason },
      });
      throw error;
    }
    const template = structuredClone(input.template);
    const lockName = `${input.ownerGuid}:${input.idempotencyKey}`;
    return this.withLock(lockName, async () => {
      const priorGuid = await this.dependencies.store.getIdempotentPipeline(input.ownerGuid, input.idempotencyKey);
      if (priorGuid) {
        const prior = await this.dependencies.store.getPipeline(priorGuid);
        if (prior) return prior;
      }
      let intent = await this.dependencies.store.getCreationIntent(input.ownerGuid, input.idempotencyKey);
      if (!intent) {
        intent = { templateIdempotencyKey: guidV7(), instanceIdempotencyKey: guidV7() };
        await this.dependencies.store.saveCreationIntent(input.ownerGuid, input.idempotencyKey, intent);
      }
      const templateRecord = await this.dependencies.gateway.registerTemplate({
        name: template.name, schema, template, sourceUri: null, parentTemplateGuid: input.parentTemplateGuid ?? null,
        idempotencyKey: intent.templateIdempotencyKey, token: input.token,
      });
      const instanceRecord = await this.dependencies.gateway.registerInstance({
        name: template.name, templateGuid: templateRecord.guid, configuration: stableConfiguration(template),
        location: input.instanceLocation ?? this.dependencies.instanceLocation ?? "http://127.0.0.1:3000", idempotencyKey: intent.instanceIdempotencyKey, token: input.token,
      });
      const now = this.clock();
      const pipeline: Pipeline = {
        guid: guidV7(now.getTime()), ownerGuid: input.ownerGuid, templateGuid: templateRecord.guid,
        instanceGuid: instanceRecord.guid, template, createdAt: now.toISOString(),
      };
      await this.dependencies.store.savePipeline(pipeline);
      await this.dependencies.store.saveIdempotentPipeline(input.ownerGuid, input.idempotencyKey, pipeline.guid);
      await this.dependencies.store.deleteCreationIntent(input.ownerGuid, input.idempotencyKey);
      await this.event(pipeline, input.ownerGuid, "pipeline.created", "ok", {});
      return pipeline;
    });
  }

  async getPipelineByIdempotency(ownerGuid: Guid, key: Guid): Promise<Pipeline | null> {
    const pipelineGuid = await this.dependencies.store.getIdempotentPipeline(ownerGuid, key);
    return pipelineGuid ? this.dependencies.store.getPipeline(pipelineGuid) : null;
  }

  async listPipelines(ownerGuid: Guid): Promise<Pipeline[]> {
    return this.dependencies.store.listPipelines(ownerGuid);
  }

  async getPipeline(input: { ownerGuid: Guid; pipelineGuid: Guid }) {
    const pipeline = await this.requirePipeline(input.ownerGuid, input.pipelineGuid);
    const leads = await this.dependencies.store.listLeads(pipeline.guid);
    return {
      ...pipeline,
      stages: pipeline.template.stages.map((stage) => ({ ...stage, leadCount: leads.filter((lead) => lead.stageId === stage.id && lead.status === "open").length })),
      leadCount: leads.filter((lead) => lead.status === "open").length,
    };
  }

  async addLead(input: { ownerGuid: Guid; pipelineGuid: Guid; fields: Record<string, unknown> }): Promise<Lead> {
    const pipeline = await this.requirePipeline(input.ownerGuid, input.pipelineGuid);
    refuseSecrets(input.fields);
    this.validateLeadFields(pipeline, input.fields);
    const stage = pipeline.template.stages[0]!;
    const missing = stage.needs.filter((field) => !isKnown(input.fields[field]));
    if (missing.length) throw new SalesError("not-ready", "The lead is missing fields required by its first stage.", 400, { missing });
    const now = this.clock().toISOString();
    const lead: Lead = {
      guid: guidV7(Date.parse(now)), pipelineGuid: pipeline.guid, ownerGuid: input.ownerGuid,
      stageId: stage.id, fields: structuredClone(input.fields), status: "open", closedReason: null,
      createdAt: now, updatedAt: now, lastActivityAt: now, completedFollowUps: [],
    };
    await this.dependencies.store.saveLead(lead);
    await this.event(pipeline, input.ownerGuid, "lead.added", "ok", { lead_guid: lead.guid });
    return lead;
  }

  async setLeadFields(input: { ownerGuid: Guid; pipelineGuid: Guid; leadGuid: Guid; fields: Record<string, unknown> }): Promise<Lead> {
    const pipeline = await this.requirePipeline(input.ownerGuid, input.pipelineGuid);
    const lead = await this.requireLead(input.ownerGuid, pipeline.guid, input.leadGuid);
    this.ensureOpen(lead);
    refuseSecrets(input.fields);
    this.validateLeadFields(pipeline, input.fields);
    const now = this.clock().toISOString();
    lead.fields = { ...lead.fields, ...structuredClone(input.fields) };
    lead.updatedAt = now;
    lead.lastActivityAt = now;
    await this.dependencies.store.saveLead(lead);
    return lead;
  }

  async moveLead(input: { ownerGuid: Guid; pipelineGuid: Guid; leadGuid: Guid }): Promise<Lead> {
    const pipeline = await this.requirePipeline(input.ownerGuid, input.pipelineGuid);
    const lead = await this.requireLead(input.ownerGuid, pipeline.guid, input.leadGuid);
    if (lead.status === "closed") throw new SalesError("lead-closed", "A closed lead cannot be moved.", 409);
    const currentIndex = pipeline.template.stages.findIndex((stage) => stage.id === lead.stageId);
    const nextStage = pipeline.template.stages[currentIndex + 1];
    if (!nextStage) throw new SalesError("no-next-stage", "The lead is already in the last stage.", 409);
    const missing = nextStage.needs.filter((field) => !isKnown(lead.fields[field]));
    if (missing.length) {
      await this.event(pipeline, input.ownerGuid, "move.refused", "refused", { lead_guid: lead.guid, to_stage: nextStage.id, missing: missing.join(",") });
      throw new SalesError("not-ready", "The lead is missing fields required by the next stage.", 400, { missing });
    }
    const fromStage = lead.stageId;
    const now = this.clock().toISOString();
    lead.stageId = nextStage.id;
    lead.updatedAt = now;
    lead.lastActivityAt = now;
    await this.dependencies.store.saveLead(lead);
    await this.event(pipeline, input.ownerGuid, "lead.moved", "ok", { lead_guid: lead.guid, from_stage: fromStage, to_stage: nextStage.id });
    return lead;
  }

  async closeLead(input: { ownerGuid: Guid; pipelineGuid: Guid; leadGuid: Guid; reason: "price" | "timing" | "fit" | "no-response" | "other" | "quiet" }): Promise<Lead> {
    const pipeline = await this.requirePipeline(input.ownerGuid, input.pipelineGuid);
    const lead = await this.requireLead(input.ownerGuid, pipeline.guid, input.leadGuid);
    this.ensureOpen(lead);
    const now = this.clock().toISOString();
    lead.status = "closed";
    lead.closedReason = input.reason;
    lead.updatedAt = now;
    lead.lastActivityAt = now;
    await this.dependencies.store.saveLead(lead);
    await this.event(pipeline, input.ownerGuid, "lead.closed", "ok", { lead_guid: lead.guid, stage: lead.stageId, reason: input.reason });
    return lead;
  }

  async getLead(input: { ownerGuid: Guid; pipelineGuid: Guid; leadGuid: Guid }): Promise<Lead & { stageName: string }> {
    const pipeline = await this.requirePipeline(input.ownerGuid, input.pipelineGuid);
    const lead = await this.requireLead(input.ownerGuid, pipeline.guid, input.leadGuid);
    const stage = pipeline.template.stages.find((entry) => entry.id === lead.stageId)!;
    return { ...lead, stageName: stage.name };
  }

  async listLeads(input: LeadFilter): Promise<Lead[]> {
    const pipeline = await this.requirePipeline(input.ownerGuid, input.pipelineGuid);
    const leads = await this.dependencies.store.listLeads(pipeline.guid);
    return leads.filter((lead) => (!input.stageId || lead.stageId === input.stageId) && (!input.status || lead.status === input.status));
  }

  async bookCall(input: { ownerGuid: Guid; pipelineGuid: Guid; leadGuid: Guid; startsAt: string; token?: string }): Promise<{ bookingId: string; startsAt: string }> {
    const pipeline = await this.requirePipeline(input.ownerGuid, input.pipelineGuid);
    const lead = await this.requireLead(input.ownerGuid, pipeline.guid, input.leadGuid);
    this.ensureOpen(lead);
    try {
      const booking = await this.dependencies.calendar.book({ leadGuid: lead.guid, startsAt: input.startsAt, idempotencyKey: guidV7(this.clock().getTime()) });
      const now = this.clock().toISOString();
      lead.updatedAt = now;
      lead.lastActivityAt = now;
      await this.dependencies.store.saveLead(lead);
      await this.event(pipeline, input.ownerGuid, "call.booked", "ok", { lead_guid: lead.guid });
      return booking;
    } catch (error) {
      await this.event(pipeline, input.ownerGuid, "call.booked", "failed", { lead_guid: lead.guid });
      throw error;
    }
  }

  async runFollowUps(input: { now?: Date } = {}): Promise<{ sent: number; closed: number }> {
    const now = input.now ?? this.clock();
    let sent = 0;
    let closed = 0;
    for (const pipeline of await this.dependencies.store.listAllPipelines()) {
      for (const lead of await this.dependencies.store.listLeads(pipeline.guid)) {
        if (lead.status !== "open") continue;
        const stage = pipeline.template.stages.find((entry) => entry.id === lead.stageId);
        if (!stage) continue;
        const quietDays = Math.floor((now.getTime() - Date.parse(lead.lastActivityAt)) / 86_400_000);
        for (const [index, followUp] of stage.follow_ups.entries()) {
          const key = `${stage.id}:${index}`;
          if (lead.completedFollowUps.includes(key) || quietDays < followUp.after_quiet_days) continue;
          lead.completedFollowUps.push(key);
          if (followUp.action === "remind") {
            if (followUp.message) {
              await this.send_chat_message({
                pipelineGuid: pipeline.guid, leadGuid: lead.guid, stageId: stage.id,
                body: followUp.message, now,
              });
              await this.event(pipeline, null, "follow_up.sent", "ok", { lead_guid: lead.guid, stage: stage.id });
              sent += 1;
            }
          } else {
            lead.status = "closed";
            lead.closedReason = "quiet";
            lead.updatedAt = now.toISOString();
            lead.lastActivityAt = now.toISOString();
            await this.event(pipeline, null, "lead.closed", "ok", { lead_guid: lead.guid, stage: stage.id, reason: "quiet" });
            closed += 1;
            break;
          }
        }
        await this.dependencies.store.saveLead(lead);
      }
    }
    return { sent, closed };
  }

  async listMessages(input: { ownerGuid: Guid; pipelineGuid: Guid; leadGuid?: Guid }) {
    await this.requirePipeline(input.ownerGuid, input.pipelineGuid);
    return this.dependencies.store.listMessages(input.pipelineGuid, input.leadGuid);
  }

  /**
   * Queues a follow-up message for Safi Chat. This is the single place to update when Safi Chat is supplied.
   */
  async send_chat_message(input: { pipelineGuid: Guid; leadGuid: Guid; stageId: string; body: string; now?: Date }): Promise<QueuedMessage> {
    const timestamp = input.now ?? this.clock();
    const message: QueuedMessage = {
      guid: guidV7(timestamp.getTime()),
      pipelineGuid: input.pipelineGuid,
      leadGuid: input.leadGuid,
      stageId: input.stageId,
      body: input.body,
      createdAt: timestamp.toISOString(),
      status: "waiting",
    };
    await this.dependencies.store.saveMessage(message);
    return message;
  }

  private async withLock<T>(key: string, fn: () => Promise<T>): Promise<T> {
    const previous = this.createLocks.get(key) ?? Promise.resolve();
    let release!: () => void;
    const lock = new Promise<void>((resolve) => { release = resolve; });
    const tail = previous.then(() => lock);
    this.createLocks.set(key, tail);
    await previous;
    try { return await fn(); } finally {
      release();
      if (this.createLocks.get(key) === tail) this.createLocks.delete(key);
    }
  }

  private validateLeadFields(pipeline: Pipeline, fields: Record<string, unknown>) {
    const allowed = new Set(pipeline.template.lead_fields.map((field) => field.id));
    const unknown = Object.keys(fields).filter((field) => !allowed.has(field));
    if (unknown.length) throw new SalesError("invalid-request", "Lead fields must be declared by the Template.", 400, { unknown });
  }

  private async requirePipeline(ownerGuid: Guid, pipelineGuid: Guid): Promise<Pipeline> {
    const pipeline = await this.dependencies.store.getPipeline(pipelineGuid);
    if (!pipeline || pipeline.ownerGuid !== ownerGuid) throw new SalesError("not-found", "Pipeline not found.", 404);
    return pipeline;
  }

  private async requireLead(ownerGuid: Guid, pipelineGuid: Guid, leadGuid: Guid): Promise<Lead> {
    const lead = await this.dependencies.store.getLead(leadGuid);
    if (!lead || lead.ownerGuid !== ownerGuid || lead.pipelineGuid !== pipelineGuid) throw new SalesError("not-found", "Lead not found.", 404);
    return lead;
  }

  private ensureOpen(lead: Lead) {
    if (lead.status === "closed") throw new SalesError("lead-closed", "A closed lead cannot be changed.", 409);
  }

  private async event(pipeline: Pipeline, actorGuid: Guid | null, name: string, outcome: DomainEvent["outcome"], data: DomainEvent["data"]) {
    await recordEvent(this.dependencies.eventSink, {
      time: this.clock(), name, outcome, template_guid: pipeline.templateGuid, instance_guid: pipeline.instanceGuid,
      actor_guid: actorGuid, data,
    });
  }
}

