// src/tools/tool.ts
import type { z } from 'zod';
import { performance } from 'node:perf_hooks';
import type { WPClient } from '../wp-client.js';
import type { ToolResponse, Toolset } from '../types.js';
import { newRequestId } from '../utils/request-id.js';
import { ok, failFromError } from '../utils/response.js';
import { zodToJsonSchema } from '../utils/zod-to-json-schema.js';
import { WPError } from '../utils/errors.js';

export interface ToolDefinition {
  name: string;
  description: string;
  toolset: Toolset;
  inputSchema: ReturnType<typeof zodToJsonSchema>;
  handler: (args: unknown) => Promise<ToolResponse<unknown>>;
}

interface DefineToolOptions<TInput extends z.ZodTypeAny, TOutput> {
  name: string;
  description: string;
  toolset: Toolset;
  schema: TInput;
  run: (input: z.infer<TInput>, ctx: { client: WPClient; requestId: string }) => Promise<TOutput>;
}

export function defineTool<TInput extends z.ZodTypeAny, TOutput>(
  client: WPClient,
  options: DefineToolOptions<TInput, TOutput>
): ToolDefinition {
  return {
    name: options.name,
    description: options.description,
    toolset: options.toolset,
    inputSchema: zodToJsonSchema(options.schema),
    handler: async (args: unknown): Promise<ToolResponse<unknown>> => {
      const requestId = newRequestId();
      const startedAt = performance.now();

      const parsed = options.schema.safeParse(args ?? {});
      if (!parsed.success) {
        return {
          ok: false,
          error: {
            code: 'validation',
            message: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '),
            request_id: requestId,
            details: parsed.error.issues,
          },
        };
      }

      try {
        const data = await options.run(parsed.data as z.infer<TInput>, { client, requestId });
        const duration_ms = Math.round(performance.now() - startedAt);
        return ok(data, { request_id: requestId, duration_ms });
      } catch (err) {
        if (!(err instanceof WPError)) {
          client.logger.error('Unhandled error in tool', { tool: options.name, err: String(err) });
        }
        return failFromError(err, requestId);
      }
    },
  };
}
