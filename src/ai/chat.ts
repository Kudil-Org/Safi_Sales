// Copyright 2026 Lotus AI Works LLC. Proprietary and confidential.

import { createOpenAI } from "@ai-sdk/openai";
import { convertToModelMessages, createUIMessageStream, createUIMessageStreamResponse, stepCountIs, streamText, tool } from "ai";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import business from "../../specs/lotus-ai-works.business.json" with { type: "json" };
import harbourPipeline from "../../specs/harbour-kettles.pipeline-template.json" with { type: "json" };
import lotusPipeline from "../../specs/lotus-pipeline.pipeline-template.json" with { type: "json" };
import type { AppConfig } from "../config.js";
import { guidV7 } from "../security/guid.js";
import type { SalesService } from "../sales/sales-service.js";
import { requireUser, userContext, type AuthOptions } from "../api/auth.js";
import { SalesError } from "../domain/types.js";

interface ChatOptions { service: SalesService; config: AppConfig; auth: AuthOptions }

const id = z.string().uuid();
const record = z.record(z.string(), z.unknown());
const systemPrompt = `You are the Lotus AI Works sales Workshop assistant. Work only on made-up leads. Never ask for passwords, keys, access tokens, or real people's details. Never send messages; reminders are queued for Safi Chat. Use only the operations provided as tools, explain refusals plainly, and do not claim an action succeeded until its tool returns success. Always reply in plain text after using a tool; when create_pipeline succeeds, include "Pipeline GUID: <guid>". Use facts only from this business description and never invent pricing. The first consultation is free, prices are on request, delivery takes four weeks after onboarding into the customer's AWS account. A named Lotus AI Works person watches over each deployed service.\nBusiness facts: ${JSON.stringify(business.facts)}\nDefault Pipeline Template: ${JSON.stringify(lotusPipeline)}`;

