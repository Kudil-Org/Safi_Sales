// Copyright 2026 Lotus AI Works LLC. Proprietary and confidential.

import type { CalendarClient, Guid } from "../domain/types.js";
import { SalesError } from "../domain/types.js";

export class HttpCalnodeClient implements CalendarClient {
  constructor(private readonly bookingUrl: string, private readonly token?: string) {}

  async book(input: { leadGuid: Guid; startsAt: string; idempotencyKey: Guid }) {
    const response = await fetch(this.bookingUrl, {
      method: "POST",
      headers: { "content-type": "application/json", "Idempotency-Key": input.idempotencyKey, ...(this.token ? { authorization: `Bearer ${this.token}` } : {}) },
      body: JSON.stringify({ lead_guid: input.leadGuid, starts_at: input.startsAt }),
    });
    const body = await response.json().catch(() => null) as { booking_id?: string; starts_at?: string; id?: string } | null;
    if (!response.ok || !body || !(body.booking_id || body.id)) throw new SalesError("calnode-failed", "The Calnode booking could not be completed.", 502, { calnodeStatus: response.status });
    return { bookingId: body.booking_id ?? body.id!, startsAt: body.starts_at ?? input.startsAt };
  }
}

export class LocalCalnodeClient implements CalendarClient {
  private readonly requests = new Map<Guid, { bookingId: string; startsAt: string }>();
  async book(input: { leadGuid: Guid; startsAt: string; idempotencyKey: Guid }) {
    const previous = this.requests.get(input.idempotencyKey);
    if (previous) return previous;
    const booking = { bookingId: `local-${this.requests.size + 1}`, startsAt: input.startsAt };
    this.requests.set(input.idempotencyKey, booking);
    return booking;
  }
}

