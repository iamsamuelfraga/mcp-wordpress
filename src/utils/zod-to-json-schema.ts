// src/utils/zod-to-json-schema.ts
import type { z } from 'zod';
import { zodToJsonSchema as convert } from 'zod-to-json-schema';

export interface McpInputSchema {
  type: 'object';
  properties: Record<string, unknown>;
  required?: string[];
  additionalProperties?: boolean;
}

export function zodToJsonSchema(schema: z.ZodTypeAny): McpInputSchema {
  const json = convert(schema as Parameters<typeof convert>[0], {
    target: 'jsonSchema7',
    $refStrategy: 'none',
  }) as Record<string, unknown>;
  const properties = (json.properties as Record<string, unknown> | undefined) ?? {};
  const required = Array.isArray(json.required) ? (json.required as string[]) : undefined;
  const out: McpInputSchema = { type: 'object', properties };
  if (required && required.length > 0) out.required = required;
  if (typeof json.additionalProperties === 'boolean') {
    out.additionalProperties = json.additionalProperties;
  }
  return out;
}
