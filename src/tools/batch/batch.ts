import { z } from 'zod';
import type { WPClient } from '../../wp-client.js';
import { defineTool, type ToolDefinition } from '../tool.js';

const requestSchema = z
  .object({
    method: z.enum(['GET', 'POST', 'PUT', 'PATCH', 'DELETE']),
    path: z.string().min(1).startsWith('/'),
    body: z.record(z.unknown()).optional(),
    headers: z.record(z.string()).optional(),
  })
  .strict();

const inputSchema = z
  .object({
    requests: z.array(requestSchema).min(1).max(25),
    validation: z.enum(['require-all-validate', 'normal']).default('require-all-validate'),
  })
  .strict();

interface BatchResponse {
  responses: Array<{
    status: number;
    body?: Record<string, unknown>;
    headers?: Record<string, string>;
  }>;
  failed?: string[];
}

export function batchTool(client: WPClient): ToolDefinition {
  return defineTool(client, {
    name: 'wp_batch',
    description:
      'Execute up to 25 WP REST requests in a single round-trip via /wp/v2/batch/v1. Use for performance when applying many independent writes. validation="require-all-validate" (default) rejects the batch if any request fails validation; "normal" runs everything best-effort.',
    toolset: 'batch',
    schema: inputSchema,
    run: async (input, { client, requestId }) => {
      client.modeGuard.require('write-safe');
      const startedAt = Date.now();
      const response = await client.request<BatchResponse>('/wp/v2/batch/v1', {
        method: 'POST',
        body: input,
        cacheInvalidatePrefixes: ['/wp/v2/'],
      });
      const succeeded = response.responses.filter((r) => r.status >= 200 && r.status < 300).length;
      const failed = response.responses.length - succeeded;
      await client.audit.write({
        ts: new Date().toISOString(),
        tool: 'wp_batch',
        mode: client.config.mode,
        params: {
          count: input.requests.length,
          validation: input.validation,
          paths: input.requests.map((r) => r.path),
        },
        result: { ok: true, data: { succeeded, failed } },
        duration_ms: Date.now() - startedAt,
        request_id: requestId,
      });
      return {
        count: input.requests.length,
        succeeded,
        failed,
        responses: response.responses.map((r, i) => ({
          index: i,
          status: r.status,
          path: input.requests[i]?.path,
          body: r.body ?? null,
        })),
      };
    },
  });
}
