// Copyright 2026 Lotus AI Works LLC. Proprietary and confidential.

import type { CreationIntent, Guid, Lead, Pipeline, QueuedMessage, SalesStore } from "../domain/types.js";

export interface MemorySnapshot {
  pipelines: Pipeline[];
  leads: Lead[];
  messages: QueuedMessage[];
  idempotency: Array<[string, Guid]>;
  intents: Array<[string, CreationIntent]>;
}

export class InMemorySalesStore implements SalesStore {
  private readonly pipelines = new Map<Guid, Pipeline>();
  private readonly leads = new Map<Guid, Lead>();
  private readonly messages = new Map<Guid, QueuedMessage>();
  private readonly idempotency = new Map<string, Guid>();
  private readonly intents = new Map<string, CreationIntent>();

  constructor(snapshot?: MemorySnapshot) {
    for (const item of snapshot?.pipelines ?? []) this.pipelines.set(item.guid, structuredClone(item));
    for (const item of snapshot?.leads ?? []) this.leads.set(item.guid, structuredClone(item));
    for (const item of snapshot?.messages ?? []) this.messages.set(item.guid, structuredClone(item));
    for (const [key, value] of snapshot?.idempotency ?? []) this.idempotency.set(key, value);
    for (const [key, value] of snapshot?.intents ?? []) this.intents.set(key, value);
  }

  snapshot(): MemorySnapshot {
    return {
      pipelines: structuredClone([...this.pipelines.values()]),
      leads: structuredClone([...this.leads.values()]),
      messages: structuredClone([...this.messages.values()]),
      idempotency: [...this.idempotency.entries()],
      intents: structuredClone([...this.intents.entries()]),
    };
  }

  async getPipeline(guid: Guid) { return this.pipelines.get(guid) ?? null; }
  async savePipeline(pipeline: Pipeline) { this.pipelines.set(pipeline.guid, structuredClone(pipeline)); }
  async listPipelines(ownerGuid: Guid) { return [...this.pipelines.values()].filter((item) => item.ownerGuid === ownerGuid).map((item) => structuredClone(item)); }
  async listAllPipelines() { return [...this.pipelines.values()].map((item) => structuredClone(item)); }
  async getIdempotentPipeline(ownerGuid: Guid, key: Guid) { return this.idempotency.get(`${ownerGuid}:${key}`) ?? null; }
  async saveIdempotentPipeline(ownerGuid: Guid, key: Guid, pipelineGuid: Guid) { this.idempotency.set(`${ownerGuid}:${key}`, pipelineGuid); }
  async getCreationIntent(ownerGuid: Guid, key: Guid) { return this.intents.get(`${ownerGuid}:${key}`) ?? null; }
  async saveCreationIntent(ownerGuid: Guid, key: Guid, intent: CreationIntent) { this.intents.set(`${ownerGuid}:${key}`, intent); }
  async deleteCreationIntent(ownerGuid: Guid, key: Guid) { this.intents.delete(`${ownerGuid}:${key}`); }
  async getLead(guid: Guid) { return this.leads.get(guid) ?? null; }
  async saveLead(lead: Lead) { this.leads.set(lead.guid, structuredClone(lead)); }
  async listLeads(pipelineGuid: Guid) { return [...this.leads.values()].filter((item) => item.pipelineGuid === pipelineGuid).map((item) => structuredClone(item)); }
  async saveMessage(message: QueuedMessage) { this.messages.set(message.guid, structuredClone(message)); }
  async listMessages(pipelineGuid: Guid, leadGuid?: Guid) {
    return [...this.messages.values()].filter((item) => item.pipelineGuid === pipelineGuid && (!leadGuid || item.leadGuid === leadGuid)).map((item) => structuredClone(item));
  }

  pipelineCount() { return this.pipelines.size; }
  messageCount() { return this.messages.size; }
}

