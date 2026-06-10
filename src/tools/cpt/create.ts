import { z } from 'zod';
import type { WPClient } from '../../wp-client.js';
import { defineTool, type ToolDefinition } from '../tool.js';

const inputSchema = z
  .object({
    post_type: z
      .string()
      .min(1)
      .regex(/^[a-z0-9_-]+$/),
    title: z.string().min(1).max(300),
    content: z.string().optional(),
    excerpt: z.string().optional(),
    status: z.string().default('draft'),
    slug: z.string().optional(),
    meta: z.record(z.unknown()).optional(),
  })
  .strict();

interface CPTItem {
  id: number;
  type: string;
  status: string;
}

export function cptCreateTool(client: WPClient): ToolDefinition {
  return defineTool(client, {
    name: 'wp_cpt_create',
    description:
      'Create a new item of any Custom Post Type. Required: post_type, title. Defaults to draft status. Pass meta object to set custom fields (subject to register_post_meta + show_in_rest registration on the WP side).',
    toolset: 'cpt',
    schema: inputSchema,
    run: async (input, { client, requestId }) => {
      client.modeGuard.require('write-safe');
      const { post_type, ...body } = input;
      const startedAt = Date.now();
      const created = await client.request<CPTItem>(`/wp/v2/${post_type}`, {
        method: 'POST',
        body,
        cacheInvalidatePrefixes: [`/wp/v2/${post_type}`],
      });
      await client.audit.write({
        ts: new Date().toISOString(),
        tool: 'wp_cpt_create',
        mode: client.config.mode,
        params: { post_type, title: input.title, status: input.status },
        result: { ok: true, data: { id: created.id } },
        duration_ms: Date.now() - startedAt,
        request_id: requestId,
      });
      return { id: created.id, type: created.type, status: created.status };
    },
  });
}
