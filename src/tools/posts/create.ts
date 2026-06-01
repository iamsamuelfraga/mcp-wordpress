import { z } from 'zod';
import type { WPClient } from '../../wp-client.js';
import { defineTool, type ToolDefinition } from '../tool.js';
import { normalizePost, type WPPost } from './helpers/normalize.js';

const inputSchema = z
  .object({
    title: z.string().min(1, 'title cannot be empty').max(300),
    content: z.string().min(1, 'content cannot be empty'),
    excerpt: z.string().optional(),
    status: z.enum(['draft', 'pending', 'publish', 'private', 'future']).default('draft'),
    date: z.string().datetime({ offset: true }).optional(),
    slug: z.string().optional(),
    author: z.number().int().positive().optional(),
    featured_media: z.number().int().nonnegative().optional(),
    categories: z.array(z.number().int().positive()).optional(),
    tags: z.array(z.number().int().positive()).optional(),
    sticky: z.boolean().optional(),
    format: z
      .enum([
        'standard',
        'aside',
        'chat',
        'gallery',
        'link',
        'image',
        'quote',
        'status',
        'video',
        'audio',
      ])
      .optional(),
    meta: z.record(z.unknown()).optional(),
  })
  .strict();

export function postsCreateTool(client: WPClient): ToolDefinition {
  return defineTool(client, {
    name: 'wp_posts_create',
    description:
      'Create a new blog post. Default status is "draft" (safe). Use status="publish" to publish immediately (requires publish tier), or status="future" with `date` to schedule.',
    toolset: 'posts',
    schema: inputSchema,
    run: async (input, { client, requestId }) => {
      client.modeGuard.require('write-safe');
      if (input.status === 'publish' || input.status === 'future' || input.status === 'private') {
        client.modeGuard.require('publish');
      }
      const startedAt = Date.now();
      const created = await client.request<WPPost>('/wp/v2/posts', {
        method: 'POST',
        body: input,
        cacheInvalidatePrefixes: ['/wp/v2/posts'],
      });
      await client.audit.write({
        ts: new Date().toISOString(),
        tool: 'wp_posts_create',
        mode: client.config.mode,
        params: { title: input.title, status: input.status },
        result: { ok: true, data: { id: created.id, status: created.status } },
        duration_ms: Date.now() - startedAt,
        request_id: requestId,
      });
      return normalizePost(created, { includeContent: true });
    },
  });
}
