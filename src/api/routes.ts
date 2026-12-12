// Copyright 2026 Lotus AI Works LLC. Proprietary and confidential.

import { createHash } from "node:crypto";
import canonicalizeModule from "canonicalize";
import { Ajv2020 } from "ajv/dist/2020.js";
import addFormatsModule from "ajv-formats";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import type { GatewayClient, Guid } from "../domain/types.js";
import { SalesError } from "../domain/types.js";
import type { SalesService } from "../sales/sales-service.js";
import { refuseSecrets } from "../security/secrets.js";
import { guidV7 } from "../security/guid.js";
import { requireUser, userContext, type AuthOptions } from "./auth.js";

export interface ApiOptions {
  service: SalesService;
  gateway: GatewayClient;
  auth: AuthOptions;
  windmillRunToken?: string;
  allowTestClock: boolean;
}

const guid = z.string().uuid();
const objectBody = z.record(z.string(), z.unknown());
const ajv = new Ajv2020({ allErrors: true, strict: false });
const addFormats = addFormatsModule as unknown as (instance: Ajv2020) => Ajv2020;
addFormats(ajv);
const canonicalize = canonicalizeModule as unknown as (value: unknown) => string | undefined;

function parse<T extends z.ZodType>(schema: T, value: unknown): z.output<T> {
  const result = schema.safeParse(value);
  if (!result.success) throw new SalesError("invalid-request", "The request body is invalid.", 400, { errors: result.error.issues.map((issue) => ({ path: `/${issue.path.join("/")}`, message: issue.message })) });
  return result.data;
}

function keyFrom(request: FastifyRequest): Guid {
  const value = request.headers["idempotency-key"];
  const result = guid.safeParse(value);
  if (!result.success || !value?.toString().match(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)) {
    throw new SalesError("invalid-request", "Idempotency-Key must be a version 7 UUID.", 400);
  }
  return value.toString();
}

function bodySchema<T extends z.ZodType>(request: FastifyRequest, schema: T): z.output<T> { return parse(schema, request.body); }
function params<T extends z.ZodType>(request: FastifyRequest, schema: T): z.output<T> { return parse(schema, request.params); }

const pipelineParams = z.object({ pipeline_guid: guid });
const leadParams = z.object({ pipeline_guid: guid, lead_guid: guid });
const simpleGuidParams = z.object({ template_guid: guid });
const instanceGuidParams = z.object({ instance_guid: guid });
const createPipelineBody = z.object({ template: objectBody, parent_template_guid: guid.nullable().optional() }).strict();
const fieldsBody = z.object({ fields: objectBody }).strict();
const closeBody = z.object({ reason: z.enum(["price", "timing", "fit", "no-response", "other"]) }).strict();
const bookingBody = z.object({ starts_at: z.string().datetime({ offset: true }) }).strict();
const followUpBody = z.object({ now: z.string().datetime({ offset: true }).optional() }).strict().optional();

