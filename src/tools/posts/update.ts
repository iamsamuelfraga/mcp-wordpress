import { z } from 'zod';
import type { WPClient } from '../../wp-client.js';
import { defineTool, type ToolDefinition } from '../tool.js';
import { normalizePost, type WPPost } from './helpers/normalize.js';

const inputSchema = z
  .object({
    id: z.number().int().positive(),
    title: z.string().min(1).max(300).optional(),
    content: z.string().min(1).optional(),
    excerpt: z.string().optional(),
    status: z.enum(['draft', 'pending', 'publish', 'private', 'future']).optional(),
    date: z.string().datetime({ offset: true }).optional(),
    slug: z.string().optional(),
    author: z.number().int().positive().optional(),
    featured_media: z.number().int().nonnegative().optional(),
    categories: z.array(z.number().int().positive()).optional(),
    tags: z.array(z.number().int().positive()).optional(),
    sticky: z.boolean().optional(),
    meta: z.record(z.unknown()).optional(),
  })
  .strict()
  .refine(
    (v) => {
      const { id: _id, ...rest } = v;
      return Object.keys(rest).length > 0;
    },
    { message: 'at least one updatable field is required besides id' }
  );

export function postsUpdateTool(client: WPClient): ToolDefinition {
  return defineTool(client, {
    name: 'wp_posts_update',
    description:
      'Partially update an existing post by id. Only fields provided are changed. Status transitions to publish/future/private require the publish tier.',
    toolset: 'posts',
    schema: inputSchema,
    run: async (input, { client, requestId }) => {
      client.modeGuard.require('write-safe');
      if (input.status === 'publish' || input.status === 'future' || input.status === 'private') {
        client.modeGuard.require('publish');
      }
      const { id, ...changes } = input;
      const startedAt = Date.now();
      const updated = await client.request<WPPost>(`/wp/v2/posts/${id}`, {
        method: 'POST',
        body: changes,
        cacheInvalidatePrefixes: ['/wp/v2/posts'],
      });
      await client.audit.write({
        ts: new Date().toISOString(),
        tool: 'wp_posts_update',
        mode: client.config.mode,
        params: { id, fields: Object.keys(changes) },
        result: { ok: true, data: { id: updated.id } },
        duration_ms: Date.now() - startedAt,
        request_id: requestId,
      });
      return normalizePost(updated, { includeContent: true });
    },
  });
}
