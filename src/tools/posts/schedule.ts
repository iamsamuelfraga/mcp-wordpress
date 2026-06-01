import { z } from 'zod';
import type { WPClient } from '../../wp-client.js';
import { defineTool, type ToolDefinition } from '../tool.js';
import { normalizePost, type WPPost } from './helpers/normalize.js';

const inputSchema = z
  .object({
    id: z.number().int().positive(),
    date: z.string().datetime({ offset: true }),
  })
  .strict()
  .refine((v) => new Date(v.date).getTime() > Date.now(), {
    message: 'date must be in the future',
    path: ['date'],
  });

export function postsScheduleTool(client: WPClient): ToolDefinition {
  return defineTool(client, {
    name: 'wp_posts_schedule',
    description:
      'Schedule a post for future publication by setting status="future" and date. The date must be in the future. Requires publish tier.',
    toolset: 'posts',
    schema: inputSchema,
    run: async (input, { client, requestId }) => {
      client.modeGuard.require('write-safe');
      client.modeGuard.require('publish');
      const startedAt = Date.now();
      const updated = await client.request<WPPost>(`/wp/v2/posts/${input.id}`, {
        method: 'POST',
        body: { status: 'future', date: input.date },
        cacheInvalidatePrefixes: ['/wp/v2/posts'],
      });
      await client.audit.write({
        ts: new Date().toISOString(),
        tool: 'wp_posts_schedule',
        mode: client.config.mode,
        params: { id: input.id, date: input.date },
        result: { ok: true, data: { id: updated.id, status: updated.status, date: updated.date } },
        duration_ms: Date.now() - startedAt,
        request_id: requestId,
      });
      return normalizePost(updated, { includeContent: false });
    },
  });
}
