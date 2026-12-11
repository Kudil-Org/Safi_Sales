// Copyright 2026 Lotus AI Works LLC. Proprietary and confidential.

import { createHash } from "node:crypto";
import canonicalizeModule from "canonicalize";
import type { GatewayClient, Guid } from "../domain/types.js";
import { SalesError } from "../domain/types.js";
import { guidV7 } from "../security/guid.js";

const canonicalize = canonicalizeModule as unknown as (value: unknown) => string | undefined;

interface GatewayRecord { guid: Guid; [key: string]: unknown }

export class HttpGatewayClient implements GatewayClient {
  constructor(private readonly baseUrl: string) {}

  async registerTemplate(input: Parameters<GatewayClient["registerTemplate"]>[0]) {
    const body = { name: input.name, parent_template_guid: input.parentTemplateGuid ?? null, schema: input.schema, template: input.template, source_uri: input.sourceUri };
    return this.post<GatewayRecord>("/v1/templates", input.idempotencyKey, input.token, body);
  }

  async registerInstance(input: Parameters<GatewayClient["registerInstance"]>[0]) {
    const canonical = canonicalize(input.configuration);
    if (!canonical) throw new SalesError("invalid-request", "Instance configuration could not be canonicalized.", 400);
    const configuration_hash = createHash("sha256").update(canonical).digest("hex");
    return this.post<GatewayRecord>("/v1/instances", input.idempotencyKey, input.token, {
      name: input.name, template_guid: input.templateGuid, configuration: input.configuration,
      configuration_hash, location: input.location,
    });
  }

  getTemplate(guid: Guid, token?: string) { return this.get(`/v1/templates/${guid}`, token); }
  getInstance(guid: Guid, token?: string) { return this.get(`/v1/instances/${guid}`, token); }

  private async post<T extends GatewayRecord>(path: string, idempotencyKey: Guid, token: string | undefined, body: object): Promise<T> {
    const response = await fetch(new URL(path, this.baseUrl), {
      method: "POST", headers: this.headers(token, idempotencyKey), body: JSON.stringify(body),
    });
    const payload = await response.json().catch(() => null) as T | null;
    if (!response.ok || !payload?.guid) throw new SalesError("gateway-failed", "The Gateway operation did not complete.", 502, { gatewayStatus: response.status });
    return payload;
  }

  private async get(path: string, token?: string) {
    const response = await fetch(new URL(path, this.baseUrl), { headers: this.headers(token) });
    if (response.status === 404) throw new SalesError("not-found", "Gateway record not found.", 404);
    if (!response.ok) throw new SalesError("gateway-failed", "The Gateway read did not complete.", 502, { gatewayStatus: response.status });
    return response.json();
  }

  private headers(token?: string, idempotencyKey?: Guid): HeadersInit {
    const headers: Record<string, string> = { "content-type": "application/json", accept: "application/json" };
    if (token) headers.authorization = `Bearer ${token}`;
    if (idempotencyKey) headers["Idempotency-Key"] = idempotencyKey;
    return headers;
  }
}

export class LocalGatewayClient implements GatewayClient {
  private readonly templates = new Map<Guid, GatewayRecord>();
  private readonly instances = new Map<Guid, GatewayRecord>();
  private readonly requests = new Map<string, GatewayRecord>();

  async registerTemplate(input: Parameters<GatewayClient["registerTemplate"]>[0]) {
    const key = `template:${input.idempotencyKey}`;
    const prior = this.requests.get(key);
    if (prior) return prior;
    if (input.parentTemplateGuid) {
      const parent = this.templates.get(input.parentTemplateGuid);
      if (!parent || parent.owner_guid !== ownerFromLocalToken(input.token)) throw new SalesError("not-found", "Parent Template not found in the local Gateway.", 404);
    }
    const record = { guid: guidV7(), name: input.name, parent_template_guid: input.parentTemplateGuid ?? null, schema: input.schema, template: input.template, owner_guid: ownerFromLocalToken(input.token) };
    this.templates.set(record.guid, record);
    this.requests.set(key, record);
    return record;
  }

  async registerInstance(input: Parameters<GatewayClient["registerInstance"]>[0]) {
    const template = this.templates.get(input.templateGuid);
    if (!template || template.owner_guid !== ownerFromLocalToken(input.token)) throw new SalesError("not-found", "Template not found in the local Gateway.", 404);
    const key = `instance:${input.idempotencyKey}`;
    const prior = this.requests.get(key);
    if (prior) return prior;
    const record = { guid: guidV7(), name: input.name, template_guid: input.templateGuid, configuration: input.configuration, location: input.location, owner_guid: ownerFromLocalToken(input.token) };
    this.instances.set(record.guid, record);
    this.requests.set(key, record);
    return record;
  }

  async getTemplate(guid: Guid, token?: string) { const value = this.templates.get(guid); if (!value || value.owner_guid !== ownerFromLocalToken(token)) throw new SalesError("not-found", "Template not found.", 404); return value; }
  async getInstance(guid: Guid, token?: string) { const value = this.instances.get(guid); if (!value || value.owner_guid !== ownerFromLocalToken(token)) throw new SalesError("not-found", "Instance not found.", 404); return value; }
}

function ownerFromLocalToken(token?: string): Guid | null {
  return token?.startsWith("local:") ? token.slice("local:".length) : null;
}

