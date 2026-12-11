// Copyright 2026 Lotus AI Works LLC. Proprietary and confidential.

import { Ajv2020 } from "ajv/dist/2020.js";
import addFormatsModule from "ajv-formats";
import schema from "../../specs/pipeline-template.schema.json" with { type: "json" };
import type { PipelineTemplate } from "../domain/types.js";
import { SalesError } from "../domain/types.js";

const ajv = new Ajv2020({ allErrors: true, strict: false });
const addFormats = addFormatsModule as unknown as (instance: Ajv2020) => Ajv2020;
addFormats(ajv);
const validateSchema = ajv.compile(schema);

export function validateTemplate(value: unknown): asserts value is PipelineTemplate {
  if (!validateSchema(value)) {
    throw new SalesError("template-fails-schema", "The Template does not pass the supplied schema.", 400, {
      errors: (validateSchema.errors ?? []).map((error) => ({ path: error.instancePath || "/", message: error.message ?? "Invalid value." })),
    });
  }
  const template = value as unknown as PipelineTemplate;
  const fieldIds = new Set(template.lead_fields.map((field) => field.id));
  const stageIds = new Set(template.stages.map((stage) => stage.id));
  const unknown = template.stages.flatMap((stage) => stage.needs.filter((fieldId) => !fieldIds.has(fieldId)).map((fieldId) => `${stage.id}:${fieldId}`));
  if (fieldIds.size !== template.lead_fields.length) throw new SalesError("template-fails-schema", "Lead field IDs must be unique.", 400);
  if (stageIds.size !== template.stages.length) throw new SalesError("template-fails-schema", "Stage IDs must be unique.", 400);
  if (unknown.length) {
    throw new SalesError("template-fails-schema", "A stage needs a field that is not defined by the Template.", 400, { errors: unknown });
  }
}

