// Copyright 2026 Lotus AI Works LLC. Proprietary and confidential.

import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { Ajv2020 } from "ajv/dist/2020.js";
import addFormatsModule from "ajv-formats";
import { parse } from "yaml";

const ajv = new Ajv2020({ allErrors: true, strict: false });
const addFormats = addFormatsModule as unknown as (instance: Ajv2020) => Ajv2020;
addFormats(ajv);
const businessSchema = JSON.parse(await readFile("specs/business.schema.json", "utf8"));
const templateSchema = JSON.parse(await readFile("specs/pipeline-template.schema.json", "utf8"));
const eventSchema = JSON.parse(await readFile("specs/event.schema.json", "utf8"));
const validateBusiness = ajv.compile(businessSchema);
const validateTemplate = ajv.compile(templateSchema);
const validateEvent = ajv.compile(eventSchema);
const businessFiles = ["lotus-ai-works.business.json", "harbour-kettles.business.json"];
const templateFiles = ["lotus-pipeline.pipeline-template.json", "harbour-kettles.pipeline-template.json"];
const businesses = new Map<string, Record<string, unknown>>();

for (const filename of businessFiles) {
  const business = JSON.parse(await readFile(`specs/${filename}`, "utf8")) as Record<string, unknown>;
  assert(validateBusiness(business), `${filename}: ${ajv.errorsText(validateBusiness.errors)}`);
  businesses.set(String(business.id), business);
}

for (const filename of templateFiles) {
  const template = JSON.parse(await readFile(`specs/${filename}`, "utf8")) as { business: string; lead_fields: Array<{ id: string }>; stages: Array<{ needs: string[] }> };
  assert(validateTemplate(template), `${filename}: ${ajv.errorsText(validateTemplate.errors)}`);
  assert(businesses.has(template.business), `${filename}: unknown business ${template.business}`);
  const fields = new Set(template.lead_fields.map((field) => field.id));
  for (const stage of template.stages) for (const fieldId of stage.needs) assert(fields.has(fieldId), `${filename}: unknown required field ${fieldId}`);
}

const event = eventSchema.examples?.[0];
assert(event && validateEvent(event), `event.schema.json example: ${ajv.errorsText(validateEvent.errors)}`);
const openapi = parse(await readFile("contracts/safi-sales.openapi.yaml", "utf8")) as { openapi: string; paths: Record<string, Record<string, { operationId: string }>> };
assert.equal(openapi.openapi, "3.1.0");
const operations = Object.values(openapi.paths).flatMap((path) => Object.entries(path).filter(([method]) => ["get", "post", "patch"].includes(method)).map(([, operation]) => operation.operationId));
const gatewayOperations = operations.filter((operation) => ["register_template", "get_template", "register_instance", "get_instance"].includes(operation));
const salesOperations = operations.filter((operation) => !["register_template", "get_template", "register_instance", "get_instance"].includes(operation));
assert.equal(gatewayOperations.length, 4, "the API exposes the four standard Gateway operations");
assert.equal(salesOperations.length, 10, "the API exposes the ten Safi Sales operations");

const clickhouse = await readFile("specs/events.clickhouse.sql", "utf8");
assert.match(clickhouse, /CREATE TABLE IF NOT EXISTS events/i);
assert.match(clickhouse, /ENGINE\s*=\s*MergeTree/i);
process.stdout.write("Supplied business, Template, event, ClickHouse, and OpenAPI contracts validated.\n");

