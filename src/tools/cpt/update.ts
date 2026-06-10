import { z } from 'zod';
import type { WPClient } from '../../wp-client.js';
import { defineTool, type ToolDefinition } from '../tool.js';

const inputSchema = z
  .object({
    post_type: z
      .string()
      .min(1)
      .regex(/^[a-z0-9_-]+$/),
    id: z.number().int().positive(),
    title: z.string().min(1).max(300).optional(),
    content: z.string().optional(),
    excerpt: z.string().optional(),
    status: z.string().optional(),
    slug: z.string().optional(),
    meta: z.record(z.unknown()).optional(),
  })
  .strict()
  .refine((v) => Object.keys(v).filter((k) => k !== 'post_type' && k !== 'id').length > 0, {
    message: 'at least one field besides post_type and id is required',
  });

interface CPTItem {
  id: number;
  type: string;
  status: string;
}

export function cptUpdateTool(client: WPClient): ToolDefinition {
  return defineTool(client, {
    name: 'wp_cpt_update',
    description: 'Partially update an item of any CPT. Only fields provided are changed.',
    toolset: 'cpt',
    schema: inputSchema,
    run: async (input, { client, requestId }) => {
      client.modeGuard.require('write-safe');
      const { post_type, id, ...changes } = input;
      const startedAt = Date.now();
      const updated = await client.request<CPTItem>(`/wp/v2/${post_type}/${id}`, {
        method: 'POST',
        body: changes,
        cacheInvalidatePrefixes: [`/wp/v2/${post_type}`],
      });
      await client.audit.write({
        ts: new Date().toISOString(),
        tool: 'wp_cpt_update',
        mode: client.config.mode,
        params: { post_type, id, fields: Object.keys(changes) },
        result: { ok: true, data: { id: updated.id } },
        duration_ms: Date.now() - startedAt,
        request_id: requestId,
      });
      return { id: updated.id, type: updated.type, status: updated.status };
    },
  });
}
