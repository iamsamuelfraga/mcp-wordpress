import { z } from 'zod';
import type { WPClient } from '../../wp-client.js';
import { defineTool, type ToolDefinition } from '../tool.js';

const inputSchema = z
  .object({
    post_id: z.number().int().positive(),
    category_ids: z.array(z.number().int().positive()).optional(),
    tag_ids: z.array(z.number().int().positive()).optional(),
  })
  .strict()
  .refine((v) => v.category_ids !== undefined || v.tag_ids !== undefined, {
    message: 'Provide category_ids or tag_ids (at least one)',
  });

interface WPPostResponse {
  id: number;
  categories?: number[];
  tags?: number[];
}

export function assignToPostTool(client: WPClient): ToolDefinition {
  return defineTool(client, {
    name: 'wp_taxonomies_assign_to_post',
    description:
      'Replace the categories and/or tags of a post. The arrays REPLACE existing taxonomies (use wp_posts_get first if you want to preserve existing terms and add to them).',
    toolset: 'taxonomies',
    schema: inputSchema,
    run: async (input, { client, requestId }) => {
      client.modeGuard.require('write-safe');
      const body: Record<string, unknown> = {};
      if (input.category_ids !== undefined) body.categories = input.category_ids;
      if (input.tag_ids !== undefined) body.tags = input.tag_ids;

      const startedAt = Date.now();
      const updated = await client.request<WPPostResponse>(`/wp/v2/posts/${input.post_id}`, {
        method: 'POST',
        body,
        cacheInvalidatePrefixes: ['/wp/v2/posts'],
      });
      await client.audit.write({
        ts: new Date().toISOString(),
        tool: 'wp_taxonomies_assign_to_post',
        mode: client.config.mode,
        params: { post_id: input.post_id, fields: Object.keys(body) },
        result: { ok: true, data: { id: updated.id } },
        duration_ms: Date.now() - startedAt,
        request_id: requestId,
      });
      return {
        post_id: updated.id,
        category_ids: updated.categories ?? [],
        tag_ids: updated.tags ?? [],
      };
    },
  });
}
