// Copyright 2026 Lotus AI Works LLC. Proprietary and confidential.

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { CreationIntent, Guid, Lead, Pipeline, QueuedMessage, SalesStore } from "../domain/types.js";

type RecordRow<T> = { record: T };

export class SupabaseSalesStore implements SalesStore {
  private constructor(private readonly client: SupabaseClient) {}

  static create(url: string, serviceRoleKey: string) {
    const client = createClient(url, serviceRoleKey, { auth: { autoRefreshToken: false, persistSession: false } });
    return new SupabaseSalesStore(client);
  }

  async getPipeline(guid: Guid) { return this.getRecord<Pipeline>("sales_pipelines", guid); }
  async savePipeline(record: Pipeline) { await this.upsert("sales_pipelines", { guid: record.guid, owner_guid: record.ownerGuid, record }); }
  async listPipelines(ownerGuid: Guid) { return this.listRecords<Pipeline>("sales_pipelines", "owner_guid", ownerGuid); }
  async listAllPipelines() { return this.listRecords<Pipeline>("sales_pipelines"); }
  async getIdempotentPipeline(ownerGuid: Guid, key: Guid) {
    const { data, error } = await this.client.from("sales_idempotency").select("pipeline_guid").eq("owner_guid", ownerGuid).eq("request_key", key).maybeSingle();
    if (error) throw error;
    return (data?.pipeline_guid as Guid | undefined) ?? null;
  }
  async saveIdempotentPipeline(ownerGuid: Guid, key: Guid, pipelineGuid: Guid) {
    await this.upsert("sales_idempotency", { owner_guid: ownerGuid, request_key: key, pipeline_guid: pipelineGuid }, "owner_guid,request_key");
  }
  async getCreationIntent(ownerGuid: Guid, key: Guid) {
    const { data, error } = await this.client.from("sales_creation_intents").select("record").eq("owner_guid", ownerGuid).eq("request_key", key).maybeSingle();
    if (error) throw error;
    return (data?.record as CreationIntent | undefined) ?? null;
  }
  async saveCreationIntent(ownerGuid: Guid, key: Guid, record: CreationIntent) {
    await this.upsert("sales_creation_intents", { owner_guid: ownerGuid, request_key: key, record }, "owner_guid,request_key");
  }
  async deleteCreationIntent(ownerGuid: Guid, key: Guid) {
    const { error } = await this.client.from("sales_creation_intents").delete().eq("owner_guid", ownerGuid).eq("request_key", key);
    if (error) throw error;
  }
  async getLead(guid: Guid) { return this.getRecord<Lead>("sales_leads", guid); }
  async saveLead(record: Lead) { await this.upsert("sales_leads", { guid: record.guid, owner_guid: record.ownerGuid, pipeline_guid: record.pipelineGuid, record }); }
  async listLeads(pipelineGuid: Guid) { return this.listRecords<Lead>("sales_leads", "pipeline_guid", pipelineGuid); }
  async saveMessage(record: QueuedMessage) { await this.upsert("sales_messages", { guid: record.guid, pipeline_guid: record.pipelineGuid, record }); }
  async listMessages(pipelineGuid: Guid, leadGuid?: Guid) {
    let query = this.client.from("sales_messages").select("record").eq("pipeline_guid", pipelineGuid);
    if (leadGuid) query = query.eq("record->>leadGuid", leadGuid);
    const { data, error } = await query;
    if (error) throw error;
    return (data ?? []).map((row) => (row as RecordRow<QueuedMessage>).record);
  }

  private async getRecord<T>(table: string, guid: Guid): Promise<T | null> {
    const { data, error } = await this.client.from(table).select("record").eq("guid", guid).maybeSingle();
    if (error) throw error;
    return (data?.record as T | undefined) ?? null;
  }

  private async listRecords<T>(table: string, column?: string, value?: string): Promise<T[]> {
    let query = this.client.from(table).select("record");
    if (column && value) query = query.eq(column, value);
    const { data, error } = await query;
    if (error) throw error;
    return (data ?? []).map((row) => (row as RecordRow<T>).record);
  }

  private async upsert(table: string, record: Record<string, unknown>, onConflict?: string) {
    const { error } = await this.client.from(table).upsert(record, onConflict ? { onConflict } : undefined);
    if (error) throw error;
  }
}

