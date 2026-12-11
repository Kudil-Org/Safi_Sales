// Copyright 2026 Lotus AI Works LLC. Proprietary and confidential.

export type Guid = string;

export interface PipelineTemplate {
  schema_version: "1.0.0";
  name: string;
  business: string;
  lead_fields: Array<{ id: string; label: string }>;
  stages: Array<{
    id: string;
    name: string;
    enter_when: string;
    needs: string[];
    follow_ups: Array<{
      after_quiet_days: number;
      action: "remind" | "close-as-quiet";
      message: string | null;
    }>;
  }>;
}

export interface Pipeline {
  guid: Guid;
  ownerGuid: Guid;
  templateGuid: Guid;
  instanceGuid: Guid;
  template: PipelineTemplate;
  createdAt: string;
}

export interface Lead {
  guid: Guid;
  pipelineGuid: Guid;
  ownerGuid: Guid;
  stageId: string;
  fields: Record<string, unknown>;
  status: "open" | "closed";
  closedReason: string | null;
  createdAt: string;
  updatedAt: string;
  lastActivityAt: string;
  completedFollowUps: string[];
}

export interface QueuedMessage {
  guid: Guid;
  pipelineGuid: Guid;
  leadGuid: Guid;
  stageId: string;
  body: string;
  createdAt: string;
  status: "waiting";
}

export interface DomainEvent {
  event_guid: Guid;
  time: string;
  service: "safi-sales";
  name: string;
  outcome: "ok" | "refused" | "failed";
  template_guid: Guid | null;
  instance_guid: Guid | null;
  actor_guid: Guid | null;
  trace_id: string | null;
  data: Record<string, string | number | boolean | null>;
}

export interface CreationIntent {
  templateIdempotencyKey: Guid;
  instanceIdempotencyKey: Guid;
}

export interface SalesStore {
  getPipeline(guid: Guid): Promise<Pipeline | null>;
  savePipeline(pipeline: Pipeline): Promise<void>;
  listPipelines(ownerGuid: Guid): Promise<Pipeline[]>;
  listAllPipelines(): Promise<Pipeline[]>;
  getIdempotentPipeline(ownerGuid: Guid, key: Guid): Promise<Guid | null>;
  saveIdempotentPipeline(ownerGuid: Guid, key: Guid, pipelineGuid: Guid): Promise<void>;
  getCreationIntent(ownerGuid: Guid, key: Guid): Promise<CreationIntent | null>;
  saveCreationIntent(ownerGuid: Guid, key: Guid, intent: CreationIntent): Promise<void>;
  deleteCreationIntent(ownerGuid: Guid, key: Guid): Promise<void>;
  getLead(guid: Guid): Promise<Lead | null>;
  saveLead(lead: Lead): Promise<void>;
  listLeads(pipelineGuid: Guid): Promise<Lead[]>;
  saveMessage(message: QueuedMessage): Promise<void>;
  listMessages(pipelineGuid: Guid, leadGuid?: Guid): Promise<QueuedMessage[]>;
}

export interface GatewayClient {
  registerTemplate(input: { name: string; schema: object; template: object; sourceUri: string | null; parentTemplateGuid?: Guid | null; idempotencyKey: Guid; token?: string }): Promise<{ guid: Guid }>;
  registerInstance(input: { name: string; templateGuid: Guid; configuration: object; location: string; idempotencyKey: Guid; token?: string }): Promise<{ guid: Guid }>;
  getTemplate?(guid: Guid, token?: string): Promise<unknown>;
  getInstance?(guid: Guid, token?: string): Promise<unknown>;
}

export interface EventSink {
  write(event: DomainEvent): Promise<void>;
}

export interface CalendarClient {
  book(input: { leadGuid: Guid; startsAt: string; idempotencyKey: Guid }): Promise<{ bookingId: string; startsAt: string }>;
}

export class SalesError extends Error {
  readonly statusCode: number;
  readonly details?: Record<string, unknown>;

  constructor(readonly code: string, message: string, statusCode = 400, details?: Record<string, unknown>) {
    super(message);
    this.name = "SalesError";
    this.statusCode = statusCode;
    this.details = details;
  }
}

