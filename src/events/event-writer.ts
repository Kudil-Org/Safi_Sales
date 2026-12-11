// Copyright 2026 Lotus AI Works LLC. Proprietary and confidential.

import { guidV7 } from "../security/guid.js";
import type { DomainEvent, Guid, EventSink } from "../domain/types.js";

export async function recordEvent(
  sink: EventSink,
  input: Omit<DomainEvent, "event_guid" | "time" | "service" | "trace_id"> & { time: Date; traceId?: string | null },
): Promise<void> {
  const event: DomainEvent = {
    event_guid: guidV7(input.time.getTime()),
    time: input.time.toISOString(),
    service: "safi-sales",
    name: input.name,
    outcome: input.outcome,
    template_guid: input.template_guid,
    instance_guid: input.instance_guid,
    actor_guid: input.actor_guid,
    trace_id: input.traceId ?? null,
    data: input.data,
  };
  await sink.write(event);
}