export async function registerApiRoutes(app: FastifyInstance, options: ApiOptions) {
  const auth = requireUser(options.auth);
  app.get("/api/health", async () => ({ status: "ok", service: "safi-sales" }));
  app.get("/api/openapi.yaml", async (_request, reply) => reply.type("application/yaml; charset=utf-8").send(await import("node:fs/promises").then(({ readFile }) => readFile(new URL("../../contracts/safi-sales.openapi.yaml", import.meta.url), "utf8"))));

  app.post("/api/gateway/templates", { preHandler: auth }, async (request, reply) => {
    const user = userContext(request);
    const body = parse(z.object({ name: z.string().min(1).max(80), parent_template_guid: guid.nullable(), schema: objectBody, template: objectBody, source_uri: z.string().url().nullable() }).strict(), request.body);
    refuseSecrets(body);
    const validate = ajv.compile(body.schema);
    if (!validate(body.template)) throw new SalesError("template-fails-schema", "The Template does not pass its supplied schema.", 400, { errors: (validate.errors ?? []).map((error) => ({ path: error.instancePath, message: error.message })) });
    const record = await options.gateway.registerTemplate({ name: body.name, parentTemplateGuid: body.parent_template_guid, schema: body.schema, template: body.template, sourceUri: body.source_uri, idempotencyKey: keyFrom(request), token: user.token });
    return reply.code(201).send(record);
  });

  app.get("/api/gateway/templates/:template_guid", { preHandler: auth }, async (request) => {
    const user = userContext(request);
    const { template_guid } = params(request, simpleGuidParams);
    if (!options.gateway.getTemplate) throw new SalesError("not-found", "Template not found.", 404);
    return options.gateway.getTemplate(template_guid, user.token);
  });

  app.post("/api/gateway/instances", { preHandler: auth }, async (request, reply) => {
    const user = userContext(request);
    const body = parse(z.object({ name: z.string().min(1).max(80), template_guid: guid, configuration: objectBody, configuration_hash: z.string().regex(/^[0-9a-f]{64}$/), location: z.string().url() }).strict(), request.body);
    refuseSecrets(body);
    const canonical = canonicalize(body.configuration);
    if (!canonical || createHash("sha256").update(canonical).digest("hex") !== body.configuration_hash) throw new SalesError("hash-mismatch", "configuration_hash does not match configuration.", 400);
    const record = await options.gateway.registerInstance({ name: body.name, templateGuid: body.template_guid, configuration: body.configuration, location: body.location, idempotencyKey: keyFrom(request), token: user.token });
    return reply.code(201).send(record);
  });

  app.get("/api/gateway/instances/:instance_guid", { preHandler: auth }, async (request) => {
    const user = userContext(request);
    const { instance_guid } = params(request, instanceGuidParams);
    if (!options.gateway.getInstance) throw new SalesError("not-found", "Instance not found.", 404);
    return options.gateway.getInstance(instance_guid, user.token);
  });

  app.get("/api/pipelines", { preHandler: auth }, async (request) => {
    const user = userContext(request);
    return options.service.listPipelines(user.ownerGuid);
  });

  app.post("/api/pipelines", { preHandler: auth }, async (request, reply) => {
    const user = userContext(request);
    const idempotencyKey = keyFrom(request);
    const body = bodySchema(request, createPipelineBody);
    const existed = await options.service.getPipelineByIdempotency?.(user.ownerGuid, idempotencyKey);
    const pipeline = await options.service.createPipeline({ ownerGuid: user.ownerGuid, template: body.template, idempotencyKey, token: user.token, parentTemplateGuid: body.parent_template_guid });
    return reply.code(existed ? 200 : 201).send(pipeline);
  });

  app.get("/api/pipelines/:pipeline_guid", { preHandler: auth }, async (request) => {
    const user = userContext(request); const { pipeline_guid } = params(request, pipelineParams);
    return options.service.getPipeline({ ownerGuid: user.ownerGuid, pipelineGuid: pipeline_guid });
  });

  app.post("/api/pipelines/:pipeline_guid/leads", { preHandler: auth }, async (request, reply) => {
    const user = userContext(request); const { pipeline_guid } = params(request, pipelineParams);
    const body = bodySchema(request, fieldsBody);
    return reply.code(201).send(await options.service.addLead({ ownerGuid: user.ownerGuid, pipelineGuid: pipeline_guid, fields: body.fields }));
  });

  app.patch("/api/pipelines/:pipeline_guid/leads/:lead_guid/fields", { preHandler: auth }, async (request) => {
    const user = userContext(request); const ids = params(request, leadParams); const body = bodySchema(request, fieldsBody);
    return options.service.setLeadFields({ ownerGuid: user.ownerGuid, pipelineGuid: ids.pipeline_guid, leadGuid: ids.lead_guid, fields: body.fields });
  });

  app.post("/api/pipelines/:pipeline_guid/leads/:lead_guid/move", { preHandler: auth }, async (request) => {
    const user = userContext(request); const ids = params(request, leadParams);
    return options.service.moveLead({ ownerGuid: user.ownerGuid, pipelineGuid: ids.pipeline_guid, leadGuid: ids.lead_guid });
  });

  app.post("/api/pipelines/:pipeline_guid/leads/:lead_guid/close", { preHandler: auth }, async (request) => {
    const user = userContext(request); const ids = params(request, leadParams); const body = bodySchema(request, closeBody);
    return options.service.closeLead({ ownerGuid: user.ownerGuid, pipelineGuid: ids.pipeline_guid, leadGuid: ids.lead_guid, reason: body.reason });
  });

  app.get("/api/pipelines/:pipeline_guid/leads/:lead_guid", { preHandler: auth }, async (request) => {
    const user = userContext(request); const ids = params(request, leadParams);
    return options.service.getLead({ ownerGuid: user.ownerGuid, pipelineGuid: ids.pipeline_guid, leadGuid: ids.lead_guid });
  });

  app.get("/api/pipelines/:pipeline_guid/leads", { preHandler: auth }, async (request) => {
    const user = userContext(request); const { pipeline_guid } = params(request, pipelineParams);
    const query = parse(z.object({ stage_id: z.string().optional(), status: z.enum(["open", "closed"]).optional() }).strict(), request.query);
    return options.service.listLeads({ ownerGuid: user.ownerGuid, pipelineGuid: pipeline_guid, stageId: query.stage_id, status: query.status });
  });

  app.post("/api/pipelines/:pipeline_guid/leads/:lead_guid/book-call", { preHandler: auth }, async (request, reply) => {
    const user = userContext(request); const ids = params(request, leadParams); const body = bodySchema(request, bookingBody);
    return reply.code(201).send(await options.service.bookCall({ ownerGuid: user.ownerGuid, pipelineGuid: ids.pipeline_guid, leadGuid: ids.lead_guid, startsAt: body.starts_at, token: user.token }));
  });

  app.get("/api/pipelines/:pipeline_guid/messages", { preHandler: auth }, async (request) => {
    const user = userContext(request); const { pipeline_guid } = params(request, pipelineParams);
    const query = parse(z.object({ lead_guid: guid.optional() }).strict(), request.query);
    return options.service.listMessages({ ownerGuid: user.ownerGuid, pipelineGuid: pipeline_guid, leadGuid: query.lead_guid });
  });

  app.post("/api/jobs/run-follow-ups", async (request, reply) => {
    if (options.windmillRunToken) {
      if (request.headers["x-windmill-token"] !== options.windmillRunToken) throw new SalesError("not-allowed", "Windmill authorization is required.", 403);
    } else if (options.auth.mode !== "local" || process.env.NODE_ENV === "production") {
      throw new SalesError("not-allowed", "Windmill authorization is not configured.", 403);
    } else {
      await auth(request, reply);
    }
    const body = bodySchema(request, followUpBody);
    if (body?.now && !options.allowTestClock) throw new SalesError("not-allowed", "A caller-supplied clock is enabled only in test mode.", 403);
    return options.service.runFollowUps({ now: body?.now ? new Date(body.now) : undefined });
  });
}