export function registerChatRoute(app: FastifyInstance, options: ChatOptions) {
  const auth = requireUser(options.auth);
  app.post("/api/chat", { preHandler: auth }, async (request, reply) => {
    const user = userContext(request);
    const body = z.object({ messages: z.array(record), pipelineGuid: id.optional() }).safeParse(request.body);
    if (!body.success) throw new SalesError("invalid-request", "Chat messages are invalid.", 400);
    if (!options.config.litellmBaseUrl) {
      const latest = body.data.messages.at(-1);
      const parts = latest && Array.isArray(latest.parts) ? latest.parts as Array<{ type?: string; text?: string }> : [];
      const prompt = parts.filter((part) => part.type === "text").map((part) => part.text ?? "").join(" ").trim();
      let answer = "The local Workshop can create a pipeline by conversation. For lead updates, use the stage and lead controls beside this chat. Configure LiteLLM to enable the full AI tool set.";
      if (/\b(create|start|make|build|set up)\b.{0,40}\bpipeline\b/i.test(prompt)) {
        const selectedTemplate = /harbour/i.test(prompt) ? harbourPipeline : lotusPipeline;
        const pipeline = await options.service.createPipeline({ ownerGuid: user.ownerGuid, template: selectedTemplate, idempotencyKey: guidV7(), token: user.token });
        answer = `Created the ${pipeline.template.name} pipeline. Pipeline GUID: ${pipeline.guid}`;
      }
      const stream = createUIMessageStream({ execute: ({ writer }) => {
        const id = guidV7();
        writer.write({ type: "text-start", id });
        writer.write({ type: "text-delta", id, delta: answer });
        writer.write({ type: "text-end", id });
      } });
      const response = createUIMessageStreamResponse({ stream });
      response.headers.forEach((value, name) => reply.header(name, value));
      reply.code(response.status);
      return reply.send(response.body ?? "");
    }
    const provider = createOpenAI({ baseURL: options.config.litellmBaseUrl, apiKey: options.config.litellmApiKey ?? "local-no-key" });
    const toolset = {
      create_pipeline: tool({
        description: "Create a pipeline from the supplied or default Pipeline Template. Use the Lotus AI Works template unless the user has supplied another valid Template.",
        inputSchema: z.object({ template: record.optional() }),
        execute: async ({ template }) => options.service.createPipeline({ ownerGuid: user.ownerGuid, template: template ?? lotusPipeline, idempotencyKey: guidV7(), token: user.token }),
      }),
      get_pipeline: tool({
        description: "Read a pipeline and stage lead counts.", inputSchema: z.object({ pipeline_guid: id }),
        execute: async ({ pipeline_guid }) => options.service.getPipeline({ ownerGuid: user.ownerGuid, pipelineGuid: pipeline_guid }),
      }),
      add_lead: tool({
        description: "Add a made-up lead to the first stage. Supply only fields defined by that pipeline's Template.",
        inputSchema: z.object({ pipeline_guid: id, fields: record }),
        execute: async ({ pipeline_guid, fields }) => options.service.addLead({ ownerGuid: user.ownerGuid, pipelineGuid: pipeline_guid, fields }),
      }),
      set_lead_fields: tool({
        description: "Record known fields for a lead. This resets that lead's quiet-time counter.",
        inputSchema: z.object({ pipeline_guid: id, lead_guid: id, fields: record }),
        execute: async ({ pipeline_guid, lead_guid, fields }) => options.service.setLeadFields({ ownerGuid: user.ownerGuid, pipelineGuid: pipeline_guid, leadGuid: lead_guid, fields }),
      }),
      move_lead: tool({
        description: "Move a lead exactly one stage forward when all required fields are known.", inputSchema: z.object({ pipeline_guid: id, lead_guid: id }),
        execute: async ({ pipeline_guid, lead_guid }) => options.service.moveLead({ ownerGuid: user.ownerGuid, pipelineGuid: pipeline_guid, leadGuid: lead_guid }),
      }),
      close_lead: tool({
        description: "Close a lead as lost with a broad reason category.", inputSchema: z.object({ pipeline_guid: id, lead_guid: id, reason: z.enum(["price", "timing", "fit", "no-response", "other"]) }),
        execute: async ({ pipeline_guid, lead_guid, reason }) => options.service.closeLead({ ownerGuid: user.ownerGuid, pipelineGuid: pipeline_guid, leadGuid: lead_guid, reason }),
      }),
      get_lead: tool({
        description: "Read the stage, fields, and status of one lead.", inputSchema: z.object({ pipeline_guid: id, lead_guid: id }),
        execute: async ({ pipeline_guid, lead_guid }) => options.service.getLead({ ownerGuid: user.ownerGuid, pipelineGuid: pipeline_guid, leadGuid: lead_guid }),
      }),
      list_leads: tool({
        description: "List leads in a pipeline, optionally filtered by stage or status.", inputSchema: z.object({ pipeline_guid: id, stage_id: z.string().optional(), status: z.enum(["open", "closed"]).optional() }),
        execute: async ({ pipeline_guid, stage_id, status }) => options.service.listLeads({ ownerGuid: user.ownerGuid, pipelineGuid: pipeline_guid, stageId: stage_id, status }),
      }),
      book_call: tool({
        description: "Book the free consultation in Calnode at the exact time the user requested.", inputSchema: z.object({ pipeline_guid: id, lead_guid: id, starts_at: z.string().datetime({ offset: true }) }),
        execute: async ({ pipeline_guid, lead_guid, starts_at }) => options.service.bookCall({ ownerGuid: user.ownerGuid, pipelineGuid: pipeline_guid, leadGuid: lead_guid, startsAt: starts_at, token: user.token }),
      }),
    };
    const messages = await convertToModelMessages(body.data.messages as never[]);
    const activeNote = body.data.pipelineGuid ? `\nActive pipeline GUID in the Workshop UI: ${body.data.pipelineGuid}` : "";
    const result = streamText({ model: provider.chat(options.config.litellmModel), system: `${systemPrompt}${activeNote}`, messages, tools: toolset, stopWhen: stepCountIs(5) });
    const response = result.toUIMessageStreamResponse();
    response.headers.forEach((value, name) => reply.header(name, value));
    reply.code(response.status);
    return reply.send(response.body ?? "");
  });
}

