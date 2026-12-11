// Copyright 2026 Lotus AI Works LLC. Proprietary and confidential.

import { createClient, type ClickHouseClient } from "@clickhouse/client";
import { Ajv2020 } from "ajv/dist/2020.js";
import addFormatsModule from "ajv-formats";
import eventSchema from "../../specs/event.schema.json" with { type: "json" };
import type { DomainEvent, EventSink } from "../domain/types.js";
import { SalesError } from "../domain/types.js";

const ajv = new Ajv2020({ allErrors: true, strict: false });
const addFormats = addFormatsModule as unknown as (instance: Ajv2020) => Ajv2020;
addFormats(ajv);
const validateEvent = ajv.compile(eventSchema);

export class SafeConsoleEventSink implements EventSink {
  async write(event: DomainEvent) {
    if (!validateEvent(event)) throw new SalesError("invalid-event", "Event does not match the supplied event schema.", 500);
    process.stdout.write(`${JSON.stringify(event)}\n`);
  }
}

export class ClickHouseEventSink implements EventSink {
  private readonly client: ClickHouseClient;
  constructor(url: string, username?: string, password?: string, database?: string) {
    this.client = createClient({ url, username, password, database });
  }

  async write(event: DomainEvent) {
    if (!validateEvent(event)) throw new SalesError("invalid-event", "Event does not match the supplied event schema.", 500);
    await this.client.insert({
      table: "events",
      values: [{
        event_guid: event.event_guid, time: event.time, service: event.service, name: event.name,
        outcome: event.outcome, template_guid: event.template_guid, instance_guid: event.instance_guid,
        actor_guid: event.actor_guid, trace_id: event.trace_id, data: JSON.stringify(event.data),
      }],
      format: "JSONEachRow",
    });
  }

  async close() { await this.client.close(); }
}

